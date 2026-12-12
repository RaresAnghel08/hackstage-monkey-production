"""Capture service: orchestrates stages S1–S10 for one session (design.md §2).

Analysis runs as an `analyze` job (capture.jobs, ADR-0003) keyed by (session, stage,
input hash). With the in-memory queue the job runs as soon as it is queued; with Postgres the
background `JobWorker` runs it, and the HTTP request only stores the upload and queues it.

Every state change and the outbox event announcing it share one transaction
(`Database.transaction()`). Analysis itself runs outside any transaction, so a long clip
never holds a row lock; the state machine (`analyzing`) keeps a second upload out meanwhile.
"""

import hashlib
import io
import logging
import time
import uuid
from collections.abc import Callable, Iterable
from contextlib import ExitStack
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, BinaryIO, cast

import numpy as np
from PIL import Image

from capture.analyzer import FaceAnalyzer, Mode
from capture.consent import ConsentError, ConsentRecord
from capture.domain import ANGLE_ORDER, Angle, FaceObservation, Frame
from capture.events import Outbox
from capture.ids import is_id, new_id
from capture.ingest import DEFAULT_TARGET_FPS, IngestError, load_photo, sample_video
from capture.jobs import (
    ANALYZE,
    LEASE_EXPIRED,
    TERMINAL,
    InMemoryJobQueue,
    Job,
    JobQueue,
    JobState,
)
from capture.normalize import normalize_reference
from capture.package import (
    FictionalOnlyViolation,
    IdentityKind,
    InMemoryPackageStore,
    Reference,
    Source,
    build_package,
)
from capture.persistence import (
    Database,
    EventOutbox,
    InMemoryDatabase,
    PackageStore,
    SessionRepository,
)
from capture.preview import make_turntable
from capture.quality import FrameAssessment
from capture.selection import CoverageReport, ReferenceSelector
from capture.session import (
    ACTIVE,
    TRANSITIONS,
    CaptureSession,
    InMemorySessionRepository,
    InvalidTransition,
    SelectedFrame,
    SessionState,
)
from capture.storage import PACKAGES, RAW, Storage
from capture.thresholds import DEFAULT_THRESHOLDS, Thresholds
from capture.verify import IdentityVerifier

RAW_RETENTION = timedelta(days=7)  # architecture.md §9 default review window
ABANDON_TTL = timedelta(hours=24)
MAX_UPLOAD_BYTES = 300 * 1024 * 1024
VIDEO_SUFFIXES = frozenset({".mp4", ".mov", ".webm", ".mkv", ".avi", ".m4v"})
log = logging.getLogger(__name__)
JOB_LEASE = timedelta(minutes=5)  # p95 analysis is about 60 s (design.md §1)
JOB_BACKOFF = timedelta(seconds=5)  # doubles per attempt


class PackageBlocked(Exception):
    """The package cannot be built (incomplete coverage or failed consistency check)."""


class AnalysisFailed(Exception):
    """The analysis job failed for good; the session is back where it was."""


# Retrying these cannot help: a bad file, a gone consent, a session that moved on.
PERMANENT_ERRORS = (IngestError, ConsentError, InvalidTransition, KeyError,
                    FictionalOnlyViolation)


