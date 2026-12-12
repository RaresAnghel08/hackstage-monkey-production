import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { CaptureEventsApi } from "../src/capture-client.js";
import { readEnv } from "../src/config.js";
import { CURSOR_FILE, EventPoller, type Logger } from "../src/events.js";
import type { CaptureEvent, EventsPage } from "../src/types.js";

const A1 = "ast_01JAAAAAAAAAAAAAAAAAAAAAAA";
const A2 = "ast_01JBBBBBBBBBBBBBBBBBBBBBBB";

function ev(seq: number, type: string, assetId: string, eventId = `e${seq}`): CaptureEvent {
  return { seq, event_id: eventId, type, occurred_at: "2026-12-12T10:00:00Z", payload: { asset_id: assetId } };
}

class FakeFeed implements CaptureEventsApi {
  calls: number[] = [];
  fail = false;
  constructor(public log: CaptureEvent[], public stream = "mem:1") {}
  async events(after: number, limit: number): Promise<EventsPage> {
    this.calls.push(after);
    if (this.fail) throw new Error("capture down");
    const page = this.log.filter((e) => e.seq > after).slice(0, limit);
    return { stream_id: this.stream, events: page, next_after: page.at(-1)?.seq ?? after };
  }
}

class FakeDrafts {
  erased: string[] = [];
  failFor: string | null = null;
  async eraseAsset(assetId: string): Promise<boolean> {
    if (assetId === this.failFor) throw new Error("disk full");
    this.erased.push(assetId);
    return true;
  }
}

const quiet: Logger & { lines: string[] } = {
  lines: [],
  info(m) { this.lines.push(m); },
  warn(m) { this.lines.push(m); },
  error(m) { this.lines.push(m); },
};

async function dir(): Promise<string> {
  return mkdtemp(join(tmpdir(), "gen-events-"));
}

async function cursor(d: string): Promise<{ stream_id: string; after: number; recent: string[] }> {
  return JSON.parse(await readFile(join(d, CURSOR_FILE), "utf8"));
}

describe("event poller", () => {
  it("erases drafts once per erased asset and persists the cursor", async () => {
    const d = await dir();
    const feed = new FakeFeed([
      ev(1, "capture.session.completed", A1),
      ev(2, "identity.asset.erased", A1),
      ev(3, "identity.package.version_created", A2),
    ]);
    const drafts = new FakeDrafts();
    assert.equal(await new EventPoller(feed, drafts, d, "mock", quiet).pollOnce(), 3);
    assert.deepEqual(drafts.erased, [A1]);
    assert.equal((await cursor(d)).after, 3);

    // A new poller (restart) resumes from the stored cursor.
    feed.log.push(ev(4, "identity.asset.erased", A2));
    const again = new EventPoller(feed, drafts, d, "mock", quiet);
    assert.equal(await again.pollOnce(), 1);
    assert.deepEqual(drafts.erased, [A1, A2]);
    assert.deepEqual(feed.calls, [0, 3]); // resumed after seq 3, not from 0
  });

  it("ignores redelivered event ids", async () => {
    const d = await dir();
    const feed = new FakeFeed([ev(1, "identity.asset.erased", A1, "same"), ev(2, "identity.asset.erased", A1, "same")]);
    const drafts = new FakeDrafts();
    await new EventPoller(feed, drafts, d, "mock", quiet).pollOnce();
    assert.deepEqual(drafts.erased, [A1]);
    assert.equal((await cursor(d)).after, 2);
  });

  it("leaves the cursor where it was when the feed or a handler fails", async () => {
    const d = await dir();
    await writeFile(join(d, CURSOR_FILE), JSON.stringify({ stream_id: "mem:1", after: 1, recent: ["e1"] }));
    const feed = new FakeFeed([ev(1, "x", A1), ev(2, "identity.asset.erased", A2), ev(3, "identity.asset.erased", A1)]);
    feed.fail = true;
    const drafts = new FakeDrafts();
    const poller = new EventPoller(feed, drafts, d, "mock", quiet);
    assert.equal(await poller.pollOnce(), 0);
    assert.equal((await cursor(d)).after, 1);

    feed.fail = false;
    drafts.failFor = A2;
    assert.equal(await poller.pollOnce(), 0);
    assert.equal((await cursor(d)).after, 1);
    assert.deepEqual(drafts.erased, []);

    drafts.failFor = null;
    assert.equal(await poller.pollOnce(), 2);
    assert.deepEqual(drafts.erased, [A2, A1]);
    assert.equal((await cursor(d)).after, 3);
  });

  it("reads again from 0 when capture's stream restarts", async () => {
    const d = await dir();
    await writeFile(join(d, CURSOR_FILE), JSON.stringify({ stream_id: "mem:old", after: 9, recent: [] }));
    const feed = new FakeFeed([ev(1, "identity.asset.erased", A1)], "mem:new");
    const drafts = new FakeDrafts();
    assert.equal(await new EventPoller(feed, drafts, d, "mock", quiet).pollOnce(), 1);
    assert.deepEqual(drafts.erased, [A1]);
    assert.deepEqual(await cursor(d), { stream_id: "mem:new", after: 1, recent: ["e1"] });
  });

  it("warns that a real provider keeps its copies, without failing", async () => {
    const d = await dir();
    const log = { ...quiet, lines: [] as string[] };
    const feed = new FakeFeed([ev(1, "identity.asset.erased", A1), ev(2, "identity.asset.erased", "../etc")]);
    const drafts = { erased: [] as string[], async eraseAsset(id: string) { if (!id.startsWith("ast_")) return false; this.erased.push(id); return true; } };
    assert.equal(await new EventPoller(feed, drafts, d, "higgsfield-soul2", log).pollOnce(), 2);
    assert.deepEqual(drafts.erased, [A1]);
    assert.ok(log.lines.some((l) => l.includes("cannot be deleted")));
    assert.ok(log.lines.some((l) => l.includes("nothing erased")));
  });

  it("reads GENERATION_EVENT_POLL_MS", () => {
    assert.equal(readEnv({}).eventPollMs, 5000);
    assert.equal(readEnv({ GENERATION_EVENT_POLL_MS: "0" }).eventPollMs, 0);
    assert.throws(() => readEnv({ GENERATION_EVENT_POLL_MS: "-1" }));
  });
});
