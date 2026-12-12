import type { DraftJob, DraftResult, GenerationAdapter } from "./types.js";

export const SOUL2_ENDPOINT = "higgsfield-ai/soul/v2/image-to-image";

export interface SoulResponse {
  status: string;
  request_id: string;
  images?: { url: string }[];
}

/** The two provider calls we use; injectable so tests never touch the network. */
export interface HiggsfieldApi {
  uploadImage(png: Buffer): Promise<string>;
  soul2(input: Record<string, unknown>): Promise<SoulResponse>;
}

export class GenerationError extends Error {}

/**
 * Higgsfield Soul 2 image-to-image (ADR capture-0004 constraints):
 * - one reference only, passed as `image_url`; we upload the front reference to Higgsfield's
 *   CDN just for this request;
 * - never a Soul ID / custom reference for a real person: no delete endpoint is documented,
 *   so withdrawal could not be honoured.
 */
export class HiggsfieldSoul2Adapter implements GenerationAdapter {
  id = "higgsfield-soul2";

  constructor(private api: HiggsfieldApi) {}

  supports(output: "image" | "video"): boolean {
    return output === "image";
  }

  async generate(job: DraftJob): Promise<DraftResult> {
    const imageUrl = await this.api.uploadImage(job.front_reference_png);
    const input: Record<string, unknown> = {
      image_url: imageUrl,
      prompt: job.prompt,
      aspect_ratio: job.aspect_ratio ?? "3:4",
      resolution: job.resolution ?? "720p",
      batch_size: 1,
      enhance_prompt: true,
    };
    if (job.seed !== undefined) input.seed = job.seed;
    const res = await this.api.soul2(input);
    if (res.status !== "completed") {
      const why = res.status === "nsfw" ? "rejected by the provider's moderation" : `ended with status ${res.status}`;
      throw new GenerationError(`Higgsfield ${why}`);
    }
    const urls = (res.images ?? []).map((i) => i.url).filter(Boolean);
    if (!urls.length) throw new GenerationError("Higgsfield returned no images");
    return { provider: this.id, provider_request_id: res.request_id, image_urls: urls };
  }
}

/** Real API through the official SDK. Credentials: HF_KEY="KEY_ID:KEY_SECRET", server-side only. */
export async function createHiggsfieldApi(credentials: string): Promise<HiggsfieldApi> {
  const parts = credentials.split(":");
  if (parts.length !== 2 || !parts[0] || !parts[1]) throw new Error("HF_KEY must look like KEY_ID:KEY_SECRET");
  const { HiggsfieldClient } = await import("@higgsfield/client");
  const { createHiggsfieldClient } = await import("@higgsfield/client/v2");
  const uploader = new HiggsfieldClient({ apiKey: parts[0], apiSecret: parts[1] });
  const client = createHiggsfieldClient({ credentials, pollInterval: 2000, maxPollTime: 180_000 });
  return {
    uploadImage: (png) => uploader.uploadImage(png, "png"),
    soul2: async (input) => (await client.subscribe(SOUL2_ENDPOINT, { input, withPolling: true })) as SoulResponse,
  };
}
