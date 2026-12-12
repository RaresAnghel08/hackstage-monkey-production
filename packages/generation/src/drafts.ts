import { mkdir, readdir, rm, writeFile, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";

import type { CaptureApi } from "./capture-client.js";
import { canDraft } from "./guard.js";
import { labelImage, AI_LABEL } from "./label.js";
import type { DraftRequest, GenerationAdapter } from "./types.js";
import { newId } from "./ulid.js";

export class DraftRefused extends Error {}

const ID = /^(ast|drf)_[0-9A-HJKMNP-TV-Z]{26}$/;
const FILE = /^image-\d+\.png$/;
const MAX_DOWNLOAD = 40 * 1024 * 1024;

export interface DraftOutcome {
  draft_id: string;
  asset_id: string;
  version: number;
  provider: string;
  files: string[];
  duration_ms: number;
}

/** Drafts are private: stored locally per asset so withdrawal can delete them. */
export class DraftService {
  private root: string;

  constructor(private capture: CaptureApi, private adapter: GenerationAdapter, root: string) {
    this.root = resolve(root);
  }

  async create(req: DraftRequest, fetchImpl: typeof fetch = fetch): Promise<DraftOutcome> {
    if (!ID.test(req.asset_id)) throw new DraftRefused("invalid asset_id");
    const started = Date.now();
    const status = await this.capture.assetStatus(req.asset_id);
    const decision = canDraft(status, req);
    if (!decision.allowed) throw new DraftRefused(decision.reasons.join("; "));

    const pkg = await this.capture.getPackage(req.asset_id, req.version);
    const front = await this.capture.getReference(req.asset_id, req.version, "front");
    const draftId = newId("drf");
    const result = await this.adapter.generate({
      ...req, draft_id: draftId, identity_kind: pkg.identity_kind, front_reference_png: front,
    });

    const dir = join(this.root, req.asset_id, draftId);
    await mkdir(dir, { recursive: true });
    const files: string[] = [];
    for (const [i, url] of result.image_urls.entries()) {
      const raw = await download(url, fetchImpl);
      const name = `image-${i + 1}.png`;
      await writeFile(join(dir, name), await labelImage(raw));
      files.push(name);
    }
    await writeFile(join(dir, "provenance.json"), JSON.stringify({
      draft_id: draftId, asset_id: req.asset_id, version: req.version,
      content_hash: pkg.content_hash, identity_kind: pkg.identity_kind,
      provider: result.provider, provider_request_id: result.provider_request_id,
      prompt: req.prompt, aspect_ratio: req.aspect_ratio ?? null, resolution: req.resolution ?? null,
      front_reference_sha256: createHash("sha256").update(front).digest("hex"),
      ai_label: AI_LABEL, created_at: new Date().toISOString(), status: "private_draft",
    }, null, 2));
    return { draft_id: draftId, asset_id: req.asset_id, version: req.version,
             provider: result.provider, files, duration_ms: Date.now() - started };
  }

  /** Path of a stored draft file, or null if the request does not name one. */
  async file(draftId: string, name: string): Promise<Buffer | null> {
    if (!ID.test(draftId) || !FILE.test(name)) return null;
    for (const asset of await this.assets()) {
      try {
        return await readFile(join(this.root, asset, draftId, name));
      } catch {}
    }
    return null;
  }

  /** Consumer of `identity.asset.erased`: delete every local draft of the asset. */
  async eraseAsset(assetId: string): Promise<boolean> {
    if (!ID.test(assetId)) return false;
    await rm(join(this.root, assetId), { recursive: true, force: true });
    return true;
  }

  private async assets(): Promise<string[]> {
    try {
      return (await readdir(this.root)).filter((d) => ID.test(d));
    } catch {
      return [];
    }
  }
}

async function download(url: string, fetchImpl: typeof fetch): Promise<Buffer> {
  if (url.startsWith("data:image/")) return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
  if (!url.startsWith("https://")) throw new Error("refusing non-https image URL");
  const res = await fetchImpl(url);
  if (!res.ok) throw new Error(`download failed: ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_DOWNLOAD) throw new Error("image too large");
  return buf;
}
