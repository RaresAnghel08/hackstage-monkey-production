"""Versioned quality thresholds (ADR capture-0003). Initial values; calibrate in alpha."""

from dataclasses import dataclass


@dataclass(frozen=True)
class Thresholds:
    version: str = "capture-thresholds/v2"
    min_sharpness: float = 100.0  # variance of Laplacian on 0-255 grayscale face crop
    min_mean_luma: float = 70.0
    max_mean_luma: float = 190.0
    max_clipped_fraction: float = 0.05  # share of pixels <= 5 or >= 250, at either end
    min_lighting_ratio: float = 0.6  # darker half / brighter half, front and 3/4 only
    # v2: 400 rejected 3/4 views from a laptop webcam; references need only ~150 px
    # (normalize.py upscales at most 2x to a 512 px minimum), so 260 keeps margin.
    min_face_height_px: int = 260
    min_landmark_visibility: float = 0.8
    max_expression: float = 0.3  # jawOpen, mouthSmileLeft, mouthSmileRight blendshapes


DEFAULT_THRESHOLDS = Thresholds()
