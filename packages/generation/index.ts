import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import ffmpegStatic from "ffmpeg-static";

// Hosts such as Vercel have no system ffmpeg or fonts, so both ship with the app:
// ffmpeg-static's binary (traced in apps/web/next.config.ts) and a DejaVu font for drawtext.
const FFMPEG = process.env.FFMPEG_PATH || ffmpegStatic || "ffmpeg";
const FONT_FILE = [
  process.env.GENERATION_FONT_FILE,
  join(process.cwd(), "../../packages/generation/assets/fonts/DejaVuSans.ttf"), // cwd = apps/web
  join(process.cwd(), "packages/generation/assets/fonts/DejaVuSans.ttf"), // cwd = repo root
].find((p): p is string => Boolean(p && existsSync(p)));
// drawtext option value: forward slashes, escaped drive-letter colon (Windows dev machines).
const fontOption = FONT_FILE ? `fontfile='${FONT_FILE.replace(/\\/g, "/").replace(/:/g, "\\:")}':` : "";

/** Where the media tools were found, for /api/health. No secrets. */
export function mediaTools() {
  return { ffmpeg: FFMPEG === "ffmpeg" ? "system" : "bundled", fontFile: FONT_FILE ? "bundled" : null };
}

export function provider() {
  const name = process.env.GENERATION_PROVIDER ?? "mock";
  if (name === "mock" || (name === "fal" && process.env.FAL_KEY)) return name;
  return "unavailable";
}

// Pipe only local bytes through ffmpeg. Never let a provider choose a file path or a filter.
function render(input: Buffer | string, args: string[], filter: string, video: boolean) {
  return new Promise<Buffer>((resolve, reject) => {
    const output = video
      ? ["-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "frag_keyframe+empty_moov", "-f", "mp4"]
      : ["-frames:v", "1", "-f", "image2pipe", "-vcodec", "mjpeg", "-q:v", "2"];
    // The binary and font are traced explicitly (apps/web/next.config.ts), not by static analysis.
    const child = spawn(
      /*turbopackIgnore: true*/ FFMPEG,
      [
        "-v",
        "error",
        "-protocol_whitelist",
        typeof input === "string" ? "file" : "pipe",
        ...args,
        "-i",
        typeof input === "string" ? input : "pipe:0",
        "-t",
        "6",
        "-vf",
        filter,
        ...output,
        "pipe:1",
      ],
      { timeout: 45000, stdio: ["pipe", "pipe", "pipe"] },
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

export async function generate(source: Buffer, kind: string, prompt: string, expected: string) {
  const video = kind === "video";
  const mock = expected === "mock";
  if (expected !== provider() || expected === "unavailable") throw new Error("Provider changed");
  let bytes = source;
  if (!mock) {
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
    if (url.protocol !== "https:" || !/(^|\.)fal\.media$/.test(url.hostname))
      throw new Error("Unexpected output host");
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
    bytes = Buffer.concat(parts);
  }
  const motion =
    mock && video
      ? "zoompan=z='min(zoom+0.001,1.12)':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=120:s=768x768:fps=24,"
      : "";
  const label = mock ? "AI preview - Simulated" : "AI generated";
  const filter =
    motion +
    "scale=768:-2,drawtext=" +
    fontOption +
    "text='" +
    label +
    "':x=24:y=h-52:fontsize=24:fontcolor=white:box=1:boxcolor=black@0.8:boxborderw=8";
  if (!video || mock) return render(bytes, ["-f", "image2pipe"], filter, video);
  // MP4 metadata may be at the end of the file, so the demuxer must be able to seek.
  const dir = await mkdtemp(join(tmpdir(), "statueto-"));
  try {
    const path = join(dir, "input.mp4");
    await writeFile(path, bytes, { mode: 0o600 });
    return await render(path, ["-f", "mov"], filter, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
