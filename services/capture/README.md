# capture

Turns a creator's face scan into a versioned `identity-package/v1`. Design: [docs/capture/design.md](../../docs/capture/design.md). Tests: [docs/capture/test-plan.md](../../docs/capture/test-plan.md). Rules: [architecture.md](../../architecture.md).

## Pipeline map

| Stage | File | What it does |
| --- | --- | --- |
| S1 ingest | `ingest.py` | Samples a clip at ~8 fps (OpenCV) or decodes photos (EXIF orientation applied, metadata dropped). Flips mirrored media back. |
| S2 analyze | `analyzer.py`, `pose.py` | MediaPipe Face Landmarker → yaw/pitch/roll in our convention, face box, eye-line roll, blendshapes, grayscale face crop. |
| S2 checks | `quality.py`, `thresholds.py` | Sharpness, exposure, lighting, size, framing, expression, each with a named reason. |
| S3–S4 | `coverage.py`, `selection.py` | Five angle bins; streaming selector keeps the best frame per angle and reports what to retake. |
| S5 | `verify.py` | Identity consistency. Default verifier passes fictional/synthetic only and blocks real creators until a provider is wired in. |
| S6 | `normalize.py` | Levels the eyes, square crop, ≤ 2048 px (≤ 2× upscale, ≥ 512 px), PNG without metadata, SHA-256. |
| S7 | `preview.py` | Animated WebP turntable from the references. |
| S8 | `package.py` | Content hash, immutable versions, core vs bindings, schema validation, `FICTIONAL_ONLY` guard. |
| S10 | `service.py` | Purges raw frames after 7 days (packaged) or 24 h (abandoned), and on `creator.withdrawn`. |
| — | `service.py`, `session.py`, `events.py` | Session state machine, retakes, outbox events. |
| — | `storage.py` | Buckets per data class (`raw-captures` C3, `identity-packages` C2), path-traversal safe. |
| — | `api.py`, `app.py` | Internal FastAPI routes (architecture.md §7.3) behind `X-Internal-Token`. |
| — | `cli.py`, `model.py` | Local runs and model download. |
| — | `devui.py`, `devui.html` | Localhost-only self-test page (`CAPTURE_DEV_UI=true`): consent, webcam capture, retakes, preview, generation, erase. See [self-test.md](../../docs/capture/self-test.md). |
| — | `consent.py` | Recorded, scoped, expiring consent for the Hackstage juror scan; withdrawal or expiry erases the asset (ADR capture-0004). |

Only the best frame per angle is ever written to C3. The uploaded clip is deleted as soon as it has been analyzed.

## Setup

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -e ".[dev]"
.venv\Scripts\python -m capture.cli fetch-model
```

`fetch-model` downloads `face_landmarker.task` (Apache-2.0, from Google's MediaPipe model storage) into `models/`, which git ignores.

## Run

Analyze a fictional clip or a set of generated character images, and build a local package:

```powershell
.venv\Scripts\python -m capture.cli analyze clip.mp4 --package-dir out
```

```powershell
.venv\Scripts\python -m capture.cli analyze front.png l34.png r34.png lprof.png rprof.png --source generated --package-dir out
```

Start the internal API (the web app proxies to it):

```powershell
$env:CAPTURE_INTERNAL_TOKEN = "<at least 16 random characters>"; .venv\Scripts\uvicorn capture.app:create_default_app --factory --port 8100
```

Environment: `CAPTURE_STORAGE_ROOT` (default `.capture-data`), `CAPTURE_MODEL_PATH`, `CAPTURE_INTERNAL_TOKEN`, `FICTIONAL_ONLY` (default `true`), `CAPTURE_TARGET_FPS` (default 8), `DEMO_CONSENT_MODE` (default `false`; only for the consenting juror scan, see [demo-juror-scan.md](../../docs/capture/demo-juror-scan.md)).

## Test

```powershell
.venv\Scripts\python -m pytest
```

The MediaPipe integration tests run once the model is downloaded. They use a face drawn in code (no real person) to pin the yaw sign, mirroring and eye leveling against the real model. Golden clips run when `CAPTURE_GOLDEN_DIR` points to a folder of fictional or consented clips with `.expected.json` files (never commit them).

## Not built yet

- Postgres repositories, outbox and job table (in-memory versions stand in; ADR-0003).
- S3 storage adapter (same interface as `LocalStorage`).
- A real identity verifier for real creators (liveness + face compare via a vetted provider).
- 3D reconstruction backends and the evaluation harness (ADR capture-0002).
- Browser-side capture UI with live guidance (owned by the web module, uses the same pose convention).
- True occlusion detection: MediaPipe Face Landmarker does not report hands or masks over the face; `landmark_visibility` only measures framing.
