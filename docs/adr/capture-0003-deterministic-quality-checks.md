# ADR capture-0003: Deterministic, explainable quality checks with versioned thresholds

**Status:** Accepted · **Date:** 2026-12-12 · **Deciders:** capture (Rares)

## Context
Creators must understand why an angle failed and how to fix it. Thresholds will change during calibration, and approvals pin asset versions (I-5), so we must know which rules accepted a package.

## Decision
Use simple metrics (variance of Laplacian, luminance statistics, half-face lighting ratio, face size, landmark visibility, expression blendshapes), each mapped to a named reason. Thresholds live in a versioned config whose version is written into package provenance.

## Options considered
- **Learned quality model:** may reject fewer good frames, but opaque reasons and needs labeled data we don't have yet.
- **No automatic checks, human review only:** slow and does not scale past the alpha.

## Revisions
- `capture-thresholds/v2` (2026-12-12): minimum face height 400 → 260 px and profile bins from 60°, after the first webcam self-test (design.md §3.2).

## Consequences
- Easier: unit-testable with synthetic images; reasons map directly to UI copy.
- Harder: hand-tuned thresholds; some edge cases (glasses, beards, darker skin under poor light) need deliberate calibration to avoid biased rejects.
- Revisit when: a few hundred labeled sessions exist.
