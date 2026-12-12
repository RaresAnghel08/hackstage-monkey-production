/**
 * Local generation server for the self-test UI (binds 127.0.0.1 only).
 *
 *   GET    /health                    → { provider }
 *   POST   /drafts                    → create a private draft (JSON DraftRequest)
 *   GET    /drafts/{draft_id}/{file}  → labeled PNG
 *   DELETE /assets/{asset_id}         → erase local drafts (identity.asset.erased)
 *
 * Mutating requests need `X-Dev-UI: 1`; CORS allows only the capture dev UI origin.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

import { CaptureHttpError } from "./capture-client.js";
import { DraftRefused, type DraftService } from "./drafts.js";
import { GenerationError } from "./higgsfield.js";
import type { DraftRequest } from "./types.js";

const MAX_BODY = 64 * 1024;

export function createGenerationServer(drafts: DraftService, provider: string, allowedOrigins: string[]): Server {
  return createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Dev-UI");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    }
    try {
      await route(req, res, drafts, provider, origin, allowedOrigins);
    } catch (e) {
      const err = e as Error;
      const code = err instanceof DraftRefused ? 403
        : err instanceof CaptureHttpError ? (err.status === 404 ? 404 : 502)
        : err instanceof GenerationError ? 502 : 500;
      json(res, code, { error: err.message });
    }
  });
}

async function route(req: IncomingMessage, res: ServerResponse, drafts: DraftService, provider: string,
                     origin: string | undefined, allowed: string[]): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const parts = url.pathname.split("/").filter(Boolean);
  if (req.method === "OPTIONS") return void res.writeHead(origin && allowed.includes(origin) ? 204 : 403).end();
  if (req.method === "GET" && url.pathname === "/health") return json(res, 200, { provider });
  if (req.method === "GET" && parts[0] === "drafts" && parts.length === 3) {
    const data = await drafts.file(parts[1]!, parts[2]!);
    if (!data) return json(res, 404, { error: "not found" });
    res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-store" });
    return void res.end(data);
  }
  if (req.headers["x-dev-ui"] !== "1" || (origin && !allowed.includes(origin))) {
    return json(res, 403, { error: "forbidden" });
  }
  if (req.method === "POST" && url.pathname === "/drafts") {
    const body = JSON.parse(await readBody(req)) as DraftRequest;
    return json(res, 201, await drafts.create(body));
  }
  if (req.method === "DELETE" && parts[0] === "assets" && parts.length === 2) {
    return json(res, (await drafts.eraseAsset(parts[1]!)) ? 200 : 400, { asset_id: parts[1] });
  }
  json(res, 404, { error: "not found" });
}

function json(res: ServerResponse, code: number, body: unknown): void {
  res.writeHead(code, { "Content-Type": "application/json" }).end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<string> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw new DraftRefused("request body too large");
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}
