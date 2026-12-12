import { rmSync } from "node:fs";

import { buildDraftService, buildEventPoller, readEnv } from "./config.js";
import { createGenerationServer } from "./server.js";

const env = readEnv();
// Assets live in the capture service's memory; drafts from an earlier run are orphans. The
// event cursor lives there too, so a restart replays capture's feed; erasing is idempotent.
const wipe = () => rmSync(env.draftsDir, { recursive: true, force: true });
wipe();
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => { wipe(); process.exit(0); });
const drafts = await buildDraftService(env);
buildEventPoller(env, drafts)?.start(env.eventPollMs);
createGenerationServer(drafts, env.provider, env.allowedOrigins).listen(env.port, "127.0.0.1", () => {
  console.log(`generation (${env.provider}) on http://127.0.0.1:${env.port}`);
});
