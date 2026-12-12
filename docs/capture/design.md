# Capture: from a face scan to an identity package

**Module:** `capture` (architecture.md §4) · **Owner:** Rares · **Status:** Draft v0.4 (S1–S8 and S10 implemented in `services/capture`, persisted in Postgres per ADR capture-0005, analysis as leased jobs) · **Date:** 2026-12-12

This document designs how a creator's face becomes a **digital asset**: the versioned `identity-package/v1` that the marketplace, licensing and generation modules consume. It follows architecture.md; where they disagree, architecture.md wins and this doc gets fixed.

---

## 1. Requirements

### Functional
- F1. Guided head-turn video capture on a phone browser, with live feedback (angle meter, "too dark", "hold still"). Multi-angle photo upload as the fallback (soul.md, "Two onboarding flows", step 2).
- F2. Check every candidate frame for lighting, blur, occlusion, expression and size, and track coverage of the five standard angles: front, three-quarter left/right, profile left/right.
- F3. Report pass/fail **per angle with plain reasons**. The creator redoes only the failed angles; accepted angles are kept (soul.md: "Fix failed angles without restarting").
- F4. Select the best frame per angle, normalize it into a reference image, and show a **private preview** (turntable).
- F5. Build an immutable identity package version from accepted references; rebuilding with the same inputs returns the same version (idempotent).
- F6. Optional 3D path: reconstruct a textured mesh, export GLB, render reference angles from the mesh, and attach it **only if it passes quality review**. Otherwise the 2D references stay the asset (soul.md, "Scan to 3D").
- F7. Delete raw frames and biometric templates on schedule and on withdrawal (architecture.md §9, I-7).

### Non-functional
| Need | Target (initial, calibrate in alpha) |
| --- | --- |
| Capture to per-angle report | p50 ≤ 20 s, p95 ≤ 60 s for a 20 s clip |
| Unassisted completion | ≥ 7 of 10 creators (soul.md hard test) |
| 3D success | GLB + preview for ≥ 8 of 10 eligible scans (roadmap weeks 2–4) |
| Volume | Tens of sessions per day in alpha; one worker is enough |
| Cost | 2D path: CPU only. 3D path: GPU minutes per scan, measured per job |
| Privacy | Raw frames never leave C3 storage; nothing biometric in logs or the package |

### Constraints
- Hackstage: `FICTIONAL_ONLY=true`. The demo packages **fictional** characters (`identity_kind = fictional`, `source = generated`). Real-person capture runs only after provider and rights gates (roadmap weeks 1–2), and any capture of a team member at Hackstage needs an organizer check first.
- Stack per ADR-0001: Python 3.12 service, FastAPI, NumPy/OpenCV/MediaPipe.

---

## 2. High-level design

```
 PHONE BROWSER (web module)                       CAPTURE SERVICE (Python)                      STORES
 ─────────────────────────                        ────────────────────────                      ──────
 getUserMedia ─► MediaPipe Face Landmarker        S1 ingest  ─ decode video → frames  ───────►  raw-captures (C3)
 (live yaw meter, light/face hints)               S2 analyze ─ pose, sharpness, exposure,
        │ upload clip or photos                              lighting, occlusion, expression
        ▼  (signed URL, C3 bucket)                S3 coverage ─ bin frames into 5 angles
 POST /capture-sessions ─────────────────────►    S4 select  ─ best frame per angle
                                                     │  fail? ─► report: redo these angles ──►  web shows retake
 GET  /capture-sessions/{id}/report  ◄───────        ▼
                                                  S5 consistency ─ same person across angles
                                                                   (+ liveness match in prod)
                                                  S6 normalize ─ align, crop, strip EXIF  ────►  identity-packages (C2)
                                                  S7 preview   ─ 2D turntable
 creator reviews private preview ───────────►     S8 package   ─ hash, version, validate  ────►  identity_package_versions
                                                     │                                           + outbox event
                                                     └─(async) S9 3D: reconstruct → GLB →
                                                        render refs → review → new version
                                                  S10 retention ─ delete raw frames/templates
```

Uploads go to `POST /capture-sessions/{id}/frames` as one video or up to twelve photos. The upload is kept in C3 only until its analysis job ends, and only the best frame per angle is written to C3, so the selector streams frames and never holds more than five full frames in memory.

