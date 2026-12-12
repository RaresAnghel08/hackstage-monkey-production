# ADR-0004: Identity-private data is stored and accessed separately from marketplace data

**Status:** Accepted · **Date:** 2026-12-12 · **Deciders:** capture, licensing, interface

## Context
soul.md requires minimal retention and separate access to identity and marketplace data. Face templates used for unique identification are special-category biometric data under GDPR Art. 9.

## Decision
C3 data (raw captures, rejected frames, liveness and verification results, templates) lives in the `identity_private` Postgres schema and the `raw-captures` bucket, readable only by the capture service's credentials. C2 (approved references, identity packages) lives in `identity-packages` and is reached by other modules only through short-lived signed URLs tied to an allowed draft. Retention defaults are in architecture.md section 9.

## Options considered
- **One schema, row-level permissions:** less setup, easy to leak through a careless query or admin tool.
- **Separate database/cloud account:** strongest isolation, too heavy for v1.

## Consequences
- Easier: a clear blast radius; deletion on withdrawal is scoped.
- Harder: joins across the boundary are impossible by design; the web app must ask the capture service.
- Revisit when: production launch with real faces (consider a separate account and KMS keys).
