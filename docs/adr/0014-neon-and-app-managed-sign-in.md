# ADR-0014: Neon Postgres on Vercel, with app-managed sign-in instead of Supabase Auth

**Status:** Accepted · **Date:** 2026-12-12 · **Deciders:** capture and generation (Rares); accounts owner to review · **Supersedes:** the auth part of ADR-0008

## Context
The Hackstage demo must run on Vercel without Docker. ADR-0008 used a local Supabase stack (Postgres + Supabase Auth). The team chose **Neon** from Vercel Storage, which is plain Postgres: no `auth` schema and no sign-in service. Email confirmation could not work anyway (no SMTP), and the demo needs accounts that work right after sign-up.

## Decision
1. **Database:** Neon from the Vercel Marketplace. Each build applies `supabase/migrations/*.sql` once (`apps/web/scripts/vercel-db-setup.mjs`). A compatibility migration (`20261212110000_postgres_compat.sql`) creates `auth.users` and the `anon` / `authenticated` roles that the existing migrations expect; on Supabase it is a no-op.
2. **Sign-in in the app** (`apps/web/src/server/auth`): email + password, scrypt (N=2^14, r=8, p=1), a random 32-byte session token in an httpOnly, SameSite=Lax cookie, and only the token's SHA-256 in `app_auth.session`. Unknown emails run a dummy hash so timing does not reveal accounts; errors stay generic.
3. **No email confirmation:** `email_confirmed_at` is set at sign-up.
4. **Roles:** a new role `auth_svc` is the only app login that can read password hashes and sessions. `web_app` and `identity_svc` keep their grants. On Vercel all three passwords are derived from `DB_ROLE_SECRET`; the integration's owner URL is used only by the build-time migration step.

## Options considered
- **Supabase from the Marketplace:** keeps Supabase Auth, but needs a dashboard step per project and its auth settings live outside the repo.
- **Neon Auth / a hosted auth vendor:** less code here, but another account, SDK and migration of the account trigger.
- **App-managed sign-in on Neon (chosen):** small surface (sign-up, sign-in, sign-out, current user), no extra service, existing migrations unchanged.

## Consequences
- Easier: one database, one deploy target, no Docker, accounts usable immediately.
- Harder: we own password storage and sessions. Missing until needed: rate limiting of sign-in attempts, password reset, session listing and revocation UI, email verification.
- The local Supabase setup (`supabase start`) is no longer required; any Postgres with the migrations works.
- Revisit when: real users sign up (add rate limiting, reset and verification) or a managed auth service is chosen.