Every stage is a job in the `jobs` table (ADR-0003) keyed by `(capture_session_id, stage, input_hash)`, so retries are idempotent and a crashed worker resumes. **v0.3:** sessions, consents, package versions, bindings and the outbox are in Postgres (`identity_private`, ADR capture-0005); **v0.4:** the `jobs` table is built: the request stores the upload and queues an `analyze` job (202), and a worker claims it with a lease (`FOR UPDATE SKIP LOCKED`). Transient failures retry with backoff (3 attempts); a bad file, a gone consent or a session that moved on fail at once, and a final failure puts the session back where it was. Frame names depend only on the attempt, so a rerun after a crash overwrites what the dead run wrote, and the commit marks the job done in the same transaction, so events are emitted once. Package builds still run in the request. Analysis runs outside any transaction, and its results commit only if the session is still `analyzing`, so a withdrawal during analysis wins.

### Session state machine

```
created ─► uploading ─► analyzing ─┬─► needs_retake ─► uploading (only failed angles)
                                    └─► ready_for_review ─► packaged
any state ─► abandoned (TTL 24 h) ─► purged          packaged ─► purged (raw frames, after review window)
```

---

## 3. Deep dive

### 3.1 Head pose and angle bins

Pose comes from MediaPipe Face Landmarker's facial transformation matrix (Apache-2.0, runs in browser and Python). Convention: **yaw > 0 means the subject has turned their head toward their own left.** Bins are named by that direction, so `profile_left` means turned fully to their own left. The analyzer adapter converts MediaPipe's matrix into this convention, and a unit test pins it.

| Angle | Yaw (°) | Pitch (°) | Roll (°) |
| --- | --- | --- | --- |
| front | −10 … +10 | ±15 | ±20 |
| three_quarter_left / right | +25 … +50 / −50 … −25 | ±15 | ±20 |
| profile_left / right | +60 … +100 / −100 … −60 | ±15 | ±20 |

Frames between bins are discarded, not forced into the nearest bin.

Frames must be unmirrored. Browsers mirror the selfie preview with CSS, but recorded `getUserMedia` frames are not mirrored. Clients that send mirrored media set `mirrored=true` and ingest flips it back before analysis.

### 3.2 Frame quality checks

All checks run on the face crop, are deterministic, and return a named reason the UI can translate. Thresholds live in a versioned config (`capture-thresholds/v1`) recorded in provenance, so a package can always be traced to the rules that accepted it.

| Check | Metric | Initial threshold | User-facing reason |
| --- | --- | --- | --- |
| Sharpness | Variance of Laplacian on grayscale face crop | ≥ 100 | "Too blurry, turn more slowly" |
| Exposure | Mean luminance; share of clipped pixels | 70–190; ≤ 5 % at either end | "Too dark" / "Too bright" |
| Even lighting | Luminance ratio of darker / brighter face half (front and ¾ only) | ≥ 0.6 | "Light is uneven, face a window or lamp" |
| Face size | Face box height in pixels | ≥ 260 | "Move closer" |
| Framing / occlusion | Share of face landmarks inside the frame | ≥ 0.8 | "Keep your whole face in view" |
| Neutral expression | Blendshapes `jawOpen`, `mouthSmileLeft/Right` | each ≤ 0.3 | "Keep a neutral expression" |

These numbers are starting points. The alpha calibrates them against human labels (test plan §4).

**v2 (2026-12-12, first webcam self-test):** face size 400 → 260 px, because a laptop webcam failed both ¾ views on size alone while normalization needs only about 150 px. Profile bins start at 60° instead of 70°, and MediaPipe detection/tracking confidence drops from 0.5 to 0.3, so a face turning toward profile stays tracked. Every report now includes the sweep (frames with a face, maximum yaw each way) and the measured values of the closest failing frame per angle, so a failed angle says whether to turn further, move closer or slow down.

**Known gap:** MediaPipe Face Landmarker always predicts a full mesh and does not report true occlusion (a hand, mask or hair over the face). The framing check only catches faces cut off by the frame edge. A dedicated occlusion check, or human review of the private preview, covers this until then.

### 3.3 Selection

Per angle, keep frames that pass every check and pick the one with the highest score: normalized sharpness, closeness to the bin's target yaw, and lighting balance. If no frame passes, report the **most frequent failure reason** for that angle, so the retake instruction is specific.

### 3.4 Identity consistency (anti-impersonation)

All selected references must be the same person: pairwise face-embedding similarity above a threshold. In production, each reference must also match the liveness-verified selfie from the verification provider. Templates are computed in memory or stored in C3 only for the check, then deleted (ADR-0004). Fictional packages skip the liveness match.

### 3.5 Normalization

Level the line between the outer eye corners (landmarks 33 and 263, measured in image space so no 3D sign convention is involved), crop square with a fixed margin, resize to 2048 px (never upscale past 2×; reject below 512 px per schema), convert to sRGB PNG, strip all metadata. SHA-256 per reference.

