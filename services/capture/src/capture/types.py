"""Shared value types for the capture pipeline."""

from dataclasses import dataclass, field
from enum import StrEnum

import numpy as np
from numpy.typing import NDArray


class Angle(StrEnum):
    FRONT = "front"
    THREE_QUARTER_LEFT = "three_quarter_left"
    THREE_QUARTER_RIGHT = "three_quarter_right"
    PROFILE_LEFT = "profile_left"
    PROFILE_RIGHT = "profile_right"


ANGLE_ORDER: tuple[Angle, ...] = (
    Angle.FRONT,
    Angle.THREE_QUARTER_LEFT,
    Angle.THREE_QUARTER_RIGHT,
    Angle.PROFILE_LEFT,
    Angle.PROFILE_RIGHT,
)


class Reason(StrEnum):
    """Named failure reasons. The web module maps each to plain-language retake copy."""

    NO_FACE = "no_face"
    ANGLE_NOT_CAPTURED = "angle_not_captured"
    TOO_BLURRY = "too_blurry"
    TOO_DARK = "too_dark"
    TOO_BRIGHT = "too_bright"
    UNEVEN_LIGHTING = "uneven_lighting"
    FACE_TOO_SMALL = "face_too_small"
    FACE_OCCLUDED = "face_occluded"
    NOT_NEUTRAL = "not_neutral"


@dataclass(frozen=True)
class FaceObservation:
    """What the analyzer adapter (MediaPipe) reports for one frame.

    Pose convention: yaw > 0 means the subject turned toward their own left.
    `face_crop` is the grayscale (H, W) or RGB (H, W, 3) crop of the face box.
    """

    frame_id: str
    yaw: float
    pitch: float
    roll: float
    face_height_px: int
    landmark_visibility: float
    face_crop: NDArray[np.generic]
    blendshapes: dict[str, float] = field(default_factory=dict)
