# ADR-0005: One pure policy package answers every permission question

**Status:** Accepted · **Date:** 2026-12-12 · **Deciders:** marketplace and licensing, interface, capture and generation

## Context
Permission checks (publish, request, draft, export) are needed in UI, API routes, jobs and generation adapters. Duplicated checks drift, and one missed check breaks I-1 or I-6.

## Decision
`packages/policy` exposes pure functions (`canPublish`, `canRequest`, `canDraft`, `canExport`) returning `{ allowed, reasons }`. No I/O inside. Every caller loads the data and calls policy. Policy tests cover every invariant.

## Options considered
- **Checks inline where needed:** fastest to write, guaranteed to drift.
- **External policy engine (OPA/Cedar):** powerful, extra language and runtime for a small rule set.

## Consequences
- Easier: one place to read and test the rules; plain-language denial reasons.
- Harder: callers must assemble the full context object.
- Revisit when: rules become tenant-configurable.
