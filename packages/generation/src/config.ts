import { CaptureClient } from "./capture-client.js";
import { DraftService } from "./drafts.js";
import { EventPoller } from "./events.js";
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
  eventPollMs: number; // 0 turns the capture event consumer off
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
    eventPollMs: readPollMs(env.GENERATION_EVENT_POLL_MS),
  };
}

function readPollMs(raw: string | undefined): number {
  const ms = Number(raw ?? 5000);
  if (!Number.isFinite(ms) || ms < 0) throw new Error("GENERATION_EVENT_POLL_MS must be 0 or more");
  return ms;
}

/** Consumer of capture's `identity.asset.erased` events, or null when polling is off. */
export function buildEventPoller(e: Env, drafts: DraftService): EventPoller | null {
  if (e.eventPollMs === 0) return null;
  return new EventPoller(new CaptureClient(e.captureUrl, e.captureToken), drafts, e.draftsDir, e.provider);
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
