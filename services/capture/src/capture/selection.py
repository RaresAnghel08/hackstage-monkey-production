"""Pick the best frame per angle and report what to retake (design.md §3.3)."""

from collections import Counter
from collections.abc import Iterable
from dataclasses import dataclass

from capture.coverage import classify_angle
from capture.quality import FrameAssessment, assess
from capture.thresholds import DEFAULT_THRESHOLDS, Thresholds
from capture.types import ANGLE_ORDER, Angle, FaceObservation, Reason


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


def select_references(
    observations: Iterable[FaceObservation],
    t: Thresholds = DEFAULT_THRESHOLDS,
    keep: dict[Angle, FrameAssessment] | None = None,
) -> CoverageReport:
    """Assess frames, keep the best passing frame per angle.

    `keep` carries angles already accepted in an earlier attempt, so a retake only
    has to cover the angles that failed (soul.md: fix failed angles without restarting).
    """
    selected: dict[Angle, FrameAssessment] = dict(keep or {})
    failures: dict[Angle, Counter[Reason]] = {a: Counter() for a in ANGLE_ORDER}
    seen: set[Angle] = set(selected)

    for obs in observations:
        angle = classify_angle(obs.yaw, obs.pitch, obs.roll)
        if angle is None:
            continue
        seen.add(angle)
        result = assess(obs, angle, t)
        if not result.passed:
            failures[angle].update(result.reasons)
            continue
        best = selected.get(angle)
        if best is None or result.score > best.score:
            selected[angle] = result

    missing: dict[Angle, Reason] = {}
    for angle in ANGLE_ORDER:
        if angle in selected:
            continue
        if angle not in seen:
            missing[angle] = Reason.ANGLE_NOT_CAPTURED
        else:
            # Most frequent failure; ties broken by enum order for stable output.
            counts = failures[angle]
            top = max(counts.values())
            missing[angle] = next(r for r in Reason if counts.get(r, 0) == top)

    return CoverageReport(selected=selected, missing=missing, thresholds_version=t.version)
