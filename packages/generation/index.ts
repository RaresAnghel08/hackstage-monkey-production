import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import ffmpegStatic from "ffmpeg-static";
import { HeyGenClient } from "./src/heygen.ts";
import { HiggsfieldRest } from "./src/higgsfield-rest.ts";
import { checkScript, cropFilter, generatorAspect, platform, type CampaignBrief, type PostAspect } from "./src/social.ts";

export {
  PLATFORMS,
  SCRIPT_MAX_CHARS,
  SPOKEN_DISCLOSURE,
  checkScript,
  defaultScript,
  plan,
  platformsFor,
} from "./src/social.ts";
export type { CampaignBrief, Platform, PostCopy, PostPlan } from "./src/social.ts";

// Hosts such as Vercel have no system ffmpeg, so ffmpeg-static's binary ships with the app (traced in
// apps/web/next.config.ts). Its Linux build has no drawtext (no libfreetype), so the visible AI label
// (I-9) is a pre-rendered PNG overlaid with the core `overlay` filter (scripts/make-labels.mjs).
const FFMPEG: string = process.env.FFMPEG_PATH || (ffmpegStatic as unknown as string | null) || "ffmpeg";
const LABEL_DIR = [
  join(process.cwd(), "../../packages/generation/assets/labels"), // cwd = apps/web
  join(process.cwd(), "packages/generation/assets/labels"), // cwd = repo root
].find((p) => existsSync(p));
const LABELS = { mock: "ai-preview-simulated.png", real: "ai-generated.png" } as const;

function labelFile(kind: keyof typeof LABELS): string {
  const file = LABEL_DIR && join(LABEL_DIR, LABELS[kind]);
  // Never return AI media without its visible label.
  if (!file || !existsSync(file)) throw new Error("AI label image missing");
  return file;
}

/** Where the media tools were found, for /api/health. No secrets. */
export function mediaTools() {
  return { ffmpeg: FFMPEG === "ffmpeg" ? "system" : "bundled", labels: LABEL_DIR ? "bundled" : null };
}

/** Higgsfield Soul 2 for stills and HeyGen Avatar IV for presenter clips (ADR 0015). */
export const STUDIO = "higgsfield-heygen";

export function provider() {
  const name = process.env.GENERATION_PROVIDER ?? "mock";
  if (name === "mock" || (name === "fal" && process.env.FAL_KEY)) return name;
  if (name === STUDIO && process.env.HF_KEY && process.env.HEYGEN_API_KEY) return name;
  return "unavailable";
}

/** Plain-language description of what a provider receives, for the agreement and the brand. */
export function providerLabel(name: string) {
  if (name === "mock") return "Local simulated previews";
  if (name === "fal") return "fal.ai · FLUX Kontext / Kling 2.1 receives the portrait and prompt";
  if (name === STUDIO)
    return "Higgsfield Soul 2 makes stills and keeps the uploaded portrait and output (no delete API). HeyGen Avatar IV makes presenter clips from the portrait and script and its copy is deleted after download";
  return "Unavailable";
}

// Pipe only local bytes through ffmpeg. Never let a provider choose a file path or a filter.
function render(
  input: Buffer | string,
  args: string[],
  filter: string,
  video: boolean,
  overlay?: string,
  { seconds = 6, audio = false }: { seconds?: number; audio?: boolean } = {},
) {
  return new Promise<Buffer>((resolve, reject) => {
    const sound = audio ? ["-map", "0:a?", "-c:a", "aac", "-b:a", "128k"] : ["-an"];
    const output = video
      ? [
          ...sound,
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-pix_fmt",
          "yuv420p",
          "-movflags",
          "frag_keyframe+empty_moov",
          "-f",
          "mp4",
        ]
      : ["-frames:v", "1", "-f", "image2pipe", "-vcodec", "mjpeg", "-q:v", "2"];
    // The binary and font are traced explicitly (apps/web/next.config.ts), not by static analysis.
    const child = spawn(
      /*turbopackIgnore: true*/ FFMPEG,
      [
        "-v",
        "error",
        "-protocol_whitelist",
        typeof input === "string" ? "file" : overlay ? "pipe,file" : "pipe",
        ...args,
        "-i",
        typeof input === "string" ? input : "pipe:0",
        ...(overlay ? ["-i", overlay] : []),
        "-t",
        String(seconds),
        ...(overlay
          ? ["-filter_complex", `[0:v]${filter}[base];[base][1:v]overlay=16:main_h-overlay_h-16[out]`, "-map", "[out]"]
          : ["-vf", filter]),
        ...output,
        "pipe:1",
      ],
      // Longer clips get more encode time; the total stays inside the function limit (ADR 0015).
      { timeout: 45000 + seconds * 1000, stdio: ["pipe", "pipe", "pipe"] },
    );
    const chunks: Buffer[] = [];
    let size = 0;
    // Keep the tail of ffmpeg's own error output for server logs and /api/health; callers show users a generic message.
    let errTail = "";
    child.stderr.on("data", (chunk: Buffer) => {
      errTail = (errTail + chunk.toString("utf8")).slice(-600);
    });
    child.stdout.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > 25000000) child.kill();
      else chunks.push(chunk);
    });
    child.stdin.on("error", reject);
    child.once("error", reject);
    child.once("close", (code) =>
      code === 0 && size
        ? resolve(Buffer.concat(chunks))
        : reject(new Error(`Media conversion failed (exit ${code}): ${errTail.trim().split(/\r?\n/).slice(-3).join(" | ")}`)),
    );
    child.stdin.end(typeof input === "string" ? undefined : input);
  });
}

