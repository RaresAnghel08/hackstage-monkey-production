# ADR-0008: Supabase Auth and Postgres for accounts and onboarding

**Status:** Accepted · **Date:** 2026-12-12 · **Deciders:** interface, marketplace and licensing (module owner to be confirmed)

## Context
soul.md defines two onboarding flows, creator and brand. We need real accounts, sign-in and resumable onboarding, and we deploy later, so the auth choice has to survive production. architecture.md section 5 fixes PostgreSQL with separate schemas, and I-2 and I-12 depend on schema-level grants.

An earlier version of this ADR chose PGlite and Better Auth for a fully local stack. That was replaced the same day: it would have to be redone for deployment, and a hosted auth provider covers email delivery, abuse protection and later MFA that we would otherwise own.

PR #3 (`Accounts-Structure`) built screens against fixtures and localStorage. It is not merged and this ADR does not depend on it.

## Decision
1. **Auth and database:** Supabase. Local development runs the Supabase CLI stack in Docker (`supabase start`); deployment uses a hosted project in an EU region. Same code, different environment variables.
2. **Single schema source:** SQL migrations in `supabase/migrations/`. Drizzle is only a typed query builder, with `apps/web/src/server/db/schema.ts` mirroring the migration by hand.
3. **Schemas:** `accounts`, `identity_private` and `audit`, none exposed through the Supabase Data API.
4. **Roles:** the app connects as two real logins. `web_app` (`DATABASE_URL`) has no access to `identity_private`, cannot read the audit trail, cannot write verification status, and can only append consent. `identity_svc` (`IDENTITY_DATABASE_URL`) is the only role that reads `identity_private` and writes verification status (I-2). `audit.log` rejects UPDATE and DELETE for every role by trigger (I-12). Passwords are set per environment, never in a migration.
5. **Account type:** one type per user (`creator` or `brand`). The browser sends it as sign-up metadata, and a database trigger on `auth.users` validates it and copies it to `accounts.account`, which the app can only read. Later edits to user metadata have no effect.
6. **Sessions:** `@supabase/ssr` cookies. `proxy.ts` refreshes the session and does an optimistic gate; every page re-checks with the server-verified `getUser()` through `requireAccount()`.
7. **Email:** Supabase sends confirmation mail, which must be confirmed before sign-in. Locally it lands in Mailpit (`127.0.0.1:54324`). A custom SMTP provider is configured at deploy time.
8. **Statuses:** email, verification, listing and payout are separate columns, never one combined flag.

## Options considered
- **PGlite + Better Auth (first choice):** no Docker, but a rewrite at deploy time and we own email and abuse protection.
- **Clerk:** fastest UI, but a US-based processor and a separate database to keep in sync.
- **Auth0 or WorkOS:** strongest for SSO and organizations, slowest to start.

## Consequences
- Easier: one path from laptop to production, real email and rate limits, real role-based separation of identity data.
- Harder: developers need Docker for local work and a one-time `pnpm supabase:env`. Auth user ids live in Supabase's `auth` schema, so our tables reference `auth.users` by id.
- Open: processor review of Supabase with legal before any real face is processed (architecture.md section 14). Region must be EU.
- Revisit when: SSO for brand teams is needed, or the capture service needs its own database credentials.
