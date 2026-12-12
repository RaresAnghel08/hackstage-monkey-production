import { CaptureClient } from "./capture-client.js";
import { DraftService } from "./drafts.js";
import { createHiggsfieldApi, HiggsfieldSoul2Adapter } from "./higgsfield.js";
import { MockAdapter } from "./mock.js";
import type { GenerationAdapter } from "./types.js";

export interface Env {
  provider: "mock" | "higgsfield-soul2";
  captureUrl: string;
  captureToken: string;
  draftsDir: string;
  port: number;
  allowedOrigins: string[];
}

export function readEnv(env: NodeJS.ProcessEnv = process.env): Env {
  const provider = env.GENERATION_PROVIDER ?? "mock";
  if (provider !== "mock" && provider !== "higgsfield-soul2") {
    throw new Error("GENERATION_PROVIDER must be mock or higgsfield-soul2");
  }
  return {
    provider,
    captureUrl: env.CAPTURE_URL ?? "http://127.0.0.1:8100",
    captureToken: env.CAPTURE_INTERNAL_TOKEN ?? "",
    draftsDir: env.GENERATION_DRAFTS_DIR ?? ".drafts",
    port: Number(env.GENERATION_PORT ?? 8200),
    allowedOrigins: (env.CAPTURE_DEV_ORIGIN ?? "http://localhost:8100,http://127.0.0.1:8100").split(","),
  };
}

export async function buildDraftService(e: Env, env: NodeJS.ProcessEnv = process.env): Promise<DraftService> {
  let adapter: GenerationAdapter;
  if (e.provider === "higgsfield-soul2") {
    const key = env.HF_KEY ?? env.HF_CREDENTIALS ?? "";
    adapter = new HiggsfieldSoul2Adapter(await createHiggsfieldApi(key));
  } else {
    adapter = new MockAdapter();
  }
  return new DraftService(new CaptureClient(e.captureUrl, e.captureToken), adapter, e.draftsDir);
}
