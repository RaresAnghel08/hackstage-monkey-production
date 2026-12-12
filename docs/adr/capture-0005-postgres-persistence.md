# ADR capture-0005: Postgres persistence for capture with psycopg 3, plain SQL migrations and an ambient transaction

**Status:** Accepted · **Date:** 2026-12-12 · **Deciders:** capture (Rares)

## Context
Sessions, consents and identity package versions lived in memory, so a restart lost every session and the service had to wipe its storage at start and stop. Withdrawal (I-7), retention (architecture.md §9) and consent expiry (ADR capture-0004) cannot be guaranteed for data that outlives the process unless the records do too. ADR-0003 asks for an outbox written in the same transaction as the state change, and ADR-0004 puts capture data in the `identity_private` schema.

## Decision
- **Driver:** psycopg 3 with `psycopg_pool`, plain SQL, no ORM.
- **Schema:** everything capture owns lives in `identity_private`: `consents`, `capture_sessions`, `selected_frames` (C3 pointers and measured numbers, never pixels), `package_versions` (C2 cores), `listing_bindings`, `provider_handles` and capture's own `outbox`. Other modules read packages through the capture HTTP API (§7.3) and events through the relay, never these tables.
- **I-4 in the database:** a trigger refuses any `UPDATE` of `package_versions` and any version that is not exactly the next one for its asset; check constraints tie `asset_id`, `version` and `content_hash` to the stored core and keep bindings out of it. Erasure may still `DELETE` an asset.
- **Migrations:** numbered `.sql` files in `capture/migrations/`, applied in order under an advisory lock and recorded in `identity_private.schema_migrations`. The service applies them at start; `python -m capture.cli migrate` does it on its own.
- **Transactions:** `Database.transaction()` opens an ambient transaction for the current thread (a `ContextVar`); repositories join it, and nested blocks become savepoints. A state change and its outbox event commit together. Video analysis runs outside any transaction, so a long clip never holds a row lock. The commit step re-reads the session under `FOR UPDATE` and refuses if it is no longer `analyzing`, so a withdrawal during analysis wins.
- **Purge:** a background thread runs `CaptureService.purge()` every `CAPTURE_PURGE_INTERVAL_S` (default 300 s), because persisted data must expire even when nobody calls the API.
- **Mode switch:** `CAPTURE_DATABASE_URL` set → Postgres. Unset → the in-memory repositories, with the old wipe on start and stop.

## Options considered
- **SQLAlchemy (Core or ORM) + Alembic:** schema tooling and portability we do not need; more layers between the reader and the SQL that enforces the invariants.
- **asyncpg:** fast, but the service is synchronous (CPU-bound analysis in a threadpool) and the pipeline code would need an async rewrite.
- **Passing a connection or unit of work through every service method:** explicit, but touches every signature and every test; the ambient transaction keeps the service code and the in-memory path unchanged.
- **A shared `public.outbox` for all modules:** simpler to consume, but other modules would read a table in capture's schema or capture would write outside it (ADR-0004).

## Trade-off analysis
Plain SQL keeps the immutability and separation rules visible and testable at the database level, which matters more here than ORM convenience. The ambient transaction is the smallest change that gives transactional events without rewriting the pipeline.

## Consequences
- Easier: sessions survive restarts; withdrawal and expiry erase data the process no longer holds in memory; the DB itself refuses edits to published versions.
- Harder: a `ContextVar` transaction is implicit, so code that spawns threads inside a transaction must not expect them to join it. Storage writes are not transactional: a rolled-back package build can leave unreferenced files under the asset prefix, removed on erasure.
- Not yet: the insert-only `audit` schema (I-12); package builds still run in the request.

## Revisions
- **Pull feed (2026-12-12).** Consumers read `GET /events?after=<seq>` and keep their own cursor, rather than capture pushing to each of them. The feed ignores `delivered_at`, which tracks only the push relay, so any number of consumers can read one stream. `stream_id` changes when `seq` restarts. On Postgres, migration `0002_outbox_feed.sql` records each row's transaction id (`xid8`), and the feed hides rows newer than the oldest running transaction, so a late commit of an earlier `seq` is never skipped. The generation module is the first consumer (`identity.asset.erased` → delete local drafts).
- Revisit when: the job table lands, or a second service needs these events at volume (ADR-0003).

## Action items
1. [x] Repositories, outbox, migrations, purge loop and tests against a real Postgres (`tests/test_postgres.py`).
2. [x] Job table with `FOR UPDATE SKIP LOCKED` leases for analysis (`0003_jobs.sql`, `capture/jobs.py`, `JobWorker`); package builds stay in the request until they need it.
3. [x] Event consumer: pull feed `GET /events`, consumed by the generation module.
4. [ ] Separate database roles: migrator vs. runtime role with no DDL rights on `identity_private`.
