# generation

Provider adapters (architecture.md §10). First provider: Higgsfield Soul 2 image-to-image.

| File | What it does |
| --- | --- |
| `higgsfield.ts` | Uploads the front reference with the official SDK, calls `higgsfield-ai/soul/v2/image-to-image`, never creates a Soul ID (ADR capture-0004). |
| `mock.ts` | `GENERATION_PROVIDER=mock`: returns the front reference, no credentials needed. |
| `guard.ts` | Stand-in for `packages/policy.canDraft` until it exists: consent active, generation scope, known version. |
| `drafts.ts` | Private drafts: visible AI label (`label.ts`), provenance JSON, per-asset erase. |
| `capture-client.ts` | Capture service API: asset status, package, reference bytes, event feed. |
| `events.ts` | Consumer of capture's event feed (`GET /events`): on `identity.asset.erased`, deletes every local draft of the asset. Cursor in `<GENERATION_DRAFTS_DIR>/.event-cursor.json`, dedupe on `event_id`, cursor moves only past handled events. A real provider's copies cannot be deleted through its API, so it logs a warning. |
| `server.ts`, `main.ts` | Local server on 127.0.0.1:8200 for the self-test UI. |
| `cli.ts` | `pnpm generate --asset ast_... --prompt "..."`. |
| `social.ts` | Social placements (Instagram, TikTok, YouTube Shorts, Facebook, LinkedIn, X): ratio, caption limits, disclosure; campaign plan, default script and the script guard (ADR-0015). |
| `heygen.ts` | HeyGen v3 talking-photo clip (Avatar IV): inline portrait, poll, download, delete the provider copy. |
| `higgsfield-rest.ts` | Higgsfield Soul 2 over `fetch` for the web app (no SDK in the function bundle). |
| `index.ts` | Entry the web app imports as `@generation`: `provider()`, `generate(source, kind, prompt, provider, { platform, script })`, label overlay with ffmpeg. |

Environment: `GENERATION_PROVIDER` (`mock` or `higgsfield-soul2`), `HF_KEY` (`KEY_ID:KEY_SECRET`, server-side only), `CAPTURE_URL`, `CAPTURE_INTERNAL_TOKEN`, `GENERATION_DRAFTS_DIR`, `GENERATION_PORT`, `CAPTURE_DEV_ORIGIN`, `GENERATION_EVENT_POLL_MS` (default 5000; 0 turns the event consumer off).

The server wipes the drafts directory at start, cursor included, so a restart replays capture's feed from 0. Erasing is idempotent, so that is safe.

```powershell
pnpm install
pnpm test
pnpm typecheck
```

The full local flow is in [docs/capture/self-test.md](../../docs/capture/self-test.md).
