# Capture: test plan

**Module:** `capture` · **Owner:** Rares · Pairs with [design.md](design.md).

## 1. What matters most

1. A package never contains raw frames, verification data or templates (I-3).
2. Published versions never change, and identical inputs never create a new version (I-4).
3. The per-angle report is correct and specific, so creators can retake only what failed.
4. Quality checks behave predictably, including for faces and lighting conditions that are easy to reject unfairly.

## 2. Pyramid

| Level | Scope | Tooling | Runs |
| --- | --- | --- | --- |
| Unit | Metrics (sharpness, exposure, lighting), angle binning, selection, hashing, versioning, ID format | pytest on synthetic NumPy images | Every commit, < 5 s |
| Contract | Every built package validates against `contracts/identity-package.v1.schema.json`; forbidden keys absent | pytest + jsonschema | Every commit |
| Integration | Job stages against Postgres + local storage: idempotent retries, resume after crash, retention purge | pytest + docker Postgres | Every PR |
| Golden set | Fixed fictional clips with expected per-angle results | pytest marked `golden` | Every PR touching thresholds or analyzer |
| E2E | Phone browser capture → report → retake one angle → preview → package event | Playwright (web module) | Before demo / release |
| Evaluation | 2D vs 3D-derived references on fixed briefs; likeness scored by creator + second reviewer | Eval harness, manual scoring | Spike milestones |

## 3. Key test cases

| ID | Case | Expected |
| --- | --- | --- |
| Q1 | Sharp checkerboard vs same image blurred | Sharp passes, blurred fails with `too_blurry` |
| Q2 | Uniform dark / blown-out image | Fails with `too_dark` / `too_bright` |
| Q3 | Face lit from one side only | Fails `uneven_lighting` for front, ignored for profile |
| Q4 | Small face box | Fails `face_too_small` |
| C1 | Yaw at bin edges (10, 25, 50, 70, 100) and gaps (15, 60) | Correct bin or none; sign convention pinned |
| S1 | Several passing frames for one angle | Highest score chosen |
| S2 | No passing frame for an angle | Angle missing, reason = most frequent failure |
| P1 | Build twice with same references | Same version and hash |
| P2 | Change one reference | Version + 1, previous version unchanged |
| P3 | Package dict contains no `raw`, `frames`, `template`, `liveness`, `verification` keys at any depth | Pass |
| P4 | `real_creator` with `FICTIONAL_ONLY` | Rejected |
| P5 | Fewer than three references | Rejected by schema |
| J1 | Stage retried after crash | No duplicate frames, versions or events (`test_jobs.py`: crash before commit, lease expiry, reaping, idempotent enqueue, retry then permanent failure) |
| R1 | Purge job after review window | Raw frames gone, package intact |
| A1 | MediaPipe result with known transform matrix | Yaw/pitch/roll recovered; positive yaw = nose to image right |
| A2 | Landmarks partly outside the frame | Framing score drops below threshold |
| V1 | Clip covering only one side, then a retake of the other side | `needs_retake` with the right angles, then `ready_for_review`; earlier angles kept |
| V2 | Analyzer crashes mid-clip | Session back to its previous state, nothing written to C3 |
| V3 | Upload after analysis | Uploaded clip deleted when its job ends; at most one stored frame per angle |
| J2 | Upload through the API with the Postgres queue | `202` with `analyzing`; the worker finishes; the report shows the job and the upload is gone |
| W1 | `creator.withdrawn` | Raw frames and provider/listing bindings removed |
| API1 | Missing or wrong `X-Internal-Token` | 401 |

## 4. Calibration and fairness

Before real creators: label at least 200 frames by hand (pass/fail per check) across skin tones, glasses, beards, head coverings and phone models. Report false-reject rate per group for every check, and adjust thresholds so no group is rejected noticeably more often for the same visual quality. Record the threshold version that results.

## 5. Coverage targets

Unit + contract: ≥ 90 % line coverage on `capture/` pure logic. Not covered by unit tests: MediaPipe and reconstruction adapters (golden set and integration tests cover them).
