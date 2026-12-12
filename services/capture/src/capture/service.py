"""Capture service: orchestrates stages S1–S10 for one session (design.md §2).

Runs synchronously for v0. The Postgres job table (ADR-0003) will call the same methods
from a worker, keyed by (session, stage, input hash).

Every state change and the outbox event announcing it share one transaction
(`Database.transaction()`). Analysis itself runs outside any transaction, so a long clip
never holds a row lock; the state machine (`analyzing`) keeps a second upload out meanwhile.
"""

import hashlib
import io
import uuid
from collections.abc import Callable, Iterable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, BinaryIO

import numpy as np
from PIL import Image

from capture.analyzer import FaceAnalyzer, Mode
from capture.consent import ConsentError, ConsentRecord
from capture.domain import ANGLE_ORDER, Angle, FaceObservation, Frame
from capture.events import Outbox
from capture.ids import is_id, new_id
from capture.ingest import DEFAULT_TARGET_FPS, IngestError, load_photo, sample_video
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


class PackageBlocked(Exception):
    """The package cannot be built (incomplete coverage or failed consistency check)."""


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

    # ---- S1–S4: ingest, analyze, select ---------------------------------------------

    def analyze_video_stream(
        self, session_id: str, stream: BinaryIO, filename: str, mirrored: bool = False
    ) -> CoverageReport:
        """Store the upload in C3 only while it is analyzed, then delete it."""
        suffix = Path(filename).suffix.lower()
        if suffix not in VIDEO_SUFFIXES:
            raise IngestError(f"unsupported video type {suffix or '(none)'}")
        session = self.sessions.get(session_id)
        uri = self.storage.put_stream(
            RAW, f"{session.id}/uploads/{uuid.uuid4().hex}{suffix}", stream, MAX_UPLOAD_BYTES
        )
        try:
            with self.storage.open_local(uri) as path:
                return self._analyze(session, sample_video(path, self._fps, mirrored), "video")
        finally:
            self.storage.delete(uri)

    def analyze_video_file(
        self, session_id: str, path: str | Path, mirrored: bool = False
    ) -> CoverageReport:
        with open(path, "rb") as f:
            return self.analyze_video_stream(session_id, f, Path(path).name, mirrored)

    def analyze_photos(
        self, session_id: str, photos: Iterable[bytes], mirrored: bool = False
    ) -> CoverageReport:
        session = self.sessions.get(session_id)
        frames = (load_photo(data, f"p{i:03d}", mirrored) for i, data in enumerate(photos))
        return self._analyze(session, frames, "image")

    def _analyze(
        self, session: CaptureSession, frames: Iterable[Frame], mode: Mode
    ) -> CoverageReport:
        try:
            with self.db.transaction():
                session = self.sessions.get(session.id, for_update=True)
                if session.consent is not None:
                    session.consent.check(self._clock())
                previous = session.state
                session.move(SessionState.ANALYZING, self._clock())
                self.sessions.save(session)
        except BaseException:
            close = getattr(frames, "close", None)
            if close is not None:
                close()
            raise

        attempt = session.attempts + 1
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
        except BaseException:
            # Nothing was written to C3; put the session back so the creator can upload again.
            self._restore_state(session.id, previous)
            raise
        finally:
            analyzer.close()
            close = getattr(frames, "close", None)
            if close is not None:
                close()  # release the video file even if analysis stopped early

        report = selector.report()
        try:
            with self.db.transaction():
                # Re-read under lock: a withdrawal or purge during analysis wins, and nothing
                # it erased may come back.
                session = self.sessions.get(session.id, for_update=True)
                if session.state != SessionState.ANALYZING:
                    raise InvalidTransition(f"session became {session.state} during analysis")
                if session.consent is not None:
                    session.consent.check(self._clock())
                self._commit_analysis(session, report, best, attempt)
        except InvalidTransition:
            raise
        except BaseException:
            # Frames written before the failure stay under the session prefix until purge.
            self._restore_state(session.id, previous)
            raise
        return report

    def _restore_state(self, session_id: str, previous: SessionState) -> None:
        with self.db.transaction():
            current = self.sessions.get(session_id, for_update=True)
            if current.state == SessionState.ANALYZING:
                current.state = previous
                self.sessions.save(current)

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
        return report_to_dict(self.sessions.get(session_id))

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
        self.storage.delete_prefix(RAW, s.id)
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
