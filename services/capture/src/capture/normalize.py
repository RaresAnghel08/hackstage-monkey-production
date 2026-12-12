"""Turn a selected frame into a clean reference image (pipeline stage S6, design.md §3.5)."""

import hashlib
import io
import math
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray
from PIL import Image

from capture.domain import Angle

TARGET_SIZE = 2048
MIN_SIZE = 512  # contract minimum (identity-package.v1 schema)
MAX_UPSCALE = 2.0
MARGIN = 0.35  # extra space around the face box on each side, as a share of its long edge


class NormalizationError(Exception):
    """The frame cannot produce a reference that meets the contract."""


@dataclass(frozen=True)
class NormalizedReference:
    angle: Angle
    png: bytes
    sha256: str
    width: int
    height: int


def normalize_reference(
    rgb: NDArray[np.uint8],
    face_box: tuple[int, int, int, int],
    eye_roll_deg: float,
    angle: Angle,
) -> NormalizedReference:
    """Level the eyes, crop a square around the face, resize, encode PNG without metadata."""
    x, y, w, h = face_box
    if w <= 0 or h <= 0:
        raise NormalizationError("empty face box")
    cx, cy = x + w / 2, y + h / 2
    img = Image.fromarray(np.ascontiguousarray(rgb[:, :, :3], dtype=np.uint8), mode="RGB")
    if abs(eye_roll_deg) > 0.5:
        # PIL rotates counter-clockwise; a positive eye_roll means the line slopes down to the
        # image right, which a counter-clockwise turn of the same angle levels.
        img = img.rotate(eye_roll_deg, resample=Image.Resampling.BICUBIC, center=(cx, cy))

    side = max(w, h) * (1 + 2 * MARGIN)
    half = side / 2
    box = (
        math.floor(cx - half), math.floor(cy - half),
        math.ceil(cx + half), math.ceil(cy + half),
    )
    crop = img.crop(box)  # areas outside the frame are filled black
    out = int(min(TARGET_SIZE, crop.width * MAX_UPSCALE))
    if out < MIN_SIZE:
        raise NormalizationError(f"face too small for a {MIN_SIZE}px reference")
    crop = crop.resize((out, out), Image.Resampling.LANCZOS)

    buf = io.BytesIO()
    crop.save(buf, format="PNG")  # fresh image: no EXIF, ICC or text chunks are written
    png = buf.getvalue()
    return NormalizedReference(
        angle=angle, png=png, sha256=hashlib.sha256(png).hexdigest(), width=out, height=out
    )
