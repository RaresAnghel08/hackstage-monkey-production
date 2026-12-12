from collections.abc import Callable, Sequence

import numpy as np
import pytest

from capture.domain import FaceObservation, Frame
from capture.quality import to_gray

FACE_BOX = (170, 40, 300, 400)  # x, y, w, h inside a 640x480 frame


def checkerboard(size: int = 256, square: int = 8, low: float = 60, high: float = 190) -> np.ndarray:
    idx = np.arange(size) // square
    board = (idx[:, None] + idx[None, :]) % 2
    return np.where(board == 1, high, low).astype(np.float64)


def box_blur(img: np.ndarray, radius: int = 6) -> np.ndarray:
    out = img.copy()
    for axis in (0, 1):
        acc = np.zeros_like(out)
        for shift in range(-radius, radius + 1):
            acc += np.roll(out, shift, axis=axis)
        out = acc / (2 * radius + 1)
    return out


def observation(**overrides) -> FaceObservation:
    defaults = {
        "frame_id": "f0",
        "yaw": 0.0,
        "pitch": 0.0,
        "roll": 0.0,
        "face_height_px": 800,
        "landmark_visibility": 0.95,
        "face_crop": checkerboard(),
        "blendshapes": {},
    }
    defaults.update(overrides)
    return FaceObservation(**defaults)


def frame_rgb(width: int = 640, height: int = 480) -> np.ndarray:
    """A sharp, evenly lit synthetic frame: no real face, only a textured test pattern."""
    board = checkerboard(size=max(width, height), square=6)[:height, :width]
    return np.repeat(board[:, :, None], 3, axis=2).astype(np.uint8)


def write_video(path, n_frames: int = 60, fps: float = 30.0) -> None:
    import cv2

    h, w = 480, 640
    writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"MJPG"), fps, (w, h))
    assert writer.isOpened()
    base = frame_rgb(w, h)
    for _ in range(n_frames):
        writer.write(cv2.cvtColor(base, cv2.COLOR_RGB2BGR))
    writer.release()


class ScriptedAnalyzer:
    """Stands in for MediaPipe: yaw comes from a script, the crop from the real frame."""

    def __init__(self, yaws: Sequence[float | None], fail_at: int | None = None) -> None:
        self._yaws = list(yaws)
        self._i = 0
        self._fail_at = fail_at
        self.closed = False

    def analyze(self, frame: Frame) -> FaceObservation | None:
        i = self._i
        self._i += 1
        if self._fail_at is not None and i == self._fail_at:
            raise RuntimeError("analyzer crashed")
        yaw = self._yaws[i] if i < len(self._yaws) else None
        if yaw is None:
            return None
        x, y, w, h = FACE_BOX
        crop = to_gray(frame.rgb[y:y + h, x:x + w])
        return FaceObservation(
            frame_id=frame.frame_id, yaw=yaw, pitch=0.0, roll=0.0, face_height_px=h,
            landmark_visibility=1.0, face_crop=crop, face_box=FACE_BOX, eye_roll_deg=0.0,
        )

    def close(self) -> None:
        self.closed = True


def scripted_factory(*scripts: Sequence[float | None]) -> Callable[[str], ScriptedAnalyzer]:
    queue = list(scripts)

    def factory(mode: str) -> ScriptedAnalyzer:
        return ScriptedAnalyzer(queue.pop(0))

    return factory


@pytest.fixture
def make_obs():
    return observation
