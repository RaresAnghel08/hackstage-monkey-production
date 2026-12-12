"""JSON round trips for the session aggregate (stored as jsonb by `capture.postgres`).

Only measured numbers, angles, reasons and opaque storage URIs go through here: never pixels,
crops or landmarks (architecture.md §9).
"""

from typing import Any

from capture.domain import Angle, Reason
from capture.quality import Exposure, FrameAssessment
from capture.selection import CoverageReport, SweepStats
from capture.session import SelectedFrame


def assessment_to_json(a: FrameAssessment) -> dict[str, Any]:
    return {
        "frame_id": a.frame_id,
        "angle": str(a.angle),
        "reasons": [str(r) for r in a.reasons],
        "sharpness": a.sharpness,
        "exposure": {
            "mean": a.exposure.mean,
            "clipped_low": a.exposure.clipped_low,
            "clipped_high": a.exposure.clipped_high,
        },
        "lighting_ratio": a.lighting_ratio,
        "score": a.score,
        "face_height_px": a.face_height_px,
        "yaw": a.yaw,
    }


def assessment_from_json(d: dict[str, Any]) -> FrameAssessment:
    e = d["exposure"]
    return FrameAssessment(
        frame_id=str(d["frame_id"]),
        angle=Angle(d["angle"]),
        reasons=tuple(Reason(r) for r in d["reasons"]),
        sharpness=float(d["sharpness"]),
        exposure=Exposure(
            mean=float(e["mean"]),
            clipped_low=float(e["clipped_low"]),
            clipped_high=float(e["clipped_high"]),
        ),
        lighting_ratio=float(d["lighting_ratio"]),
        score=float(d["score"]),
        face_height_px=int(d["face_height_px"]),
        yaw=float(d["yaw"]),
    )


def report_to_json(r: CoverageReport) -> dict[str, Any]:
    return {
        "selected": {str(a): assessment_to_json(x) for a, x in r.selected.items()},
        "missing": {str(a): str(reason) for a, reason in r.missing.items()},
        "thresholds_version": r.thresholds_version,
        "stats": {
            "frames": r.stats.frames,
            "frames_with_face": r.stats.frames_with_face,
            "max_yaw_left": r.stats.max_yaw_left,
            "max_yaw_right": r.stats.max_yaw_right,
        },
        "closest": {str(a): assessment_to_json(x) for a, x in r.closest.items()},
    }


def report_from_json(d: dict[str, Any]) -> CoverageReport:
    s = d["stats"]
    return CoverageReport(
        selected={Angle(a): assessment_from_json(x) for a, x in d["selected"].items()},
        missing={Angle(a): Reason(reason) for a, reason in d["missing"].items()},
        thresholds_version=str(d["thresholds_version"]),
        stats=SweepStats(
            frames=int(s["frames"]),
            frames_with_face=int(s["frames_with_face"]),
            max_yaw_left=None if s["max_yaw_left"] is None else float(s["max_yaw_left"]),
            max_yaw_right=None if s["max_yaw_right"] is None else float(s["max_yaw_right"]),
        ),
        closest={Angle(a): assessment_from_json(x) for a, x in d["closest"].items()},
    )


def selected_to_json(s: SelectedFrame) -> dict[str, Any]:
    return {
        "assessment": assessment_to_json(s.assessment),
        "raw_uri": s.raw_uri,
        "face_box": list(s.face_box),
        "eye_roll_deg": s.eye_roll_deg,
    }


def selected_from_json(d: dict[str, Any]) -> SelectedFrame:
    x, y, w, h = (int(v) for v in d["face_box"])
    return SelectedFrame(
        assessment=assessment_from_json(d["assessment"]),
        raw_uri=str(d["raw_uri"]),
        face_box=(x, y, w, h),
        eye_roll_deg=float(d["eye_roll_deg"]),
    )
