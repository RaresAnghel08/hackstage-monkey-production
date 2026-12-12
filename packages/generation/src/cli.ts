/**
 * One-off draft from the terminal:
 *   pnpm generate --asset ast_... --version 1 --prompt "..." [--aspect 3:4] [--resolution 720p]
 */
import { parseArgs } from "node:util";

import { buildDraftService, readEnv } from "./config.js";
import type { AspectRatio, Resolution } from "./types.js";

const { values } = parseArgs({
  options: {
    asset: { type: "string" },
    version: { type: "string", default: "1" },
    prompt: { type: "string" },
    aspect: { type: "string", default: "3:4" },
    resolution: { type: "string", default: "720p" },
    seed: { type: "string" },
  },
});
if (!values.asset || !values.prompt) {
  console.error("usage: pnpm generate --asset ast_... --prompt \"...\" [--version 1]");
  process.exit(1);
}
const env = readEnv();
const drafts = await buildDraftService(env);
const out = await drafts.create({
  asset_id: values.asset,
  version: Number(values.version),
  prompt: values.prompt,
  aspect_ratio: values.aspect as AspectRatio,
  resolution: values.resolution as Resolution,
  ...(values.seed ? { seed: Number(values.seed) } : {}),
});
console.log(JSON.stringify({ ...out, folder: `${env.draftsDir}/${out.asset_id}/${out.draft_id}` }, null, 2));
