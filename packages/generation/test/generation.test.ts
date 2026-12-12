import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";

import sharp from "sharp";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import type { CaptureApi } from "../src/capture-client.js";
import { DraftRefused, DraftService } from "../src/drafts.js";
import { canDraft } from "../src/guard.js";
import { GenerationError, HiggsfieldSoul2Adapter, type HiggsfieldApi } from "../src/higgsfield.js";
import { labelImage } from "../src/label.js";
import { MockAdapter } from "../src/mock.js";
import { createGenerationServer } from "../src/server.js";
import type { AssetStatus, IdentityPackageV1 } from "../src/types.js";
import { newId } from "../src/ulid.js";

const ASSET = "ast_01JZZZZZZZZZZZZZZZZZZZZZZZ";

async function png(w = 256, h = 256): Promise<Buffer> {
  return sharp({ create: { width: w, height: h, channels: 3, background: { r: 120, g: 140, b: 160 } } }).png().toBuffer();
}

function status(over: Partial<AssetStatus> = {}): AssetStatus {
  return {
    asset_id: ASSET, identity_kind: "real_creator", latest_version: 1, content_hash: "sha256:x",
    usable_for_generation: true,
    consent: { consent_id: "cns_x", active: true, expires_at: "2026-12-13T10:00:00Z",
               scopes: ["capture", "demo_generation", "private_preview", "stage_display"] },
    ...over,
  };
}

function fakeCapture(st: AssetStatus, front: Buffer): CaptureApi & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async assetStatus() { calls.push("status"); return st; },
    async getPackage() {
      calls.push("package");
      return { schema: "identity-package/v1", asset_id: ASSET, version: 1, identity_kind: st.identity_kind,
               content_hash: "sha256:x", references: [], provider_handles: {} } as IdentityPackageV1;
    },
    async getReference() { calls.push("reference"); return front; },
  };
}

describe("guard", () => {
  it("allows an active consent with generation scope", () => {
    assert.equal(canDraft(status(), { asset_id: ASSET, version: 1, prompt: "x" }).allowed, true);
  });
  it("refuses withdrawn consent, missing scope, bad version and empty prompt", () => {
    assert.equal(canDraft(status({ consent: null, usable_for_generation: false }), { asset_id: ASSET, version: 1, prompt: "x" }).allowed, false);
    const noScope = status({ consent: { consent_id: "c", active: true, expires_at: "", scopes: ["capture"] } });
    assert.ok(canDraft(noScope, { asset_id: ASSET, version: 1, prompt: "x" }).reasons.includes("consent does not cover generation"));
    assert.equal(canDraft(status(), { asset_id: ASSET, version: 2, prompt: "x" }).allowed, false);
    assert.equal(canDraft(status(), { asset_id: ASSET, version: 1, prompt: "  " }).allowed, false);
  });
  it("fictional identities need no consent", () => {
    assert.equal(canDraft(status({ identity_kind: "fictional", consent: null }), { asset_id: ASSET, version: 1, prompt: "x" }).allowed, true);
  });
});

describe("label", () => {
  it("keeps size and returns PNG", async () => {
    const out = await labelImage(await png(640, 480));
    const meta = await sharp(out).metadata();
    assert.deepEqual([meta.format, meta.width, meta.height], ["png", 640, 480]);
  });
});

describe("higgsfield adapter", () => {
  const job = async () => ({ asset_id: ASSET, version: 1, prompt: "p", draft_id: newId("drf"),
                             identity_kind: "real_creator" as const, front_reference_png: await png() });

  it("uploads one reference and sends Soul 2 input, never a Soul ID", async () => {
    const sent: Record<string, unknown>[] = [];
    const api: HiggsfieldApi = {
      uploadImage: async () => "https://cdn.example/ref.png",
      soul2: async (input) => { sent.push(input); return { status: "completed", request_id: "r1", images: [{ url: "https://cdn.example/out.png" }] }; },
    };
    const res = await new HiggsfieldSoul2Adapter(api).generate(await job());
    assert.deepEqual(res.image_urls, ["https://cdn.example/out.png"]);
    assert.equal(sent[0]?.image_url, "https://cdn.example/ref.png");
    assert.equal(sent[0]?.prompt, "p");
    assert.equal(sent[0]?.batch_size, 1);
    assert.ok(!("custom_reference_id" in (sent[0] ?? {})));
  });

  it("surfaces moderation and failures", async () => {
    const api: HiggsfieldApi = { uploadImage: async () => "u", soul2: async () => ({ status: "nsfw", request_id: "r" }) };
    await assert.rejects(new HiggsfieldSoul2Adapter(api).generate(await job()), GenerationError);
  });
});

describe("draft service and server", () => {
  let close: (() => void) | undefined;
  afterEach(() => close?.());

  it("creates a labeled private draft with provenance, then erases it", async () => {
    const root = await mkdtemp(join(tmpdir(), "drafts-"));
    const capture = fakeCapture(status(), await png());
    const svc = new DraftService(capture, new MockAdapter(), root);
    const out = await svc.create({ asset_id: ASSET, version: 1, prompt: "portrait" });
    assert.deepEqual(out.files, ["image-1.png"]);
    const prov = JSON.parse(await readFile(join(root, ASSET, out.draft_id, "provenance.json"), "utf8"));
    assert.deepEqual([prov.asset_id, prov.provider, prov.status], [ASSET, "mock", "private_draft"]);
    assert.notEqual(await svc.file(out.draft_id, "image-1.png"), null);
    assert.equal(await svc.file(out.draft_id, "../provenance.json"), null);
    await svc.eraseAsset(ASSET);
    assert.deepEqual(await readdir(root), []);
  });

  it("refuses before calling the provider when consent is gone", async () => {
    const capture = fakeCapture(status({ consent: null, usable_for_generation: false }), await png());
    const svc = new DraftService(capture, new MockAdapter(), await mkdtemp(join(tmpdir(), "drafts-")));
    await assert.rejects(svc.create({ asset_id: ASSET, version: 1, prompt: "x" }), DraftRefused);
    assert.deepEqual(capture.calls, ["status"]);
  });

  it("serves health, enforces the dev header and CORS origin", async () => {
    const svc = new DraftService(fakeCapture(status(), await png()), new MockAdapter(), await mkdtemp(join(tmpdir(), "drafts-")));
    const origin = "http://localhost:8100";
    const server = createGenerationServer(svc, "mock", [origin]).listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    close = () => server.close();
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    assert.deepEqual(await (await fetch(`${base}/health`)).json(), { provider: "mock" });
    const body = JSON.stringify({ asset_id: ASSET, version: 1, prompt: "x" });
    assert.equal((await fetch(`${base}/drafts`, { method: "POST", body })).status, 403);
    assert.equal((await fetch(`${base}/drafts`, { method: "POST", body, headers: { "X-Dev-UI": "1", Origin: "https://evil.example" } })).status, 403);
    const ok = await fetch(`${base}/drafts`, { method: "POST", body, headers: { "X-Dev-UI": "1", Origin: origin, "Content-Type": "application/json" } });
    assert.equal(ok.status, 201);
    assert.equal(ok.headers.get("access-control-allow-origin"), origin);
    const draft = (await ok.json()) as { draft_id: string };
    const img = await fetch(`${base}/drafts/${draft.draft_id}/image-1.png`);
    assert.equal(img.headers.get("content-type"), "image/png");
  });
});
