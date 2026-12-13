import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { HeyGenClient, HeyGenError } from "../src/heygen.js";
import { HiggsfieldError, HiggsfieldRest } from "../src/higgsfield-rest.js";

type Call = { method: string; url: string; headers: Record<string, string>; body: unknown };

/** A scripted fetch: each handler answers one method+path; every call is recorded. */
function fakeFetch(routes: Record<string, (call: Call) => Response | Promise<Response>>) {
  const calls: Call[] = [];
  const impl = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input instanceof Request ? input.url : input);
    const method = (init.method ?? "GET").toUpperCase();
    const raw = init.body;
    const body = typeof raw === "string" ? JSON.parse(raw) : raw ?? null;
    const call: Call = { method, url, headers: (init.headers ?? {}) as Record<string, string>, body };
    calls.push(call);
    const path = new URL(url).pathname;
    const handler = routes[`${method} ${path}`] ?? routes[`${method} ${new URL(url).host}`];
    if (!handler) return new Response(JSON.stringify({ error: { message: "no route" } }), { status: 404 });
    return handler(call);
  }) as typeof fetch;
  return { impl, calls };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const PORTRAIT = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const MP4 = Buffer.from("fake-mp4-bytes");

describe("HeyGen v3 client", () => {
  const req = { portrait: PORTRAIT, mime: "image/jpeg" as const, script: "Hello.", aspect: "9:16" as const, title: "t" };

  it("renders from an inline photo, downloads, then deletes the provider copy", async () => {
    let polls = 0;
    const { impl, calls } = fakeFetch({
      "POST /v3/videos": () => json({ data: { video_id: "vid_1", status: "waiting" } }),
      "GET /v3/videos/vid_1": () =>
        json({ data: polls++ ? { status: "completed", video_url: "https://files.heygen.example/v.mp4", duration: 8 } : { status: "processing" } }),
      "DELETE /v3/videos/vid_1": () => json({ data: { id: "vid_1", deleted: true } }),
      "GET files.heygen.example": () => new Response(new Uint8Array(MP4)),
    });
    const client = new HeyGenClient({ apiKey: "k", fetchImpl: impl, pollMs: 1 });
    const out = await client.render({ ...req, voiceId: "voice_1" }, "drf_1");

    assert.deepEqual(out.bytes, MP4);
    assert.equal(out.deleted_at_provider, true);
    assert.equal(out.duration, 8);
    const create = calls[0]!;
    assert.equal(create.headers["x-api-key"], "k");
    assert.equal(create.headers["Idempotency-Key"], "drf_1");
    const body = create.body as Record<string, unknown>;
    assert.equal(body.type, "image");
    assert.deepEqual(body.engine, { type: "avatar_iv" });
    assert.deepEqual(body.image, { type: "base64", media_type: "image/jpeg", data: PORTRAIT.toString("base64") });
    assert.equal(body.voice_id, "voice_1");
    assert.equal(body.aspect_ratio, "9:16");
    assert.equal(calls.at(-1)!.method, "DELETE");
  });

  it("picks a public voice when none is configured", async () => {
    const { impl, calls } = fakeFetch({
      "GET /v3/models/audio/voices": () => json({ data: [{ voice_id: "bad", status: "FAILED" }, { voice_id: "v2", status: "ACTIVE" }] }),
      "POST /v3/videos": () => json({ data: { video_id: "vid_2" } }),
    });
    const client = new HeyGenClient({ apiKey: "k", fetchImpl: impl });
    await client.createVideo(req, "x");
    assert.equal((calls[1]!.body as { voice_id: string }).voice_id, "v2");
  });

  it("still deletes at the provider when the render fails, and surfaces the reason", async () => {
    const { impl, calls } = fakeFetch({
      "POST /v3/videos": () => json({ data: { video_id: "vid_3" } }),
      "GET /v3/videos/vid_3": () => json({ data: { status: "failed", failure_message: "no face found" } }),
      "DELETE /v3/videos/vid_3": () => json({ data: { id: "vid_3", deleted: true } }),
    });
    const client = new HeyGenClient({ apiKey: "k", fetchImpl: impl, pollMs: 1 });
    await assert.rejects(client.render({ ...req, voiceId: "v" }, "x"), /no face found/);
    assert.equal(calls.at(-1)!.method, "DELETE");
  });

  it("gives up after the deadline and deletes the job", async () => {
    const { impl, calls } = fakeFetch({
      "POST /v3/videos": () => json({ data: { video_id: "vid_4" } }),
      "GET /v3/videos/vid_4": () => json({ data: { status: "processing" } }),
      "DELETE /v3/videos/vid_4": () => json({ data: { id: "vid_4", deleted: true } }),
    });
    const client = new HeyGenClient({ apiKey: "k", fetchImpl: impl, pollMs: 1, deadlineMs: 5 });
    await assert.rejects(client.render({ ...req, voiceId: "v" }, "x"), /too long/);
    assert.equal(calls.at(-1)!.method, "DELETE");
  });

  it("maps the v3 error shape and refuses a non-HTTPS file URL", async () => {
    const denied = fakeFetch({ "POST /v3/videos": () => json({ error: { code: "unauthorized", message: "bad key" } }, 401) });
    const err = await new HeyGenClient({ apiKey: "k", fetchImpl: denied.impl })
      .createVideo({ ...req, voiceId: "v" }, "x")
      .catch((e: unknown) => e);
    assert.ok(err instanceof HeyGenError);
    assert.equal(err.status, 401);
    assert.equal(err.code, "unauthorized");

    const plain = fakeFetch({
      "POST /v3/videos": () => json({ data: { video_id: "v5" } }),
      "GET /v3/videos/v5": () => json({ data: { status: "completed", video_url: "http://insecure.example/v.mp4" } }),
      "DELETE /v3/videos/v5": () => json({ data: { id: "v5" } }),
    });
    await assert.rejects(
      new HeyGenClient({ apiKey: "k", fetchImpl: plain.impl }).render({ ...req, voiceId: "v" }, "x"),
      /non-HTTPS/,
    );
  });

  it("needs a key", () => assert.throws(() => new HeyGenClient({ apiKey: "" })));

  it("retries a timed-out create with the same idempotency key so the job can still be deleted", async () => {
    let creates = 0;
    const keys: string[] = [];
    const { impl } = fakeFetch({
      "POST /v3/videos": (c) => {
        keys.push(c.headers["Idempotency-Key"]!);
        if (creates++ === 0) throw new DOMException("timed out", "TimeoutError");
        return json({ data: { video_id: "vid_6" } });
      },
    });
    const id = await new HeyGenClient({ apiKey: "k", fetchImpl: impl }).createVideo({ ...req, voiceId: "v" }, "drf_6");
    assert.equal(id, "vid_6");
    assert.deepEqual(keys, ["drf_6", "drf_6"]);
  });

  it("refuses provider file URLs that point at local addresses", async () => {
    const local = fakeFetch({
      "POST /v3/videos": () => json({ data: { video_id: "v7" } }),
      "GET /v3/videos/v7": () => json({ data: { status: "completed", video_url: "https://169.254.169.254/latest" } }),
      "DELETE /v3/videos/v7": () => json({ data: { id: "v7" } }),
    });
    await assert.rejects(
      new HeyGenClient({ apiKey: "k", fetchImpl: local.impl }).render({ ...req, voiceId: "v" }, "x"),
      /local/,
    );
  });
});

