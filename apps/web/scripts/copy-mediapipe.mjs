// Copies MediaPipe's WebAssembly runtime into public/ so the browser loads it from our own
// origin instead of a CDN. Runs before dev and build; the output is git-ignored.
import { cpSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const pkgDir = dirname(require.resolve("@mediapipe/tasks-vision"));
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "mediapipe", "wasm");
mkdirSync(out, { recursive: true });
cpSync(join(pkgDir, "wasm"), out, { recursive: true });
console.log(`mediapipe wasm -> ${out}`);
