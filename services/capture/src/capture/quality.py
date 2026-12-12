"""Deterministic frame quality checks (design.md §3.2, ADR capture-0003)."""

from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

from capture.coverage import yaw_closeness
from capture.domain import Angle, FaceObservation, Reason
from capture.thresholds import DEFAULT_THRESHOLDS, Thresholds

EXPRESSION_KEYS = ("jawOpen", "mouthSmileLeft", "mouthSmileRight")
LIGHTING_CHECKED = {Angle.FRONT, Angle.THREE_QUARTER_LEFT, Angle.THREE_QUARTER_RIGHT}


def to_gray(image: NDArray[np.generic]) -> NDArray[np.float64]:
    """Convert an (H, W) or (H, W, 3) image with 0-255 values to float64 grayscale."""
    arr = np.asarray(image, dtype=np.float64)
    if arr.ndim == 2:
        return arr
    if arr.ndim == 3 and arr.shape[2] >= 3:
        weights = np.array([0.299, 0.587, 0.114])
        return np.asarray(arr[..., :3] @ weights, dtype=np.float64)
    raise ValueError(f"expected (H, W) or (H, W, 3) image, got shape {arr.shape}")


def sharpness(gray: NDArray[np.float64]) -> float:
    """Variance of the 4-neighbour Laplacian. Higher is sharper."""
    if gray.shape[0] < 3 or gray.shape[1] < 3:
        return 0.0
    center = gray[1:-1, 1:-1]
    lap = (
        gray[:-2, 1:-1] + gray[2:, 1:-1] + gray[1:-1, :-2] + gray[1:-1, 2:] - 4.0 * center
    )
    return float(lap.var())


@dataclass(frozen=True)
class Exposure:
    mean: float
    clipped_low: float
    clipped_high: float


def exposure(gray: NDArray[np.float64]) -> Exposure:
    return Exposure(
        mean=float(gray.mean()),
        clipped_low=float((gray <= 5).mean()),
        clipped_high=float((gray >= 250).mean()),
    )


def lighting_ratio(gray: NDArray[np.float64]) -> float:
    """Mean luminance of the darker vertical half divided by the brighter half (0..1)."""
    half = gray.shape[1] // 2
    if half == 0:
        return 1.0
    left = float(gray[:, :half].mean())
    right = float(gray[:, gray.shape[1] - half :].mean())
    brighter = max(left, right)
    return 1.0 if brighter == 0 else min(left, right) / brighter


@dataclass(frozen=True)
class FrameAssessment:
    frame_id: str
    angle: Angle
    reasons: tuple[Reason, ...]
    sharpness: float
    exposure: Exposure
    lighting_ratio: float
    score: float
    face_height_px: int = 0
    yaw: float = 0.0

    @property
    def passed(self) -> bool:
        return not self.reasons


def assess(
    obs: FaceObservation, angle: Angle, t: Thresholds = DEFAULT_THRESHOLDS
) -> FrameAssessment:
    """Run every check on one frame already binned to `angle`."""
    gray = to_gray(obs.face_crop)
    sharp = sharpness(gray)
    exp = exposure(gray)
    light = lighting_ratio(gray)

    reasons: list[Reason] = []
    if sharp < t.min_sharpness:
        reasons.append(Reason.TOO_BLURRY)
    if exp.mean < t.min_mean_luma or exp.clipped_low > t.max_clipped_fraction:
        reasons.append(Reason.TOO_DARK)
    if exp.mean > t.max_mean_luma or exp.clipped_high > t.max_clipped_fraction:
        reasons.append(Reason.TOO_BRIGHT)
    if angle in LIGHTING_CHECKED and light < t.min_lighting_ratio:
        reasons.append(Reason.UNEVEN_LIGHTING)
    if obs.face_height_px < t.min_face_height_px:
        reasons.append(Reason.FACE_TOO_SMALL)
    if obs.landmark_visibility < t.min_landmark_visibility:
        reasons.append(Reason.FACE_OCCLUDED)
    if any(obs.blendshapes.get(k, 0.0) > t.max_expression for k in EXPRESSION_KEYS):
        reasons.append(Reason.NOT_NEUTRAL)

    sharp_norm = min(sharp / (4.0 * t.min_sharpness), 1.0)
    score = 0.5 * sharp_norm + 0.3 * yaw_closeness(angle, obs.yaw) + 0.2 * light
    return FrameAssessment(
        frame_id=obs.frame_id,
        angle=angle,
        reasons=tuple(reasons),
        sharpness=sharp,
        exposure=exp,
        lighting_ratio=light,
        score=score,
        face_height_px=obs.face_height_px,
        yaw=obs.yaw,
    )
