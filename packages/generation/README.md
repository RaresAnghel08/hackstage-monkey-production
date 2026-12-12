# generation

Provider adapters (architecture.md §10). First provider: Higgsfield Soul 2 image-to-image.

| File | What it does |
| --- | --- |
| `higgsfield.ts` | Uploads the front reference with the official SDK, calls `higgsfield-ai/soul/v2/image-to-image`, never creates a Soul ID (ADR capture-0004). |
| `mock.ts` | `GENERATION_PROVIDER=mock`: returns the front reference, no credentials needed. |
| `guard.ts` | Stand-in for `packages/policy.canDraft` until it exists: consent active, generation scope, known version. |
| `drafts.ts` | Private drafts: visible AI label (`label.ts`), provenance JSON, per-asset erase. |
| `capture-client.ts` | Capture service API: asset status, package, reference bytes. |
| `server.ts`, `main.ts` | Local server on 127.0.0.1:8200 for the self-test UI. |
| `cli.ts` | `pnpm generate --asset ast_... --prompt "..."`. |

Environment: `GENERATION_PROVIDER` (`mock` or `higgsfield-soul2`), `HF_KEY` (`KEY_ID:KEY_SECRET`, server-side only), `CAPTURE_URL`, `CAPTURE_INTERNAL_TOKEN`, `GENERATION_DRAFTS_DIR`, `GENERATION_PORT`, `CAPTURE_DEV_ORIGIN`.

```powershell
pnpm install
pnpm test
pnpm typecheck
```

The full local flow is in [docs/capture/self-test.md](../../docs/capture/self-test.md).
