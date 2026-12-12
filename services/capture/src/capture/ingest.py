"""Decode capture uploads into RGB frames (pipeline stage S1).

Frames must be unmirrored so the yaw convention holds. Browsers mirror the selfie preview
with CSS only; recorded getUserMedia frames are not mirrored. If a client does send mirrored
media, pass mirrored=True and we flip it back here, before any analysis.
"""

import io
import math
from collections.abc import Iterator
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

from capture.domain import Frame

DEFAULT_TARGET_FPS = 8.0
MAX_FRAMES = 600  # ~75 s at 8 fps; longer clips are cut, not rejected
MAX_PHOTO_PIXELS = 50_000_000


class IngestError(Exception):
    """The upload could not be decoded."""


def sample_video(
    path: str | Path,
    target_fps: float = DEFAULT_TARGET_FPS,
    mirrored: bool = False,
    max_frames: int = MAX_FRAMES,
) -> Iterator[Frame]:
    """Yield frames sampled at about `target_fps`, with timestamps in milliseconds."""
    import cv2

    cap = cv2.VideoCapture(str(path))
    if not cap.isOpened():
        raise IngestError(f"cannot open video {Path(path).name}")
    try:
        src_fps = cap.get(cv2.CAP_PROP_FPS)
        if not src_fps or math.isnan(src_fps) or src_fps <= 0 or src_fps > 240:
            src_fps = 30.0  # 0/NaN from some containers; 1000 from browser WebM timebases
        step = max(1, round(src_fps / target_fps))
        index = emitted = 0
        while emitted < max_frames:
            ok, bgr = cap.read()
            if not ok:
                break
            if index % step == 0:
                rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
                if mirrored:
                    rgb = rgb[:, ::-1]
                yield Frame(
                    frame_id=f"f{index:05d}",
                    rgb=np.ascontiguousarray(rgb, dtype=np.uint8),
                    timestamp_ms=round(index * 1000.0 / src_fps),
                )
                emitted += 1
            index += 1
        if emitted == 0:
            raise IngestError("video contains no decodable frames")
    finally:
        cap.release()


def load_photo(data: bytes, frame_id: str, mirrored: bool = False) -> Frame:
    """Decode a photo, apply its EXIF orientation, drop all metadata, return RGB."""
    Image.MAX_IMAGE_PIXELS = MAX_PHOTO_PIXELS
    try:
        with Image.open(io.BytesIO(data)) as img:
            upright = ImageOps.exif_transpose(img) or img
            rgb = np.asarray(upright.convert("RGB"), dtype=np.uint8)
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as e:
        raise IngestError(f"cannot decode photo {frame_id}") from e
    if mirrored:
        rgb = rgb[:, ::-1]
    return Frame(frame_id=frame_id, rgb=np.ascontiguousarray(rgb), timestamp_ms=None)
