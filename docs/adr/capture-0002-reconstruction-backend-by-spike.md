# ADR capture-0002: 3D reconstruction backend is pluggable and chosen by a measured spike

**Status:** Proposed · **Date:** 2026-12-12 · **Deciders:** capture (Rares)

## Context
soul.md: prototype reconstruction and texture, preview in a browser turntable, export GLB, render reference angles, fall back to photos when quality fails, and ship 3D only where it beats or matches 2D references on likeness, time and cost. Hard test: "The scan looks good in a turntable and falls apart in an ad."

## Decision
Define a `ReconstructionBackend` interface and keep 2D references as the always-available baseline. Run a time-boxed spike on a fixed evaluation set (fictional or explicitly consented team captures) and choose by measured results. Candidates:

| Option | Strength | Risk to check |
| --- | --- | --- |
| A. Classical photogrammetry (e.g. COLMAP + an MVS/texturing step) | Open tooling, real texture, direct mesh/GLB | Head moves instead of camera; low-texture skin and hair; needs masking |
| B. Gaussian splatting / neural radiance methods | Very good novel-view renders for turntable and reference rendering | GLB needs mesh extraction, which loses quality; GPU required |
| C. Parametric head-model fitting | Robust topology, easy to rig later | Weaker texture and hair likeness; many model weights are licensed for non-commercial research only, so check before use |
| D. Commercial reconstruction API | Fastest to try | Sends biometric data to a third party: needs DPA, retention and deletion terms (architecture.md §9) |

Selection metrics: GLB success rate (target ≥ 8/10), identity similarity of mesh renders vs original references, render quality checks passing, wall time, cost per scan, licence terms.

## Progress
- 2026-12-12: the interface (`ReconstructionBackend` in `services/capture/src/capture/reconstruction.py`), the acceptance flow (render review, GLB validation, new package version on pass) and the evaluation harness (`python -m capture.cli eval-3d`, JSON + CSV report with the selection metrics above) exist. No candidate backend is implemented yet; tests use a deterministic fake. Status stays Proposed until the spike's results are in.

## Consequences
- Easier: onboarding never depends on 3D working.
- Harder: an extra evaluation harness to build before any backend ships.
- Revisit when: the spike results are in; this ADR then moves to Accepted with the chosen backend.
