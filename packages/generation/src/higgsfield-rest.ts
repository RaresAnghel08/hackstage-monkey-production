/**
 * Higgsfield Soul 2 image-to-image over plain fetch (ADR 0015), for hosts such as Vercel
 * functions where the axios-based SDK adds weight and its own polling. Same three calls the
 * official SDK makes (@higgsfield/client 0.2.6):
 *
 *   POST /files/generate-upload-url {content_type} → {upload_url, public_url}; PUT the bytes
 *   POST /higgsfield-ai/soul/v2/image-to-image {image_url, prompt, ...} → {request_id, status}
 *   GET  /requests/{request_id}/status → {status, images[].url}
 *
 * Never creates a Soul ID or custom reference (ADR capture-0004: no documented delete).
 */
import { downloadMedia, sleep } from "./media.ts";

export const HIGGSFIELD_API = "https://api.higgsfield.ai";
export const SOUL2_PATH = "/higgsfield-ai/soul/v2/image-to-image";
const MAX_IMAGE_BYTES = 30_000_000;
/** Statuses that mean "keep waiting"; anything else that is not "completed" is a failure. */
const RUNNING = new Set(["queued", "pending", "in_progress", "processing", "running", "waiting"]);

export type SoulAspect = "9:16" | "16:9" | "4:3" | "3:4" | "1:1" | "2:3" | "3:2";

export class HiggsfieldError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
  }
}

interface Options {
  /** "KEY_ID:KEY_SECRET", server-side only. */
  credentials: string;
  fetchImpl?: typeof fetch;
  pollMs?: number;
  deadlineMs?: number;
  baseUrl?: string;
}

export class HiggsfieldRest {
  private f: typeof fetch;
  private base: string;

  constructor(private opts: Options) {
    const parts = opts.credentials.split(":");
    if (parts.length !== 2 || !parts[0] || !parts[1]) throw new Error("HF_KEY must look like KEY_ID:KEY_SECRET");
    this.f = opts.fetchImpl ?? fetch;
    this.base = (opts.baseUrl ?? HIGGSFIELD_API).replace(/\/$/, "");
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await this.f(this.base + path, {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
      headers: {
        Authorization: `Key ${this.opts.credentials}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const why =
        res.status === 401 ? "invalid credentials"
        : res.status === 403 ? "not enough credits"
        : res.status === 422 || res.status === 400 ? "the request was rejected"
        : res.statusText;
      throw new HiggsfieldError(`Higgsfield ${res.status}: ${why}`, res.status);
    }
    return (await res.json()) as T;
  }

  async upload(bytes: Buffer, contentType: "image/png" | "image/jpeg"): Promise<string> {
    const link = await this.call<{ upload_url: string; public_url: string }>("POST", "/files/generate-upload-url", {
      content_type: contentType,
    });
    if (!link.upload_url?.startsWith("https://") || !link.public_url?.startsWith("https://")) {
      throw new HiggsfieldError("Higgsfield returned an unexpected upload link");
    }
    const put = await this.f(link.upload_url, {
      method: "PUT",
      redirect: "error",
      signal: AbortSignal.timeout(60_000),
      headers: { "Content-Type": contentType },
      body: new Uint8Array(bytes),
    });
    if (!put.ok) throw new HiggsfieldError(`Higgsfield upload failed (${put.status})`, put.status);
    return link.public_url;
  }

  /** Upload the portrait, run Soul 2, wait, and download the first image. */
  async soul2(input: {
    portrait: Buffer;
    mime: "image/png" | "image/jpeg";
    prompt: string;
    aspect: SoulAspect;
    seed?: number;
  }): Promise<{ request_id: string; bytes: Buffer }> {
    const imageUrl = await this.upload(input.portrait, input.mime);
    const body: Record<string, unknown> = {
      image_url: imageUrl,
      prompt: input.prompt,
      aspect_ratio: input.aspect,
      resolution: "1080p",
      batch_size: 1,
      enhance_prompt: true,
    };
    if (input.seed !== undefined) body.seed = input.seed;
    type Status = { request_id?: string; status: string; images?: { url: string }[] };
    let res = await this.call<Status>("POST", SOUL2_PATH, body);
    const requestId = res.request_id;
    if (!requestId) throw new HiggsfieldError("Higgsfield did not return a request id");
    const started = Date.now();
    const deadline = this.opts.deadlineMs ?? 150_000;
    while (RUNNING.has(res.status)) {
      if (Date.now() - started > deadline) throw new HiggsfieldError("Higgsfield took too long; try again");
      await sleep(this.opts.pollMs ?? 2000);
      res = await this.call<Status>("GET", `/requests/${encodeURIComponent(requestId)}/status`);
    }
    if (res.status === "nsfw") throw new HiggsfieldError("Higgsfield's moderation rejected the image");
    if (res.status !== "completed") throw new HiggsfieldError("Higgsfield could not generate the image");
    const url = res.images?.find((i) => i.url)?.url;
    if (!url) throw new HiggsfieldError("Higgsfield returned no image");
    return { request_id: requestId, bytes: await downloadMedia(url, MAX_IMAGE_BYTES, this.f, 30_000) };
  }
}
