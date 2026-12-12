import type { DraftJob, DraftResult, GenerationAdapter } from "./types.js";

/**
 * GENERATION_PROVIDER=mock (architecture.md §11): returns the front reference itself as a
 * data URL, so the whole flow can be exercised without credentials or credits.
 */
export class MockAdapter implements GenerationAdapter {
  id = "mock";

  supports(output: "image" | "video"): boolean {
    return output === "image";
  }

  async generate(job: DraftJob): Promise<DraftResult> {
    return {
      provider: this.id,
      provider_request_id: null,
      image_urls: [`data:image/png;base64,${job.front_reference_png.toString("base64")}`],
    };
  }
}
