import numpy as np
import pytest

from capture.types import FaceObservation


def checkerboard(size: int = 256, square: int = 8, low: float = 60, high: float = 190) -> np.ndarray:
    idx = (np.arange(size) // square)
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


@pytest.fixture
def make_obs():
    return observation
