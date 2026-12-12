import { sql } from "drizzle-orm";
import { canView } from "@policy";
import { actor, campaigns, matches } from "@/server/licensing/store";
import { getDb } from "@/server/db/client";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = await actor();
  const missing = () => new Response(null, { status: 404 });
  if (!a) return missing();
  const db = getDb();
  const [file] = await db.execute<{ campaign_id: string }>(
    sql`select campaign_id from licensing.creative where id=${id}`,
  );
  if (!file) return missing();
  const [c] = await campaigns(a, file.campaign_id);
  if (!c || !canView(c, a.creator, matches(a, c))) return missing();
  const [output] = await db.execute<{ media: string; kind: string }>(
    sql`select media,kind from licensing.creative where id=${id} and media is not null`,
  );
  if (!output) return missing();
  const bytes = Buffer.from(output.media, "base64");
  const headers = new Headers({
    "Content-Type": output.kind === "video" ? "video/mp4" : "image/jpeg",
    "Cache-Control": "private, no-store",
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
  });
  const range = request.headers.get("range")?.match(/^bytes=(\d+)-(\d*)$/);
  const start = Number(range?.[1] ?? 0),
    end = Math.min(bytes.length - 1, Number(range?.[2] || bytes.length - 1));
  if (start > end) return new Response(null, { status: 416 });
  if (range) headers.set("Content-Range", `bytes ${start}-${end}/${bytes.length}`);
  return new Response(new Uint8Array(bytes.subarray(start, end + 1)), { headers, status: range ? 206 : 200 });
}