class CaptureService:
    def __init__(
        self,
        *,
        analyzer_factory: Callable[[Mode], FaceAnalyzer],
        storage: Storage,
        verifier: IdentityVerifier,
        db: Database | None = None,
        packages: PackageStore | None = None,
        sessions: SessionRepository | None = None,
        outbox: EventOutbox | None = None,
        jobs: JobQueue | None = None,
        thresholds: Thresholds = DEFAULT_THRESHOLDS,
        fictional_only: bool = True,
        demo_consent_mode: bool = False,
        target_fps: float = DEFAULT_TARGET_FPS,
        clock: Callable[[], datetime] = lambda: datetime.now(UTC),
    ) -> None:
        self._analyzer_factory = analyzer_factory
        self.storage = storage
        self._verifier = verifier
        self.db: Database = db or InMemoryDatabase()
        self.packages: PackageStore = packages or InMemoryPackageStore()
        self.sessions: SessionRepository = sessions or InMemorySessionRepository()
        self.outbox: EventOutbox = outbox or Outbox()
        self.jobs: JobQueue = jobs or InMemoryJobQueue()
        self._t = thresholds
        self._fictional_only = fictional_only
        self._demo_consent = demo_consent_mode
        self._fps = target_fps
        self._clock = clock

    def now(self) -> datetime:
        return self._clock()

    @property
    def demo_consent_mode(self) -> bool:
        return self._demo_consent

    @property
    def fictional_only(self) -> bool:
        return self._fictional_only

    # ---- S0: session -----------------------------------------------------------------

    def create_session(
        self,
        identity_kind: IdentityKind,
        source: Source,
        asset_id: str | None = None,
        consent: ConsentRecord | None = None,
    ) -> CaptureSession:
        if identity_kind == "real_creator":
            if self._demo_consent:
                if consent is None:
                    raise ConsentError("a recorded consent is required to scan a real person")
                consent.check(self._clock())
            elif self._fictional_only:
                raise FictionalOnlyViolation(
                    "FICTIONAL_ONLY is on: real-creator capture is blocked"
                )
        elif consent is not None:
            raise ConsentError("consent records apply only to real-creator sessions")
        if asset_id is not None and not is_id(asset_id, "ast"):
            raise ValueError("asset_id must be an ast_ ULID")
        now = self._clock()
        session = CaptureSession(
            id=new_id("cap"), asset_id=asset_id or new_id("ast"), identity_kind=identity_kind,
            source=source, created_at=now, updated_at=now, consent=consent,
        )
        with self.db.transaction():
            self.sessions.add(session)
            if consent is not None:
                self.outbox.emit(
                    "consent.recorded",
                    {"asset_id": session.asset_id, "consent_id": consent.consent_id}, now,
                )
        return session

    # ---- S1–S4: ingest, analyze, select (as `analyze` jobs) ---------------------------

    def submit_video_stream(
        self, session_id: str, stream: BinaryIO, filename: str, mirrored: bool = False
    ) -> Job:
        """Store the clip in C3 under the session and queue its analysis.

        The clip lives only until its job ends (succeeded or failed for good).
        """
        suffix = Path(filename).suffix.lower()
        if suffix not in VIDEO_SUFFIXES:
            raise IngestError(f"unsupported video type {suffix or '(none)'}")
        session = self._submittable(session_id)
        prefix = f"{session.id}/uploads/{uuid.uuid4().hex}"
        digest = hashlib.sha256()
        try:
            uri = self.storage.put_stream(
                RAW, f"{prefix}/clip{suffix}", cast(BinaryIO, _HashingReader(stream, digest)),
                MAX_UPLOAD_BYTES,
            )
        except BaseException:
            self.storage.delete_prefix(RAW, prefix)
            raise
        key = _input_hash("video", mirrored, [digest.hexdigest()])
        return self._enqueue_analysis(session.id, "video", prefix, [uri], mirrored, key)

    def submit_photos(
        self, session_id: str, photos: Iterable[bytes], mirrored: bool = False
    ) -> Job:
        session = self._submittable(session_id)
        prefix = f"{session.id}/uploads/{uuid.uuid4().hex}"
        uris: list[str] = []
        shas: list[str] = []
        try:
            for i, data in enumerate(photos):
                uris.append(self.storage.put(RAW, f"{prefix}/p{i:03d}", data))
                shas.append(_sha(data))
        except BaseException:
            self.storage.delete_prefix(RAW, prefix)
            raise
        if not uris:
            raise IngestError("no photos uploaded")
        key = _input_hash("image", mirrored, shas)
        return self._enqueue_analysis(session.id, "image", prefix, uris, mirrored, key)

    def analyze_video_stream(
        self, session_id: str, stream: BinaryIO, filename: str, mirrored: bool = False
    ) -> CoverageReport:
        """Queue the clip and run its job now, in this thread (CLI, tests)."""
        return self.run_job_now(self.submit_video_stream(session_id, stream, filename, mirrored))

    def analyze_video_file(
        self, session_id: str, path: str | Path, mirrored: bool = False
    ) -> CoverageReport:
        with open(path, "rb") as f:
            return self.analyze_video_stream(session_id, f, Path(path).name, mirrored)

    def analyze_photos(
        self, session_id: str, photos: Iterable[bytes], mirrored: bool = False
    ) -> CoverageReport:
        return self.run_job_now(self.submit_photos(session_id, photos, mirrored))

    def _submittable(self, session_id: str) -> CaptureSession:
        """Fail fast, before storing anything, for a missing session or a gone consent."""
        session = self.sessions.get(session_id)
        if session.consent is not None:
            session.consent.check(self._clock())
        return session

    def _enqueue_analysis(
        self, session_id: str, mode: Mode, prefix: str, uris: list[str], mirrored: bool,
        input_hash: str,
    ) -> Job:
        """Move the session to `analyzing` and queue the job in one transaction.

        The same input while its job is still pending returns that job and stores nothing new.
        """
        duplicate = False
        try:
            with self.db.transaction():
                session = self.sessions.get(session_id, for_update=True)
                existing = self.jobs.find(session.id, ANALYZE, input_hash)
                if existing is not None and existing.state not in TERMINAL:
                    duplicate = True
                    return existing
                if session.consent is not None:
                    session.consent.check(self._clock())
                if SessionState.ANALYZING not in TRANSITIONS[session.state]:
                    raise InvalidTransition(f"{session.state} -> analyzing is not allowed")
                now = self._clock()
                job, _ = self.jobs.enqueue(
                    session.id, ANALYZE, input_hash,
                    {"mode": mode, "upload_prefix": prefix, "uris": uris, "mirrored": mirrored,
                     "previous_state": str(session.state), "attempt": session.attempts + 1},
                    now,
                )
                session.move(SessionState.ANALYZING, now)
                self.sessions.save(session)
                return job
        except BaseException:
            duplicate = True
            raise
        finally:
            if duplicate:
                self.storage.delete_prefix(RAW, prefix)

    def run_job_now(self, job: Job) -> CoverageReport:
        """Run one job to the end in this thread, retrying at once; raise its last error."""
        while True:
            claimed = self.jobs.claim(self._clock(), JOB_LEASE, job_id=job.id)
            if claimed is None:
                current = self.jobs.get(job.id)
                if current.state == JobState.SUCCEEDED:
                    break
                if current.state == JobState.FAILED:
                    raise AnalysisFailed(current.last_error or "analysis failed")
                time.sleep(0.2)  # another worker holds the lease
                continue
            try:
                self.run_job(claimed)
                break
            except Exception:
                if self.jobs.get(job.id).state == JobState.FAILED:
                    raise
        report = self.sessions.get(job.capture_session_id).report
        if report is None:  # pragma: no cover - a succeeded analyze job always stores one
            raise AnalysisFailed("no report")
        return report

    def run_next_job(self) -> bool:
        """Worker step: reap dead leases, then claim and run one due job. True if one ran."""
        self.reap_jobs()
        job = self.jobs.claim(self._clock(), JOB_LEASE)
        if job is None:
            return False
        try:
            self.run_job(job)
        except Exception as e:  # noqa: BLE001 - recorded on the job and shown in the report
            log.warning("job %s attempt %d failed: %s", job.id, job.attempts, type(e).__name__)
        return True

    def run_job(self, job: Job) -> None:
        """Run a claimed job. Failures are recorded (retry with backoff, or fail for good)
        and re-raised. A non-`Exception` (a crash, an interrupt) records nothing: the lease
        expires and another worker resumes the job."""
        if job.stage != ANALYZE:
            raise ValueError(f"unknown stage {job.stage!r}")
        try:
            self._run_analysis(job)
        except Exception as e:
            now = self._clock()
            final = isinstance(e, PERMANENT_ERRORS)
            retry_at = None if final else now + JOB_BACKOFF * (2 ** (job.attempts - 1))
            with self.db.transaction():
                failed = self.jobs.fail(job.id, type(e).__name__, now, retry_at)
                if failed is not None and failed.state == JobState.FAILED:
                    self._restore_state(job.capture_session_id, failed)
            if failed is None or failed.state == JobState.FAILED:
                self._delete_upload(job)
            raise

    def reap_jobs(self) -> int:
        """Fail jobs whose worker died on the last attempt; restore and clean up after them."""
        now = self._clock()
        count = 0
        for job in self.jobs.expired_exhausted(now):
            with self.db.transaction():
                failed = self.jobs.mark_failed(job.id, LEASE_EXPIRED, now)
                if failed is None:
                    continue
                self._restore_state(job.capture_session_id, failed)
            self._delete_upload(job)
            count += 1
        return count

    def _run_analysis(self, job: Job) -> None:
        p = job.payload
        attempt = int(p["attempt"])
        with self.db.transaction():
            session = self.sessions.get(job.capture_session_id, for_update=True)
            if session.attempts >= attempt:
                # An earlier run committed and died before the job was marked: done.
                self.jobs.succeed(job.id, self._clock())
                done = True
            else:
                done = False
                if session.state != SessionState.ANALYZING:
                    raise InvalidTransition(f"session is {session.state}, not analyzing")
                if session.consent is not None:
                    session.consent.check(self._clock())
        if done:
            self._delete_upload(job)
            return

        mode: Mode = "video" if p["mode"] == "video" else "image"
        mirrored = bool(p["mirrored"])
        # S3 downloads the clip to a private temp file for OpenCV and removes it on exit.
        with ExitStack() as stack:
            frames: Iterable[Frame]
            if mode == "video":
                path = stack.enter_context(self.storage.open_local(p["uris"][0]))
                frames = sample_video(path, self._fps, mirrored)
            else:
                frames = (load_photo(self.storage.get(u), f"p{i:03d}", mirrored)
                          for i, u in enumerate(p["uris"]))

            keep = {a: s.assessment for a, s in session.selected.items()}
            selector = ReferenceSelector(self._t, keep)
            best: dict[Angle, tuple[Frame, FaceObservation]] = {}
            analyzer = self._analyzer_factory(mode)
            try:
                for frame in frames:
                    tagged = Frame(f"a{attempt}-{frame.frame_id}", frame.rgb, frame.timestamp_ms)
                    obs = analyzer.analyze(tagged)
                    angle = selector.add(obs)
                    if angle is not None and obs is not None:
                        best[angle] = (tagged, obs)
            except KeyError as e:
                # The upload vanished: a withdrawal or purge erased it mid-analysis.
                state = self.sessions.get(job.capture_session_id).state
                if state != SessionState.ANALYZING:
                    raise InvalidTransition(f"session became {state} during analysis") from e
                raise
            finally:
                analyzer.close()
                close = getattr(frames, "close", None)
                if close is not None:
                    close()  # release the video file even if analysis stopped early

        report = selector.report()
        with self.db.transaction():
            # Re-read under lock: a withdrawal or purge during analysis wins, and nothing it
            # erased may come back. Frame names depend only on the attempt, so a rerun after a
            # crash overwrites what the dead run wrote instead of adding to it.
            session = self.sessions.get(job.capture_session_id, for_update=True)
            if session.state != SessionState.ANALYZING:
                raise InvalidTransition(f"session became {session.state} during analysis")
            if session.consent is not None:
                session.consent.check(self._clock())
            self._commit_analysis(session, report, best, attempt)
            self.jobs.succeed(job.id, self._clock())
        self._delete_upload(job)

    def _restore_state(self, session_id: str, job: Job) -> None:
        """A job failed for good: let the creator upload again from where they were."""
        try:
            current = self.sessions.get(session_id, for_update=True)
        except KeyError:
            return
        if current.state == SessionState.ANALYZING:
            current.state = SessionState(job.payload["previous_state"])
            current.updated_at = self._clock()
            self.sessions.save(current)

    def _delete_upload(self, job: Job) -> None:
        self.storage.delete_prefix(RAW, str(job.payload["upload_prefix"]))

    def _commit_analysis(
        self,
        session: CaptureSession,
        report: CoverageReport,
        best: dict[Angle, tuple[Frame, FaceObservation]],
        attempt: int,
    ) -> None:
        for angle, (frame, obs) in best.items():
            if report.selected[angle].frame_id != frame.frame_id or obs.face_box is None:
                continue
            old = session.selected.get(angle)
            uri = self.storage.put(
                RAW, f"{session.id}/selected/{frame.frame_id}-{angle}.png", _png(frame.rgb)
            )
            session.selected[angle] = SelectedFrame(
                assessment=report.selected[angle], raw_uri=uri,
                face_box=obs.face_box, eye_roll_deg=obs.eye_roll_deg,
            )
            if old is not None and old.raw_uri != uri:
                self.storage.delete(old.raw_uri)  # minimal retention: only the current best

        session.attempts = attempt
        session.report = report
        if report.complete:
            session.move(SessionState.READY_FOR_REVIEW, self._clock())
            self.outbox.emit(
                "capture.session.completed",
                {"capture_session_id": session.id, "asset_id": session.asset_id},
                self._clock(),
            )
        else:
            session.move(SessionState.NEEDS_RETAKE, self._clock())
        self.sessions.save(session)

    def report(self, session_id: str) -> dict[str, Any]:
        out = report_to_dict(self.sessions.get(session_id))
        job = self.jobs.latest(session_id, ANALYZE)
        out["analysis"] = None if job is None else job.summary()
        return out

    # ---- S5–S8: consistency, normalize, preview, package -----------------------------

    def build_package(self, session_id: str) -> dict[str, Any]:
        with self.db.transaction():
            return self._build_package(self.sessions.get(session_id, for_update=True))

    def _build_package(self, session: CaptureSession) -> dict[str, Any]:
        if session.state == SessionState.PACKAGED and session.package_version is not None:
            return self.packages.get(session.asset_id, session.package_version)
        if session.state != SessionState.READY_FOR_REVIEW or session.report is None:
            raise PackageBlocked(f"session is {session.state}, not ready_for_review")

        frames = {a: _decode(self.storage.get(s.raw_uri)) for a, s in session.selected.items()}
        if session.consent is not None:
            # Demo scan: the consenting person captures themselves live, in front of the
            # team; there is no biometric match against a verified selfie (ADR capture-0004).
            session.consent.check(self._clock())
        else:
            consistency = self._verifier.verify(session.identity_kind, frames)
            if not consistency.passed:
                raise PackageBlocked(consistency.reason or "identity consistency check failed")

        refs: list[Reference] = []
        pngs: dict[Angle, bytes] = {}
        for angle in ANGLE_ORDER:
            sel = session.selected[angle]
            norm = normalize_reference(frames[angle], sel.face_box, sel.eye_roll_deg, angle)
            uri = self.storage.put(PACKAGES, f"{session.asset_id}/refs/{norm.sha256}.png", norm.png)
            refs.append(Reference(angle, uri, norm.sha256, norm.width, norm.height))
            pngs[angle] = norm.png

        turntable = make_turntable(pngs)
        turntable_uri = self.storage.put(
            PACKAGES, f"{session.asset_id}/preview/{_sha(turntable)}.webp", turntable
        )

        before = self.packages.latest_core(session.asset_id)
        pkg = build_package(
            store=self.packages, asset_id=session.asset_id, identity_kind=session.identity_kind,
            references=refs, capture_session_id=session.id, source=session.source,
            thresholds_version=session.report.thresholds_version, turntable_uri=turntable_uri,
            fictional_only=self._fictional_only and session.consent is None, now=self._clock(),
        )
        if before is None or pkg["version"] > before["version"]:
            self.outbox.emit(
                "identity.package.version_created",
                {"asset_id": pkg["asset_id"], "version": pkg["version"],
                 "content_hash": pkg["content_hash"], "capture_session_id": session.id},
                self._clock(),
            )
        session.package_version = pkg["version"]
        session.packaged_at = self._clock()
        session.move(SessionState.PACKAGED, session.packaged_at)
        self.sessions.save(session)
        return pkg

    # ---- read side for the generation module ----------------------------------------

    def asset_status(self, asset_id: str) -> dict[str, Any]:
        """What the generation module checks before drafting (stand-in for policy.canDraft)."""
        latest = self.packages.latest_core(asset_id)
        if latest is None:
            raise KeyError(f"identity asset {asset_id} not found")
        now = self._clock()
        consents = [s.consent for s in self.sessions.for_asset(asset_id) if s.consent]
        consent = max(consents, key=lambda c: c.granted_at) if consents else None
        real = latest["identity_kind"] == "real_creator"
        usable = not real or (consent is not None and consent.is_active(now))
        return {
            "asset_id": asset_id,
            "identity_kind": latest["identity_kind"],
            "latest_version": latest["version"],
            "content_hash": latest["content_hash"],
            "usable_for_generation": usable,
            "consent": None if consent is None else {
                "consent_id": consent.consent_id,
                "active": consent.is_active(now),
                "expires_at": consent.expires_at.isoformat(),
                "scopes": sorted(consent.scopes),
            },
        }

    def reference_png(self, asset_id: str, version: int, angle: Angle) -> bytes:
        """Reference bytes for an allowed draft; refused once consent is gone."""
        if not self.asset_status(asset_id)["usable_for_generation"]:
            raise ConsentError("this identity cannot be used for generation")
        pkg = self.packages.get(asset_id, version)
        for ref in pkg["references"]:
            if ref["angle"] == str(angle):
                return self.storage.get(ref["uri"])
        raise KeyError(f"no {angle} reference in {asset_id} v{version}")

    def preview_webp(self, asset_id: str, version: int) -> bytes:
        uri = self.packages.get(asset_id, version)["preview"]["turntable_uri"]
        if not uri:
            raise KeyError("no preview")
        return self.storage.get(uri)

    # ---- S10: retention and withdrawal -----------------------------------------------

    def purge(self, now: datetime | None = None) -> list[str]:
        """Erase expired consent assets; delete C3 data past retention or when abandoned."""
        now = now or self._clock()
        purged: list[str] = []
        self.reap_jobs()
        live = self.sessions.not_purged()
        expired = sorted({
            s.asset_id for s in live if s.consent is not None and not s.consent.is_active(now)
        })
        for asset_id in expired:
            purged.extend(self.erase_asset(asset_id, "consent_expired", now))
        for s in live:
            if s.asset_id in expired:
                continue
            if s.state == SessionState.PACKAGED and s.packaged_at and now - s.packaged_at >= RAW_RETENTION:
                reason = "retention"
            elif s.state in ACTIVE and now - s.updated_at >= ABANDON_TTL:
                reason = "abandoned"
            else:
                continue
            with self.db.transaction():
                current = self.sessions.get(s.id, for_update=True)
                if current.state != s.state or current.updated_at != s.updated_at:
                    continue  # it moved since we looked; the next run decides again
                self._purge(current, reason, now)
            purged.append(s.id)
        return purged

    def handle_creator_withdrawn(self, asset_id: str) -> int:
        """Consumer of `creator.withdrawn`: drop raw data and provider/listing bindings now.

        Approved references (C2) follow the agreed wind-down, decided by licensing.
        """
        count = 0
        with self.db.transaction():
            for s in self._lock_asset_sessions(asset_id):
                if s.state != SessionState.PURGED:
                    self._purge(s, "withdrawn", self._clock())
                    count += 1
            try:
                self.packages.unbind_all(asset_id)
            except KeyError:
                pass
        return count

    def withdraw_consent(self, asset_id: str) -> list[str]:
        """The person withdrew: erase everything about this asset now."""
        with self.db.transaction():
            sessions = [s for s in self._lock_asset_sessions(asset_id) if s.consent is not None]
            if not sessions:
                raise KeyError(f"no consent-based asset {asset_id}")
            now = self._clock()
            for s in sessions:
                if s.consent is not None and s.consent.withdrawn_at is None:
                    s.consent.withdrawn_at = now
                    self.sessions.save(s)
            self.outbox.emit("consent.withdrawn", {"asset_id": asset_id}, now)
            return self.erase_asset(asset_id, "consent_withdrawn", now)

    def erase_asset(self, asset_id: str, reason: str, now: datetime | None = None) -> list[str]:
        """Delete raw frames, references, previews, package versions and bindings.

        Emits `identity.asset.erased` so the generation module deletes provider-side copies.
        """
        now = now or self._clock()
        erased: list[str] = []
        with self.db.transaction():
            for s in self._lock_asset_sessions(asset_id):
                if s.state != SessionState.PURGED:
                    self._purge(s, reason, now)
                    erased.append(s.id)
            self.storage.delete_prefix(PACKAGES, asset_id)
            self.packages.erase_asset(asset_id)
            self.outbox.emit(
                "identity.asset.erased", {"asset_id": asset_id, "reason": reason}, now
            )
        return erased

    def _lock_asset_sessions(self, asset_id: str) -> list[CaptureSession]:
        """Every session of the asset, row-locked for the current transaction."""
        return [self.sessions.get(s.id, for_update=True) for s in self.sessions.for_asset(asset_id)]

    def _purge(self, s: CaptureSession, reason: str, now: datetime) -> None:
        self.jobs.cancel_for_session(s.id, now)  # I-7: cancel queued work
        self.storage.delete_prefix(RAW, s.id)  # selected frames and any upload
        s.selected.clear()
        s.purge_reason = reason
        s.move(SessionState.PURGED, now)
        self.sessions.save(s)


