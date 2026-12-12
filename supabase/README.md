# Supabase

This directory holds the local configuration for your Supabase project, along with the migrations, functions, and seed data you add over time. Commit it to version control, but leave out local CLI state such as `.temp/` and any file with secrets, like `functions/.env`.

Run `supabase --help` to see what the CLI can do, or read the [local development guide](https://supabase.com/docs/guides/local-development).

[Supabase](https://supabase.com) is an open source Postgres development platform.

## Statueto local setup

1. Start Docker Desktop.
2. From the repo root: `npx supabase start` (first run downloads images; migrations in `migrations/` apply automatically).
3. From `apps/web`: `pnpm supabase:env` writes `.env.local` (gitignored) and sets dev passwords for the `web_app` and `identity_svc` roles.
4. `pnpm dev`. Confirmation emails appear at http://127.0.0.1:54324.
5. Tests: `pnpm test` (integration, needs the stack) and `pnpm e2e` (needs the stack and a running dev server).

Schema changes go in a new file in `migrations/`; mirror them in `apps/web/src/server/db/schema.ts`. Rationale: `docs/adr/0008-local-db-and-auth-for-accounts.md`.
