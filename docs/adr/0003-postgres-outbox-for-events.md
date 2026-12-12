# ADR-0003: Postgres outbox and job table instead of a message broker

**Status:** Accepted · **Date:** 2026-12-12 · **Deciders:** all module owners

## Context
Withdrawal must propagate reliably (I-7) and state changes must be auditable, but demo and alpha volumes are tiny.

## Decision
Write events to an `outbox` table in the same transaction as the state change; workers poll and deliver at least once. Consumers dedupe on `event_id`. Long jobs (capture analysis, generation) use a `jobs` table with `SELECT … FOR UPDATE SKIP LOCKED`.

## Options considered
- **Managed queue (SQS, Pub/Sub) or Kafka:** better at scale, adds infra and a dual-write problem without an outbox anyway.
- **In-process calls only:** loses events on crash; withdrawal could silently fail.

## Consequences
- Easier: one datastore, transactional guarantees, simple local dev.
- Harder: polling latency (seconds), manual retry/backoff code.
- Revisit when: sustained backlog, or a second service needs to consume events at volume.
