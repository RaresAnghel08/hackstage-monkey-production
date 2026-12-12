"""Pick the best frame per angle and report what to retake (design.md §3.3)."""

from collections import Counter
from collections.abc import Iterable
from dataclasses import dataclass, field

from capture.coverage import classify_angle
from capture.domain import ANGLE_ORDER, Angle, FaceObservation, Reason
from capture.quality import FrameAssessment, assess
from capture.thresholds import DEFAULT_THRESHOLDS, Thresholds


@dataclass(frozen=True)
class SweepStats:
    """What one attempt actually covered; tells "turn further" from "not detected"."""

    frames: int = 0
    frames_with_face: int = 0
    max_yaw_left: float | None = None  # largest positive yaw seen (turned to own left)
    max_yaw_right: float | None = None  # most negative yaw seen, as a negative number


@dataclass(frozen=True)
class CoverageReport:
    selected: dict[Angle, FrameAssessment]
    missing: dict[Angle, Reason]
    thresholds_version: str
    stats: SweepStats = field(default_factory=SweepStats)
    closest: dict[Angle, FrameAssessment] = field(default_factory=dict)

    @property
    def complete(self) -> bool:
        return not self.missing

    def retake_angles(self) -> list[Angle]:
        return [a for a in ANGLE_ORDER if a in self.missing]


class ReferenceSelector:
    """Streaming selector: feed observations one by one, keep only the best per angle.

    Streaming lets the service hold at most five full frames in memory, whatever the clip
    length. `keep` carries angles accepted in an earlier attempt, so a retake only has to
    cover the angles that failed (soul.md: fix failed angles without restarting).
    """

    def __init__(
        self,
        t: Thresholds = DEFAULT_THRESHOLDS,
        keep: dict[Angle, FrameAssessment] | None = None,
    ) -> None:
        self._t = t
        self._selected: dict[Angle, FrameAssessment] = dict(keep or {})
        self._failures: dict[Angle, Counter[Reason]] = {a: Counter() for a in ANGLE_ORDER}
        self._seen: set[Angle] = set(self._selected)
        self._saw_face = bool(self._selected)
        self._closest: dict[Angle, FrameAssessment] = {}
        self._frames = 0
        self._with_face = 0
        self._max_left: float | None = None
        self._max_right: float | None = None

    def add(self, obs: FaceObservation | None) -> Angle | None:
        """Assess one frame. Returns its angle if it became the best for that angle."""
        self._frames += 1
        if obs is None:
            return None
        self._saw_face = True
        self._with_face += 1
        if self._max_left is None or obs.yaw > self._max_left:
            self._max_left = obs.yaw
        if self._max_right is None or obs.yaw < self._max_right:
            self._max_right = obs.yaw
        angle = classify_angle(obs.yaw, obs.pitch, obs.roll)
        if angle is None:
            return None
        self._seen.add(angle)
        result = assess(obs, angle, self._t)
        if not result.passed:
            self._failures[angle].update(result.reasons)
            near = self._closest.get(angle)
            if near is None or result.score > near.score:
                self._closest[angle] = result
            return None
        best = self._selected.get(angle)
        if best is None or result.score > best.score:
            self._selected[angle] = result
            return angle
        return None

    def report(self) -> CoverageReport:
        missing: dict[Angle, Reason] = {}
        for angle in ANGLE_ORDER:
            if angle in self._selected:
                continue
            if not self._saw_face:
                missing[angle] = Reason.NO_FACE
            elif angle not in self._seen:
                missing[angle] = Reason.ANGLE_NOT_CAPTURED
            else:
                # Most frequent failure; ties broken by enum order for stable output.
                counts = self._failures[angle]
                top = max(counts.values())
                missing[angle] = next(r for r in Reason if counts.get(r, 0) == top)
        stats = SweepStats(
            frames=self._frames, frames_with_face=self._with_face,
            max_yaw_left=self._max_left, max_yaw_right=self._max_right,
        )
        closest = {a: c for a, c in self._closest.items() if a in missing}
        return CoverageReport(
            selected=dict(self._selected), missing=missing, thresholds_version=self._t.version,
            stats=stats, closest=closest,
        )


def select_references(
    observations: Iterable[FaceObservation | None],
    t: Thresholds = DEFAULT_THRESHOLDS,
    keep: dict[Angle, FrameAssessment] | None = None,
) -> CoverageReport:
    selector = ReferenceSelector(t, keep)
    for obs in observations:
        selector.add(obs)
    return selector.report()