def report_to_dict(session: CaptureSession) -> dict[str, Any]:
    angles: list[dict[str, Any]] = []
    report = session.report
    for angle in ANGLE_ORDER:
        if report is not None and angle in report.selected:
            a = report.selected[angle]
            angles.append({"angle": str(angle), "status": "accepted", "reason": None,
                           "frame_id": a.frame_id, "score": round(a.score, 3)})
        else:
            reason = report.missing.get(angle) if report is not None else None
            near = report.closest.get(angle) if report is not None else None
            angles.append({"angle": str(angle), "status": "retake" if report else "pending",
                           "reason": str(reason) if reason else None,
                           "frame_id": None, "score": None,
                           "detail": None if near is None else _detail(near)})
    return {
        "capture_session_id": session.id,
        "asset_id": session.asset_id,
        "state": str(session.state),
        "attempts": session.attempts,
        "complete": bool(report and report.complete),
        "thresholds_version": report.thresholds_version if report else None,
        "limits": {
            "min_face_height_px": DEFAULT_THRESHOLDS.min_face_height_px,
            "min_sharpness": DEFAULT_THRESHOLDS.min_sharpness,
            "luma_range": [DEFAULT_THRESHOLDS.min_mean_luma, DEFAULT_THRESHOLDS.max_mean_luma],
            "min_lighting_ratio": DEFAULT_THRESHOLDS.min_lighting_ratio,
        },
        "angles": angles,
        "package_version": session.package_version,
        "sweep": None if report is None else {
            "frames": report.stats.frames,
            "frames_with_face": report.stats.frames_with_face,
            "max_yaw_left": _round(report.stats.max_yaw_left),
            "max_yaw_right": _round(report.stats.max_yaw_right),
        },
        "consent": None if session.consent is None else {
            "consent_id": session.consent.consent_id,
            "subject_label": session.consent.subject_label,
            "expires_at": session.consent.expires_at.isoformat(),
            "withdrawn": session.consent.withdrawn_at is not None,
        },
    }