export function portrait(bytes: Buffer) {
  return render(bytes, ["-f", "image2pipe", "-c:v", "png"], "scale=768:768", false);
}

export interface GenerateOptions {
  /** A platform id from PLATFORMS: sets the output ratio and, for clips, the length cap. */
  platform?: string;
  /** Spoken words for a presenter clip; required by the Higgsfield + HeyGen provider for video. */
  script?: string;
  /** Short label stored with the provider job, e.g. the campaign title. No personal data. */
  title?: string;
  /** Stable id of this render (the creative id), sent as the idempotency key. */
  requestId?: string;
  /** Agreed terms; lets the script guard ignore brand and product names. */
  brief?: CampaignBrief;
}

const imageMime = (b: Buffer) => (b[0] === 0x89 && b[1] === 0x50 ? "image/png" : "image/jpeg") as "image/png" | "image/jpeg";

async function studio(source: Buffer, video: boolean, prompt: string, aspect: PostAspect, o: GenerateOptions) {
  const env = process.env;
  if (video) {
    const script = (o.script ?? "").trim();
    const problems = checkScript(script, undefined, o.brief);
    if (problems.length) throw new Error("Script refused: " + problems.join("; "));
    const heygen = new HeyGenClient({ apiKey: env.HEYGEN_API_KEY ?? "" });
    const clip = await heygen.render(
      {
        portrait: source,
        mime: imageMime(source),
        script,
        aspect: generatorAspect(aspect, "heygen") as "9:16",
        title: o.title ?? "Statueto draft",
        voiceId: env.HEYGEN_VOICE_ID || undefined,
      },
      o.requestId ?? randomUUID(),
    );
    return clip.bytes;
  }
  const hf = new HiggsfieldRest({ credentials: env.HF_KEY ?? "" });
  const still = await hf.soul2({
    portrait: source,
    mime: imageMime(source),
    prompt,
    aspect: generatorAspect(aspect, "higgsfield") as "1:1",
  });
  return still.bytes;
}

async function fal(source: Buffer, video: boolean, prompt: string) {
  const endpoint = video ? "fal-ai/kling-video/v2.1/standard/image-to-video" : "fal-ai/flux-pro/kontext";
  const response = await fetch("https://fal.run/" + endpoint, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(180000),
    headers: {
      Authorization: "Key " + process.env.FAL_KEY,
      "Content-Type": "application/json",
      "X-Fal-Store-IO": "0",
    },
    body: JSON.stringify({ prompt, image_url: "data:image/jpeg;base64," + source.toString("base64") }),
  });
  if (!response.ok) throw new Error("Generation failed");
  const result = await response.json();
  const url = new URL(video ? result.video.url : result.images[0].url);
  if (url.protocol !== "https:" || !/(^|\.)fal\.media$/.test(url.hostname)) throw new Error("Unexpected output host");
  const media = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(30000) });
  if (!media.ok || !media.body) throw new Error("Missing file");
  const reader = media.body.getReader();
  const parts: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > 32000000) {
      await reader.cancel();
      throw new Error("Oversized file");
    }
    parts.push(value);
  }
  return Buffer.concat(parts);
}

export async function generate(
  source: Buffer,
  kind: string,
  prompt: string,
  expected: string,
  options: GenerateOptions = {},
) {
  const video = kind === "video";
  const mock = expected === "mock";
  if (expected !== provider() || expected === "unavailable") throw new Error("Provider changed");
  const target = options.platform ? platform(options.platform) : undefined;
  if (options.platform && (!target || target.kind !== kind)) throw new Error("Platform does not match the format");
  const aspect: PostAspect = target?.aspect ?? (video ? "9:16" : "1:1");
  const talking = expected === STUDIO && video;
  let bytes = source;
  if (expected === STUDIO) bytes = await studio(source, video, prompt, aspect, options);
  else if (!mock) bytes = await fal(source, video, prompt);
  const motion =
    mock && video
      ? "zoompan=z='min(zoom+0.001,1.12)':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=120:s=768x768:fps=24,"
      : "";
  const label = labelFile(mock ? "mock" : "real");
  // Crop only when a platform asks for a ratio, so the earlier square output stays unchanged.
  // Never upscale: a 720p presenter clip stays 720 wide.
  const filter = motion + (target ? cropFilter(target.aspect) + "," : "") + "scale='trunc(min(768,iw)/2)*2':-2";
  if (!video || mock) return render(bytes, ["-f", "image2pipe"], filter, video, label);
  // MP4 metadata may be at the end of the file, so the demuxer must be able to seek.
  const dir = await mkdtemp(join(tmpdir(), "statueto-"));
  try {
    const path = join(dir, "input.mp4");
    await writeFile(path, bytes, { mode: 0o600 });
    // Presenter clips keep their voice and run up to the placement's length cap.
    const clip = talking ? { audio: true, seconds: target?.maxSeconds || 30 } : {};
    return await render(path, ["-f", "mov"], filter, true, label, clip);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
