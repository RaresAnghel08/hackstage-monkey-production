# Deploying Statueto to Vercel (no Docker)

The web app (`apps/web`) runs on Vercel with a hosted Supabase project from the Vercel Marketplace. Face detection runs in the browser (MediaPipe JS), so the Python capture service is not part of this deploy.

## How it fits together

| Piece | Where it runs | Configured by |
| --- | --- | --- |
| Next.js app | Vercel, root directory `apps/web`, Node 24, pnpm 12 via Corepack | Vercel project settings + `ENABLE_EXPERIMENTAL_COREPACK=1` |
| Auth + Postgres | Supabase (Vercel Marketplace) | Integration injects `NEXT_PUBLIC_SUPABASE_*`, `SUPABASE_*`, `POSTGRES_*` |
| Migrations | Each Vercel build, before `next build` | `apps/web/scripts/vercel-db-setup.mjs` applies `supabase/migrations/*.sql` once each |
| App DB roles `web_app`, `identity_svc` | Supabase pooler, users `<role>.<project-ref>` | Passwords derived from `DB_ROLE_SECRET` (`apps/web/src/server/db/hosted.ts`) |
| Generation previews | Vercel functions | `ffmpeg-static` binary + vendored DejaVu font, traced in `apps/web/next.config.ts` |

## Project environment variables (besides the integration's)

| Variable | Value |
| --- | --- |
| `ENABLE_EXPERIMENTAL_COREPACK` | `1` (use `packageManager: pnpm@12`) |
| `DB_ROLE_SECRET` | 32 random bytes, hex |
| `SCAN_VAULT_SECRET` | 32 random bytes, hex |
| `SIMULATED_VERIFICATION`, `SIMULATED_PAYMENT`, `FICTIONAL_ONLY` | `true` for the Hackstage demo |
| `GENERATION_PROVIDER` | `mock` (or `fal` with `FAL_KEY`) |

## Supabase dashboard settings

- **Authentication → Sign In / Providers → Email → Confirm email: off** while no SMTP is configured (same as `supabase/config.jsonc`).
- **Authentication → URL Configuration → Site URL:** the Vercel production URL.

## Caveats

- The Supabase integration also gives the Vercel project admin credentials (`POSTGRES_URL`, `SUPABASE_SERVICE_ROLE_KEY`). The app itself connects only as `web_app` / `identity_svc`, but role separation (ADR-0004) is weaker here than in a dedicated deployment.
- Rotating `DB_ROLE_SECRET` needs a redeploy (the build resets the role passwords).