### 3.6 Package build and versioning

A version has an immutable **core** and two **bindings** (architecture.md §7.1). `permitted_uses_ref` (per asset) and `provider_handles` (per version) are stored separately and merged when the package is served, so a new listing or a new Higgsfield handle never creates a version or edits the core. Withdrawal drops both bindings.

`content_hash = sha256(canonical JSON of the core without version and created_at)`. The threshold version that accepted the frames is recorded in `provenance.pipeline_version`, for example `capture@0.1.0 (capture-thresholds/v1)`. If the hash equals the latest version's hash, return that version. Otherwise write version N+1, validate against `contracts/identity-package.v1.schema.json`, insert, and emit `identity.package.version_created` in the same transaction. A published version is never updated (I-4). Adding a GLB later creates a new version.

### 3.7 3D path (prototype, weeks 2–4)

Behind a `ReconstructionBackend` interface (`reconstruct(references) -> ReconstructedHead`, `export_glb(head)`, `render(head, angles)`, plus `id` and `version`). The backend is chosen by a measured spike (ADR capture-0002), not up front. Acceptance: renders of the five standard angles from the mesh must pass the same quality checks and keep identity similarity to the original references above threshold. Failure keeps the 2D package; it is never an error for the creator.

**Implemented (no backend yet), `capture/reconstruction.py`:**
- Input is the latest package's approved references, read from the `identity-packages` bucket and checked against their SHA-256. Raw frames (C3) are never an input.
- `review_reconstruction` runs the backend, validates the GLB container (`capture/glb.py`), runs the face analyzer and `assess()` on each render (it must land in its own angle bin and pass every check), then the `IdentityVerifier` on the renders and on two mixed render/original sets. `quality_score` is the mean render score; the default bar is 0.5. A backend exception becomes a recorded reason, not an error.
- `attach_reconstruction` stores the GLB under `<asset>/glb/<sha256>.glb` and, in one transaction with `identity.package.version_created`, builds version N+1 with the same references and preview, `glb_uri`, `reconstruction` provenance and export format `glb`. If the package changed meanwhile, it skips and deletes the GLB. Real-creator assets are skipped: `FICTIONAL_ONLY` forbids them, and no consent scope covers 3D yet.
- `python -m capture.cli eval-3d ASSETS_DIR --backend pkg.module:factory --out DIR` runs the same review over folders of fictional references and writes `report.json` (summary: GLB success rate, acceptance rate, mean score, wall time, cost, render failures by angle and reason) and `report.csv` (one row per asset, pass/reasons/score per angle). Reports carry no images; keep inputs fictional and never commit them.

### 3.8 Error handling

| Failure | Behavior |
| --- | --- |
| Upload interrupted | Resumable upload; session stays `uploading` until TTL |
| No face in clip | `needs_retake` for all angles with reason "We couldn't see your face" |
| Some angles fail | `needs_retake` listing only those angles; accepted angles kept |
| Consistency fails | Block package; flag for human review; never auto-retry with other frames silently |
| Worker crash | Job lease (5 min) expires, another worker resumes the same idempotent stage; after the last attempt the job is reaped, the session restored and the upload deleted |
| 3D fails | Log metrics, keep 2D package, no user-facing error |

---

## 4. Scale and reliability

Alpha load is tiny (tens of sessions per day, ~600 frames per 20 s clip at 30 fps; we sample 5–10 fps). One CPU worker handles the 2D path; 3D runs on an on-demand GPU worker. Monitor: stage durations, retake rate per angle and reason (this is the main UX signal), consistency failures, 3D success rate, purge job lag. Alert if the purge job falls behind the retention window.

---

## 5. Trade-offs

| Decision | Chosen | Given up |
| --- | --- | --- |
| Client guidance + server-authoritative checks | Fast feedback on the phone; server stays the source of truth | Duplicate pose logic in JS and Python |
| Deterministic metrics, not an ML quality model | Explainable reasons, easy to test and tune | Some false rejects a learned model might avoid |
| 2D references as baseline, 3D optional | Always shippable; 3D cannot block onboarding | Two paths to maintain while 3D is evaluated |
| Postgres jobs, no broker | Simple, transactional | Polling latency of seconds |

## 6. Revisit as the system grows
- Replace heuristics with a learned quality score once we have a few hundred labeled sessions.
- Move pose estimation fully on-device and upload only selected frames (less C3 data).
- Rig and expression controls for the GLB when demand appears (soul.md).
