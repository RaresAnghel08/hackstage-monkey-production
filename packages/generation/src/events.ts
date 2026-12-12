/**
 * Consumer of capture's outbox feed (architecture.md §7.2, ADR capture-0005).
 *
 * Reads `GET /events` in order, keeps its cursor in `<draftsDir>/.event-cursor.json` and
 * dedupes on `event_id`, so redelivery and restarts are harmless. On `identity.asset.erased`
 * it deletes every local draft of the asset. The cursor only moves past events that were
 * handled; a failure leaves the rest for the next poll.
 */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

import type { CaptureEventsApi } from "./capture-client.js";
import type { CaptureEvent } from "./types.js";

export const CURSOR_FILE = ".event-cursor.json";
const PAGE = 500;
const MAX_PAGES_PER_POLL = 20;
const RECENT_IDS = 1000;

export interface Eraser {
  eraseAsset(assetId: string): Promise<boolean>;
}

export interface Logger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

interface CursorState {
  stream_id: string | null;
  after: number;
  recent: string[]; // event ids already handled, newest last
}

const EMPTY: CursorState = { stream_id: null, after: 0, recent: [] };

export class EventPoller {
  private cursorPath: string;
  private running = false;

  constructor(
    private feed: CaptureEventsApi,
    private drafts: Eraser,
    draftsDir: string,
    private provider: string,
    private log: Logger = console,
  ) {
    this.cursorPath = join(resolve(draftsDir), CURSOR_FILE);
  }

  /** Read and handle everything new. Returns how many events were handled. Never throws. */
  async pollOnce(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    let handled = 0;
    try {
      let state = await this.load();
      for (let page = 0; page < MAX_PAGES_PER_POLL; page++) {
        let batch = await this.feed.events(state.after, PAGE);
        if (state.stream_id !== null && batch.stream_id !== state.stream_id) {
          // Capture's sequence restarted: read it again from the start (ids still dedupe).
          state = { ...state, after: 0 };
          batch = await this.feed.events(0, PAGE);
        }
        state = { ...state, stream_id: batch.stream_id };
        if (batch.events.length === 0) {
          await this.save(state);
          break;
        }
        for (const event of batch.events) {
          if (!state.recent.includes(event.event_id)) {
            try {
              await this.handle(event);
            } catch (e) {
              await this.save(state);
              this.log.error(`event ${event.event_id} (${event.type}) failed: ${(e as Error).message}`);
              return handled;
            }
            handled++;
            state = { ...state, recent: [...state.recent, event.event_id].slice(-RECENT_IDS) };
          }
          state = { ...state, after: event.seq };
        }
        await this.save(state);
        if (batch.events.length < PAGE) break;
      }
    } catch (e) {
      this.log.error(`event feed unavailable: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
    return handled;
  }

  /** Poll now and then every `intervalMs`; returns a function that stops it. */
  start(intervalMs: number): () => void {
    if (intervalMs <= 0) throw new Error("intervalMs must be positive");
    void this.pollOnce();
    const timer = setInterval(() => void this.pollOnce(), intervalMs);
    timer.unref();
    return () => clearInterval(timer);
  }

  private async handle(event: CaptureEvent): Promise<void> {
    if (event.type !== "identity.asset.erased") return;
    const assetId = event.payload.asset_id;
    if (typeof assetId !== "string" || !(await this.drafts.eraseAsset(assetId))) {
      this.log.warn(`identity.asset.erased ${event.event_id}: no valid asset_id, nothing erased`);
      return;
    }
    this.log.info(`erased local drafts of ${assetId} (identity.asset.erased)`);
    if (this.provider !== "mock") {
      // docs/capture/self-test.md: the Higgsfield API documents no way to delete uploads.
      this.log.warn(`${this.provider}: provider-side copies of ${assetId} cannot be deleted through its API`);
    }
  }

  private async load(): Promise<CursorState> {
    let raw: string;
    try {
      raw = await readFile(this.cursorPath, "utf8");
    } catch {
      return { ...EMPTY };
    }
    let data: Partial<CursorState>;
    try {
      data = JSON.parse(raw) as Partial<CursorState>;
    } catch {
      return { ...EMPTY }; // a damaged cursor replays from 0, which is safe (idempotent)
    }
    return {
      stream_id: typeof data.stream_id === "string" ? data.stream_id : null,
      after: Number.isInteger(data.after) && (data.after ?? 0) >= 0 ? (data.after as number) : 0,
      recent: Array.isArray(data.recent) ? data.recent.filter((x) => typeof x === "string") : [],
    };
  }

  private async save(state: CursorState): Promise<void> {
    await mkdir(dirname(this.cursorPath), { recursive: true });
    const tmp = `${this.cursorPath}.tmp`;
    await writeFile(tmp, JSON.stringify(state));
    await rename(tmp, this.cursorPath);
  }
}
