/**
 * The web-facing entry (index.ts) end to end through the bundled ffmpeg: platform crops, the AI
 * label, and the Higgsfield + HeyGen provider with the network stubbed out.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import ffmpegStatic from "ffmpeg-static";
import sharp from "sharp";

import { generate, provider, providerLabel, STUDIO } from "../index.js";

const FFMPEG = (ffmpegStatic as unknown as string) || "ffmpeg";
const dir = mkdtempSync(join(tmpdir(), "gen-index-"));

/** Width, height and stream kinds of a media file, read from ffmpeg's banner. */
function probe(bytes: Buffer, ext: string) {
  const file = join(dir, `probe-${Date.now()}-${Math.random()}.${ext}`);
  writeFileSync(file, bytes);
  const out = spawnSync(FFMPEG, ["-hide_banner", "-i", file], { encoding: "utf8" }).stderr;
  const size = /Video: [^\n]*?, (\d{2,5})x(\d{2,5})/.exec(out);
  return { width: Number(size?.[1]), height: Number(size?.[2]), audio: /Audio: /.test(out), text: out };
}

let portrait: Buffer;
let talkingClip: Buffer;
const savedEnv = { ...process.env };
const realFetch = globalThis.fetch;

before(async () => {
  portrait = await sharp({ create: { width: 768, height: 768, channels: 3, background: { r: 150, g: 120, b: 100 } } })
    .jpeg()
    .toBuffer();
  // A 2 s 720x1280 clip with a voice-like tone stands in for HeyGen's render.
  const clip = join(dir, "heygen.mp4");
  const made = spawnSync(FFMPEG, [
    "-v", "error", "-f", "lavfi", "-i", "color=c=gray:s=720x1280:d=2:r=24",
    "-f", "lavfi", "-i", "sine=frequency=220:duration=2",
    "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-y", clip,
  ]);
  assert.equal(made.status, 0, String(made.stderr));
  talkingClip = readFileSync(clip);
});

after(() => {
  process.env = savedEnv;
  globalThis.fetch = realFetch;
  rmSync(dir, { recursive: true, force: true });
});

describe("mock provider with platforms", () => {
  before(() => {
    process.env.GENERATION_PROVIDER = "mock";
  });

  it("keeps the square output when no platform is named", async () => {
    const { width, height } = probe(await generate(portrait, "image", "p", "mock"), "jpg");
    assert.equal(width, 768);
    assert.equal(height, 768);
  });

  it("crops a feed still to 4:5", async () => {
    const { width, height } = probe(await generate(portrait, "image", "p", "mock", { platform: "instagram_feed" }), "jpg");
    // 768² source cropped to 4:5 without upscaling.
    assert.equal(height, 768);
    assert.ok(Math.abs(width / height - 0.8) < 0.01, `${width}x${height}`);
  });

  it("crops a short clip to 9:16", async () => {
    const out = probe(await generate(portrait, "video", "p", "mock", { platform: "tiktok" }), "mp4");
    assert.equal(out.height, 768);
    assert.ok(Math.abs(out.height / out.width - 16 / 9) < 0.01, `${out.width}x${out.height}`);
  });

  it("refuses a platform of the wrong kind", async () => {
    await assert.rejects(generate(portrait, "video", "p", "mock", { platform: "linkedin" }), /Platform/);
  });
});

describe("higgsfield-heygen provider", () => {
  before(() => {
    process.env.GENERATION_PROVIDER = STUDIO;
    process.env.HF_KEY = "id:secret";
    process.env.HEYGEN_API_KEY = "test-key";
    process.env.HEYGEN_VOICE_ID = "voice_test";
  });

  it("is available only with both keys", () => {
    assert.equal(provider(), STUDIO);
    delete process.env.HEYGEN_API_KEY;
    assert.equal(provider(), "unavailable");
    process.env.HEYGEN_API_KEY = "test-key";
    assert.match(providerLabel(STUDIO), /deleted after download/);
  });

  it("refuses a presenter script that is a testimonial before calling HeyGen", async () => {
    let called = false;
    globalThis.fetch = (async () => {
      called = true;
      return new Response("{}");
    }) as typeof fetch;
    await assert.rejects(
      generate(portrait, "video", "p", STUDIO, { platform: "tiktok", script: "I love this jacket." }),
      /Script refused/,
    );
    assert.equal(called, false);
  });

  it("renders a labeled 9:16 presenter clip that keeps its voice, and deletes HeyGen's copy", async () => {
    const seen: string[] = [];
    globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
      const url = new URL(String(input instanceof Request ? input.url : input));
      const method = init.method ?? "GET";
      seen.push(`${method} ${url.host}${url.pathname}`);
      if (url.host === "api.heygen.com" && method === "POST") return Response.json({ data: { video_id: "v1" } });
      if (url.host === "api.heygen.com" && method === "GET")
        return Response.json({ data: { status: "completed", video_url: "https://files.heygen.example/v1.mp4" } });
      if (url.host === "api.heygen.com" && method === "DELETE") return Response.json({ data: { id: "v1", deleted: true } });
      if (url.host === "files.heygen.example") return new Response(new Uint8Array(talkingClip));
      return new Response("unexpected", { status: 500 });
    }) as typeof fetch;

    const script = "This presenter is AI-generated. Meet Autumn Layers from Northwind Apparel.";
    const bytes = await generate(portrait, "video", "p", STUDIO, { platform: "instagram_reel", script, requestId: "drf_x" });
    const out = probe(bytes, "mp4");
    assert.ok(out.audio, "presenter clip lost its audio:\n" + out.text);
    assert.equal(out.width, 720, "720p clip must not be upscaled");
    assert.ok(Math.abs(out.height / out.width - 16 / 9) < 0.01);
    assert.deepEqual(seen, [
      "POST api.heygen.com/v3/videos",
      "GET api.heygen.com/v3/videos/v1",
      "GET files.heygen.example/v1.mp4",
      "DELETE api.heygen.com/v3/videos/v1",
    ]);
  });

  it("sends stills to Higgsfield Soul 2 and crops the 3:4 result to 4:5", async () => {
    const still = await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#888" } }).png().toBuffer();
    globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
      const url = new URL(String(input instanceof Request ? input.url : input));
      if (url.pathname === "/files/generate-upload-url")
        return Response.json({ upload_url: "https://up.hf.example/x", public_url: "https://cdn.hf.example/in.jpg" });
      if (url.host === "up.hf.example") return new Response(null);
      if (url.pathname.endsWith("image-to-image")) {
        const body = JSON.parse(String(init.body)) as { aspect_ratio: string };
        assert.equal(body.aspect_ratio, "3:4");
        return Response.json({ request_id: "r", status: "completed", images: [{ url: "https://cdn.hf.example/out.png" }] });
      }
      if (url.host === "cdn.hf.example") return new Response(new Uint8Array(still));
      return new Response("unexpected", { status: 500 });
    }) as typeof fetch;
    const out = probe(await generate(portrait, "image", "studio", STUDIO, { platform: "facebook_feed" }), "jpg");
    assert.equal(out.width, 768);
    assert.equal(out.height, 960);
  });
});
