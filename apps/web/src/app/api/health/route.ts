import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { generate, mediaTools, portrait } from "@generation";
import { getDb } from "@/server/db/client";

export const dynamic = "force-dynamic";

// 16x16 gray PNG: a synthetic test image, never a face.
const TEST_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFUlEQVR4nGNoIBEwjGoY1dAwbDUAACWEgBBAwRFSAAAAAElFTkSuQmCC",
  "base64",
);

async function timed<T>(fn: () => Promise<T>): Promise<{ ok: boolean; ms: number; detail?: string; value?: T }> {
  const t = Date.now();
  try {
    const value = await fn();
    return { ok: true, ms: Date.now() - t, value };
  } catch (e) {
    return { ok: false, ms: Date.now() - t, detail: (e as Error).message.slice(0, 200) };
  }
}

/** Demo-day check: database as web_app, ffmpeg portrait resize and the labeled mock render. No user data. */
export async function GET() {
  const db = await timed(() => getDb().execute(sql`select 1 as ok`));
  const resize = await timed(() => portrait(TEST_PNG));
  const label = await timed(() => generate(TEST_PNG, "image", "health check", "mock"));
  const body = {
    ok: db.ok && resize.ok && label.ok,
    database: { ok: db.ok, ms: db.ms, detail: db.detail },
    media: mediaTools(),
    portraitResize: { ok: resize.ok, ms: resize.ms, bytes: resize.value?.length, detail: resize.detail },
    labeledRender: { ok: label.ok, ms: label.ms, bytes: label.value?.length, detail: label.detail },
  };
  return NextResponse.json(body, { status: body.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