def _round(v: float | None) -> float | None:
    return None if v is None else round(v, 1)


def _detail(a: FrameAssessment) -> dict[str, Any]:
    """Measured values of the closest failing frame, next to the limits it missed."""
    return {
        "yaw": round(a.yaw, 1),
        "face_height_px": a.face_height_px,
        "sharpness": round(a.sharpness, 1),
        "mean_luma": round(a.exposure.mean, 1),
        "lighting_ratio": round(a.lighting_ratio, 2),
    }


def _png(rgb: np.ndarray) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(np.ascontiguousarray(rgb[:, :, :3], dtype=np.uint8), mode="RGB").save(
        buf, format="PNG", compress_level=1
    )
    return buf.getvalue()


def _decode(data: bytes) -> np.ndarray:
    with Image.open(io.BytesIO(data)) as img:
        return np.asarray(img.convert("RGB"), dtype=np.uint8)


def _sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


class _HashingReader:
    """Wraps an upload stream and hashes what is read, for the job's input hash."""

    def __init__(self, stream: BinaryIO, digest: "hashlib._Hash") -> None:
        self._stream = stream
        self._digest = digest

    def read(self, size: int = -1) -> bytes:
        data = self._stream.read(size)
        self._digest.update(data)
        return data


def _input_hash(mode: str, mirrored: bool, parts: list[str]) -> str:
    return _sha(f"{mode}|{int(mirrored)}|{','.join(parts)}".encode())
