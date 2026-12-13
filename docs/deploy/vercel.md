# Deploying Statueto to Vercel (no Docker)

The web app (`apps/web`) runs on Vercel with a **Neon** Postgres database from Vercel Storage. Sign-in is handled by the app itself (ADR-0014), so there is no Supabase and no email confirmation. Face detection runs in the browser (MediaPipe JS), so the Python capture service is not part of this deploy.

## How it fits together

| Piece | Where it runs | Configured by |
| --- | --- | --- |
| Next.js app | Vercel project `statueto`, root `apps/web`, Node 24, pnpm 12 via Corepack, functions in `fra1` | Project settings + `ENABLE_EXPERIMENTAL_COREPACK=1` |
| Postgres | Neon (Vercel Storage), connected to the project | Integration injects `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `POSTGRES_*`, `PG*` |
| Migrations | Every Vercel build, before `next build` | `apps/web/scripts/vercel-db-setup.mjs` applies `supabase/migrations/*.sql` once each |
| App DB roles `web_app`, `identity_svc`, `auth_svc` | Neon pooler | Passwords derived from `DB_ROLE_SECRET` (`apps/web/src/server/db/hosted.ts`) |
| Sign-in | Next.js server functions | `apps/web/src/server/auth`, sessions in `app_auth.session` |
| Generation previews | Vercel functions | `ffmpeg-static` binary + vendored DejaVu font, traced in `apps/web/next.config.ts` |

## Project environment variables (besides Neon's)

| Variable | Value |
| --- | --- |
| `ENABLE_EXPERIMENTAL_COREPACK` | `1` (use `packageManager: pnpm@12`) |
| `DB_ROLE_SECRET` | 32 random bytes, hex (sensitive) |
| `SCAN_VAULT_SECRET` | 32 random bytes, hex (sensitive) |
| `SIMULATED_VERIFICATION`, `SIMULATED_PAYMENT`, `FICTIONAL_ONLY` | `true` for the Hackstage demo |
| `GENERATION_PROVIDER` | `mock`, `fal` with `FAL_KEY`, or `higgsfield-heygen` with `HF_KEY` (`KEY_ID:KEY_SECRET`) and `HEYGEN_API_KEY` (ADR-0015). Optional `HEYGEN_VOICE_ID`. Mark keys as sensitive. |

## Caveats

- Neon's integration also gives the project the owner login (`DATABASE_URL`). The app ignores it whenever `DB_ROLE_SECRET` is set and connects only as its three roles; only the build-time migration step uses the owner login.
- Rotating `DB_ROLE_SECRET` needs a redeploy (the build resets the role passwords).
- Sign-in has no rate limiting, password reset or email verification yet (ADR-0014).
