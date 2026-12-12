"""Pick the best frame per angle and report what to retake (design.md §3.3)."""

from collections import Counter
from collections.abc import Iterable
from dataclasses import dataclass

from capture.coverage import classify_angle
from capture.domain import ANGLE_ORDER, Angle, FaceObservation, Reason
from capture.quality import FrameAssessment, assess
from capture.thresholds import DEFAULT_THRESHOLDS, Thresholds


@dataclass(frozen=True)
class CoverageReport:
    selected: dict[Angle, FrameAssessment]
    missing: dict[Angle, Reason]
    thresholds_version: str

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

    def add(self, obs: FaceObservation | None) -> Angle | None:
        """Assess one frame. Returns its angle if it became the best for that angle."""
        if obs is None:
            return None
        self._saw_face = True
        angle = classify_angle(obs.yaw, obs.pitch, obs.roll)
        if angle is None:
            return None
        self._seen.add(angle)
        result = assess(obs, angle, self._t)
        if not result.passed:
            self._failures[angle].update(result.reasons)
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
        return CoverageReport(
            selected=dict(self._selected), missing=missing, thresholds_version=self._t.version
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
