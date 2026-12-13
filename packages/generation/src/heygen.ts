/**
 * HeyGen v3 talking-photo video (ADR 0015). One approved portrait plus a guarded script becomes
 * a short presenter clip through `POST /v3/videos` with `type: "image"` and the Avatar IV engine.
 *
 * Retention: the portrait is sent inline as base64, so no reusable asset or photo avatar is
 * created at HeyGen, and the rendered video is deleted there (`DELETE /v3/videos/{id}`) as soon
 * as we have downloaded it. Nothing is left at the provider that withdrawal would need to chase.
 */
import { downloadMedia, sleep } from "./media.ts";

export const HEYGEN_API = "https://api.heygen.com";
const MAX_VIDEO_BYTES = 60_000_000;

export type HeyGenAspect = "9:16" | "16:9" | "1:1" | "4:5" | "5:4";

export interface HeyGenVideoRequest {
  portrait: Buffer;
  mime: "image/png" | "image/jpeg";
  script: string;
  aspect: HeyGenAspect;
  title: string;
  voiceId?: string;
}

export interface HeyGenVideo {
  video_id: string;
  bytes: Buffer;
  duration: number | null;
  deleted_at_provider: boolean;
}

export class HeyGenError extends Error {
  constructor(message: string, public status?: number, public code?: string) {
    super(message);
  }
}

interface Options {
  apiKey: string;
  fetchImpl?: typeof fetch;
  pollMs?: number;
  /** Stop polling this long after `render` starts. Keep download, delete and encode inside the host limit. */
  deadlineMs?: number;
  /** Download timeout for the finished clip. */
  downloadMs?: number;
  baseUrl?: string;
}

export class HeyGenClient {
  private f: typeof fetch;
  private base: string;
  private pollMs: number;
  private deadlineMs: number;

  constructor(private opts: Options) {
    if (!opts.apiKey) throw new Error("HEYGEN_API_KEY is not set");
    this.f = opts.fetchImpl ?? fetch;
    this.base = (opts.baseUrl ?? HEYGEN_API).replace(/\/$/, "");
    this.pollMs = opts.pollMs ?? 4000;
    this.deadlineMs = opts.deadlineMs ?? 150_000;
  }

  private async call<T>(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
    timeoutMs = 20_000,
  ): Promise<T> {
    const res = await this.f(this.base + path, {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "x-api-key": this.opts.apiKey,
        accept: "application/json",
        ...(body ? { "content-type": "application/json" } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {}
    if (!res.ok) {
      const err = (json as { error?: { code?: string; message?: string } } | null)?.error;
      throw new HeyGenError(`HeyGen ${res.status}: ${err?.message ?? res.statusText}`, res.status, err?.code);
    }
    return json as T;
  }

  /** First active public voice for a language, for accounts that did not set HEYGEN_VOICE_ID. */
  async defaultVoice(language = "English"): Promise<string> {
    const q = new URLSearchParams({ type: "public", language, limit: "20" });
    const res = await this.call<{ data: { voice_id: string; status?: string }[] }>(
      "GET",
      `/v3/models/audio/voices?${q}`,
      undefined,
      {},
      10_000,
    );
    const voice = res.data.find((v) => !v.status || v.status === "ACTIVE");
    if (!voice) throw new HeyGenError("HeyGen returned no usable voice");
    return voice.voice_id;
  }

  async createVideo(req: HeyGenVideoRequest, idempotencyKey: string): Promise<string> {
    const voice = req.voiceId ?? (await this.defaultVoice());
    const body = {
        type: "image",
        image: { type: "base64", media_type: req.mime, data: req.portrait.toString("base64") },
        engine: { type: "avatar_iv" },
        script: req.script,
        voice_id: voice,
        aspect_ratio: req.aspect,
        resolution: "720p",
        title: req.title.slice(0, 100),
        output_format: "mp4",
    };
    const create = () =>
      this.call<{ data: { video_id: string } }>("POST", "/v3/videos", body, { "Idempotency-Key": idempotencyKey });
    let res: { data: { video_id: string } };
    try {
      res = await create();
    } catch (e) {
      // A timeout may hide a job HeyGen accepted. Retrying with the same idempotency key returns that
      // job's id instead of a second render, so it can still be deleted.
      if (e instanceof HeyGenError) throw e;
      res = await create();
    }
    if (!res?.data?.video_id) throw new HeyGenError("HeyGen did not return a video id");
    return res.data.video_id;
  }

  async status(videoId: string) {
    const res = await this.call<{
      data: { status: string; video_url?: string; duration?: number; failure_message?: string; failure_code?: string };
    }>("GET", `/v3/videos/${encodeURIComponent(videoId)}`);
    return res.data;
  }

  async deleteVideo(videoId: string): Promise<boolean> {
    try {
      await this.call("DELETE", `/v3/videos/${encodeURIComponent(videoId)}`, undefined, {}, 10_000);
      return true;
    } catch (e) {
      return e instanceof HeyGenError && e.status === 404;
    }
  }

  /** Create, wait, download, then delete the provider copy whatever happened. */
  async render(req: HeyGenVideoRequest, idempotencyKey: string): Promise<HeyGenVideo> {
    const started = Date.now();
    const videoId = await this.createVideo(req, idempotencyKey);
    let outcome: { bytes: Buffer; duration: number | null } | null = null;
    let failure: Error | null = null;
    try {
      for (;;) {
        const s = await this.status(videoId);
        if (s.status === "completed") {
          if (!s.video_url) throw new HeyGenError("HeyGen finished without a video URL");
          const bytes = await downloadMedia(s.video_url, MAX_VIDEO_BYTES, this.f, this.opts.downloadMs ?? 40_000);
          outcome = { bytes, duration: s.duration ?? null };
          break;
        }
        if (s.status === "failed") {
          throw new HeyGenError(`HeyGen could not render the clip: ${s.failure_message ?? s.failure_code ?? "unknown"}`);
        }
        if (Date.now() - started > this.deadlineMs) throw new HeyGenError("HeyGen took too long; try again");
        await sleep(this.pollMs);
      }
    } catch (e) {
      failure = e as Error;
    }
    const deleted = await this.deleteVideo(videoId);
    if (failure || !outcome) throw failure ?? new HeyGenError("HeyGen render failed");
    return { video_id: videoId, ...outcome, deleted_at_provider: deleted };
  }
}
