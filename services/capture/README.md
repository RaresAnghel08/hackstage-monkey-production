# capture

Turns a creator's face scan into a versioned `identity-package/v1`. Design: [docs/capture/design.md](../../docs/capture/design.md). Tests: [docs/capture/test-plan.md](../../docs/capture/test-plan.md). Rules: [architecture.md](../../architecture.md).

## What exists now

Pure, tested logic for pipeline stages S2–S4 and S8:

| File | Stage |
| --- | --- |
| `thresholds.py` | Versioned quality thresholds (`capture-thresholds/v1`) |
| `quality.py` | Sharpness, exposure, lighting, size, occlusion and expression checks with named reasons |
| `coverage.py` | Head pose → one of five standard angles |
| `selection.py` | Best frame per angle and a per-angle retake report |
| `package.py` | Content hashing, immutable versioning, schema validation, `FICTIONAL_ONLY` guard |
| `ids.py` | Prefixed ULIDs |

Not built yet: MediaPipe analyzer adapter (produces `FaceObservation`), video ingest, normalization, FastAPI routes, Postgres jobs, 3D backends.

## Run the tests

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -e ".[dev]"
.venv\Scripts\python -m pytest
```
