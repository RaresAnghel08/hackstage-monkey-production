"""Capture session state machine (design.md §2)."""

from dataclasses import dataclass, field
from datetime import datetime
from enum import StrEnum

from capture.consent import ConsentRecord
from capture.domain import Angle
from capture.package import IdentityKind, Source
from capture.quality import FrameAssessment
from capture.selection import CoverageReport


class SessionState(StrEnum):
    CREATED = "created"
    ANALYZING = "analyzing"
    NEEDS_RETAKE = "needs_retake"
    READY_FOR_REVIEW = "ready_for_review"
    PACKAGED = "packaged"
    PURGED = "purged"


ACTIVE = frozenset(
    {SessionState.CREATED, SessionState.ANALYZING, SessionState.NEEDS_RETAKE,
     SessionState.READY_FOR_REVIEW}
)

TRANSITIONS: dict[SessionState, frozenset[SessionState]] = {
    SessionState.CREATED: frozenset({SessionState.ANALYZING, SessionState.PURGED}),
    SessionState.ANALYZING: frozenset(
        {SessionState.NEEDS_RETAKE, SessionState.READY_FOR_REVIEW, SessionState.CREATED,
         SessionState.PURGED}
    ),
    SessionState.NEEDS_RETAKE: frozenset({SessionState.ANALYZING, SessionState.PURGED}),
    SessionState.READY_FOR_REVIEW: frozenset(
        {SessionState.ANALYZING, SessionState.PACKAGED, SessionState.PURGED}
    ),
    # A later update to the same asset starts a new session with the same asset_id.
    SessionState.PACKAGED: frozenset({SessionState.PURGED}),
    SessionState.PURGED: frozenset(),
}


class InvalidTransition(Exception):
    pass


@dataclass(frozen=True)
class SelectedFrame:
    """The best frame for one angle. The full frame lives in C3 storage at `raw_uri`."""

    assessment: FrameAssessment
    raw_uri: str
    face_box: tuple[int, int, int, int]
    eye_roll_deg: float


@dataclass
class CaptureSession:
    id: str
    asset_id: str
    identity_kind: IdentityKind
    source: Source
    created_at: datetime
    updated_at: datetime
    state: SessionState = SessionState.CREATED
    attempts: int = 0
    selected: dict[Angle, SelectedFrame] = field(default_factory=dict)
    report: CoverageReport | None = None
    package_version: int | None = None
    packaged_at: datetime | None = None
    purge_reason: str | None = None
    consent: ConsentRecord | None = None

    def move(self, to: SessionState, now: datetime) -> None:
        if to not in TRANSITIONS[self.state]:
            raise InvalidTransition(f"{self.state} -> {to} is not allowed")
        self.state = to
        self.updated_at = now


class InMemorySessionRepository:
    """Hands out the stored objects themselves, so `save` has nothing left to do."""

    def __init__(self) -> None:
        self._sessions: dict[str, CaptureSession] = {}

    def add(self, session: CaptureSession) -> None:
        self._sessions[session.id] = session

    def get(self, session_id: str, *, for_update: bool = False) -> CaptureSession:
        try:
            return self._sessions[session_id]
        except KeyError:
            raise KeyError(f"capture session {session_id} not found") from None

    def save(self, session: CaptureSession) -> None:
        self._sessions[session.id] = session

    def all(self) -> list[CaptureSession]:
        return list(self._sessions.values())

    def not_purged(self) -> list[CaptureSession]:
        return [s for s in self._sessions.values() if s.state != SessionState.PURGED]

    def for_asset(self, asset_id: str) -> list[CaptureSession]:
        return [s for s in self._sessions.values() if s.asset_id == asset_id]
