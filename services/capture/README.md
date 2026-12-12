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
| S9 | `reconstruction.py`, `glb.py` | 3D plumbing without a backend: `ReconstructionBackend` interface, render review (same quality checks + identity consistency), GLB validation, a new package version with the GLB on pass, and the `eval-3d` harness for the spike (ADR capture-0002). |
| — | `jobs.py`, `maintenance.py` | Job table with leases (ADR-0003): an upload is stored in C3 and queued as an `analyze` job keyed by session, stage and input hash; `JobWorker` runs it outside the request, retries with backoff and resumes after a crashed worker's lease expires. |
| S10 | `service.py`, `maintenance.py` | Purges raw frames after 7 days (packaged) or 24 h (abandoned), and on `creator.withdrawn`; erases assets whose demo consent expired. A background thread runs the purge every `CAPTURE_PURGE_INTERVAL_S`. |
| — | `service.py`, `session.py`, `events.py` | Session state machine, retakes, outbox events. |
| — | `persistence.py`, `postgres.py`, `codec.py`, `migrations/` | Repository interfaces, the Postgres implementation in schema `identity_private`, JSON round trips for the session aggregate, SQL migrations (ADR capture-0005). |
| — | `storage.py`, `s3storage.py` | Buckets per data class (`raw-captures` C3, `identity-packages` C2), path-traversal safe. Local disk for dev; S3-compatible with server-side encryption and short presigned links (ADR capture-0006). |
| — | `api.py`, `app.py` | Internal FastAPI routes (architecture.md §7.3) behind `X-Internal-Token`. |
| — | `cli.py`, `model.py` | Local runs and model download. |
| — | `devui.py`, `devui.html` | Localhost-only self-test page (`CAPTURE_DEV_UI=true`): consent, webcam capture, retakes, preview, generation, erase. See [self-test.md](../../docs/capture/self-test.md). |
| — | `phone.py`, `phone.html` | Self-test only (`CAPTURE_DEV_PHONE=true`): a QR pairing link per session and an HTTPS listener on the LAN, so a phone records and uploads into that session (ADR capture-0007). |
| S9 | `scan3d.py` | Full-head 3D scan from a phone clip: sharp frames, head masks (MediaPipe multiclass), COLMAP + OpenMVS on the CPU, textured GLB; self-test only (ADR capture-0008, [scan3d.md](../../docs/capture/scan3d.md)). |
| — | `consent.py` | Recorded, scoped, expiring consent for the Hackstage juror scan; withdrawal or expiry erases the asset (ADR capture-0004). |

Only the best frame per angle is kept in C3. The upload lives in C3 only while its job runs: it is deleted when the job succeeds or fails for good, and the purge removes it with the session.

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

Environment: `CAPTURE_STORAGE_ROOT` (default `.capture-data`), `CAPTURE_MODEL_PATH`, `CAPTURE_INTERNAL_TOKEN`, `FICTIONAL_ONLY` (default `true`), `CAPTURE_TARGET_FPS` (default 8), `DEMO_CONSENT_MODE` (default `false`; only for the consenting juror scan, see [demo-juror-scan.md](../../docs/capture/demo-juror-scan.md)), `CAPTURE_DATABASE_URL` (unset: in-memory), `CAPTURE_PURGE_INTERVAL_S` (default 300; 0 turns the background purge off), `CAPTURE_STORAGE` (`local` or `s3`, default `local`), `CAPTURE_WORKER_POLL_S` (default 1; how often the job worker looks for queued analysis), `CAPTURE_DEV_PHONE` (default `false`; with `CAPTURE_DEV_UI`, phone scanning over the LAN), `CAPTURE_DEV_PHONE_HOST` (default: detected LAN address), `CAPTURE_DEV_PHONE_PORT` (default 8443).

### Object storage

`CAPTURE_STORAGE=s3` stores objects in two separate buckets, `CAPTURE_S3_BUCKET_RAW` (C3) and `CAPTURE_S3_BUCKET_PACKAGES` (C2), with `CAPTURE_S3_REGION`, optional `CAPTURE_S3_ENDPOINT_URL` (MinIO, R2) and optional `CAPTURE_S3_KMS_KEY_ID` (SSE-KMS; otherwise SSE-S3). Credentials come from the standard AWS chain, never from these settings. S3 needs `CAPTURE_DATABASE_URL` and is never wiped at start or stop. The S3 tests run offline against moto.

### Persistence

Without `CAPTURE_DATABASE_URL`, sessions and packages live in memory and the storage root is wiped at start and stop, because nothing could reach those files later. With it, everything lives in the `identity_private` schema (ADR-0004, ADR capture-0005), the service applies pending migrations at start, and the files are kept. Never point the two modes at the same storage root: starting in memory wipes it.

```powershell
$env:CAPTURE_DATABASE_URL = "postgresql://capture@localhost:5432/statueto"; .venv\Scripts\python -m capture.cli migrate
```

**Uploads are asynchronous with Postgres.** `POST /capture-sessions/{id}/frames` stores the clip or photos, moves the session to `analyzing`, queues the job in the same transaction and answers `202` with the report; poll `GET .../report` until `state` is no longer `analyzing`. The report's `analysis` field shows the job (`state`, `attempts`, `max_attempts`, `error` as an exception class name). The same file sent again while its job is pending returns the same job. A job that fails for good puts the session back where it was. With the in-memory queue the job runs before the response, so the `202` already carries the final report.

Each state change and the outbox event that announces it commit in one transaction.

### Events

Other modules read the outbox through the pull feed `GET /events?after=<seq>&limit=<n>` (internal token, `limit` ≤ 500). It returns events in `seq` order with `next_after` (the consumer's next cursor) and `stream_id`; when `stream_id` changes (a new in-memory process or a recreated database), `seq` restarted and the consumer reads again from 0. Consumers dedupe on `event_id` (architecture.md §7.2). On Postgres the feed hides events written by a transaction that is not older than every running one, so a cursor can never skip an earlier `seq` that commits late (migration `0002_outbox_feed.sql`).

The feed ignores `delivered_at`: that column and `attempts` belong to the push relay `PostgresOutbox.relay(deliver)`, kept for a future push consumer. The generation module is the first feed consumer: it erases its local drafts on `identity.asset.erased`.

## Test

```powershell
.venv\Scripts\python -m pytest
```

The Postgres tests (`tests/test_postgres.py`) run when `CAPTURE_TEST_DATABASE_URL` points to a server where the user may create databases; each test gets a fresh database:

```powershell
$env:CAPTURE_TEST_DATABASE_URL = "postgresql://postgres@localhost:5432/postgres"; .venv\Scripts\python -m pytest
```

The MediaPipe integration tests run once the model is downloaded (on Linux they also need `libegl1`). They use a face drawn in code (no real person) to pin the yaw sign, mirroring and eye leveling against the real model. Golden clips run when `CAPTURE_GOLDEN_DIR` points to a folder of fictional or consented clips with `.expected.json` files (never commit them).

## Not built yet

- A job stage for package builds (they are fast and still run in the request).
- The insert-only `audit` schema (I-12). Web and marketplace do not consume the event feed yet.
- A real identity verifier for real creators (liveness + face compare via a vetted provider).
- A 3D reconstruction backend: the interface, acceptance flow and `eval-3d` harness exist; the spike picks the backend (ADR capture-0002).
- Browser-side capture UI with live guidance (owned by the web module, uses the same pose convention).
- True occlusion detection: MediaPipe Face Landmarker does not report hands or masks over the face; `landmark_visibility` only measures framing.
