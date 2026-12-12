# ADR-0002: The identity package is versioned, immutable and schema-validated

**Status:** Accepted · **Date:** 2026-12-12 · **Deciders:** capture, licensing

## Context
soul.md: changes to reference material create a new asset version, and existing approvals keep the version they covered. Provider-native identities (for example a Higgsfield Soul ID) are account-scoped and can disappear.

## Decision
`identity-package/v1` (`contracts/identity-package.v1.schema.json`) is the only hand-off from capture. Each published `(asset_id, version)` is immutable and carries a `content_hash`. Approved references are the portable source of truth; `provider_handles` are a cache that can be rebuilt from references.

## Options considered
- **Mutable profile record:** simpler, but breaks I-5 (approvals pinned to exact inputs).
- **Provider handle as the identity:** fast to integrate, locks us to one provider and loses portability.

## Consequences
- Easier: audits, approvals and exports reference one exact version; providers are swappable.
- Harder: storage grows with versions; consumers must handle "new version pending opt-in".
- Revisit when: a v2 field change is needed (requires a migration note).