describe("Higgsfield Soul 2 over fetch", () => {
  const input = { portrait: PORTRAIT, mime: "image/jpeg" as const, prompt: "studio", aspect: "3:4" as const };

  it("uploads, polls the request and downloads the image", async () => {
    let polled = 0;
    const { impl, calls } = fakeFetch({
      "POST /files/generate-upload-url": () =>
        json({ upload_url: "https://upload.hf.example/put", public_url: "https://cdn.hf.example/in.jpg" }),
      "PUT upload.hf.example": () => new Response(null, { status: 200 }),
      "POST /higgsfield-ai/soul/v2/image-to-image": () => json({ request_id: "r1", status: "queued" }),
      "GET /requests/r1/status": () =>
        json(polled++ ? { request_id: "r1", status: "completed", images: [{ url: "https://cdn.hf.example/out.png" }] } : { request_id: "r1", status: "in_progress" }),
      "GET cdn.hf.example": () => new Response(new Uint8Array(Buffer.from("png-bytes"))),
    });
    const hf = new HiggsfieldRest({ credentials: "id:secret", fetchImpl: impl, pollMs: 1 });
    const out = await hf.soul2(input);

    assert.equal(out.request_id, "r1");
    assert.equal(out.bytes.toString(), "png-bytes");
    assert.equal(calls[0]!.headers.Authorization, "Key id:secret");
    const gen = calls.find((c) => c.url.endsWith("image-to-image"))!;
    assert.deepEqual(
      { image_url: (gen.body as Record<string, unknown>).image_url, aspect: (gen.body as Record<string, unknown>).aspect_ratio },
      { image_url: "https://cdn.hf.example/in.jpg", aspect: "3:4" },
    );
    // The upload goes to the signed URL without our credentials.
    const put = calls.find((c) => c.method === "PUT")!;
    assert.equal(put.headers.Authorization, undefined);
  });

  it("reports moderation and credit problems plainly", async () => {
    const nsfw = fakeFetch({
      "POST /files/generate-upload-url": () => json({ upload_url: "https://u.example/p", public_url: "https://c.example/i" }),
      "PUT u.example": () => new Response(null),
      "POST /higgsfield-ai/soul/v2/image-to-image": () => json({ request_id: "r2", status: "nsfw" }),
    });
    await assert.rejects(new HiggsfieldRest({ credentials: "a:b", fetchImpl: nsfw.impl }).soul2(input), /moderation/);

    const broke = fakeFetch({ "POST /files/generate-upload-url": () => json({}, 403) });
    const err = await new HiggsfieldRest({ credentials: "a:b", fetchImpl: broke.impl }).soul2(input).catch((e: unknown) => e);
    assert.ok(err instanceof HiggsfieldError);
    assert.match(err.message, /credits/);
  });

  it("validates the credential format", () => assert.throws(() => new HiggsfieldRest({ credentials: "nocolon" })));

  it("treats an unknown final status as a failure and polls the original request id", async () => {
    const polled: string[] = [];
    const { impl } = fakeFetch({
      "POST /files/generate-upload-url": () => json({ upload_url: "https://u.example/p", public_url: "https://c.example/i" }),
      "PUT u.example": () => new Response(null),
      "POST /higgsfield-ai/soul/v2/image-to-image": () => json({ request_id: "r9", status: "queued" }),
      "GET /requests/r9/status": (c) => {
        polled.push(c.url);
        return json({ status: "canceled" }); // no request_id echoed back
      },
    });
    await assert.rejects(
      new HiggsfieldRest({ credentials: "a:b", fetchImpl: impl, pollMs: 1 }).soul2(input),
      /could not generate/,
    );
    assert.equal(polled.length, 1);
  });
});
