import math
from types import SimpleNamespace

import numpy as np
import pytest

from capture.analyzer import observation_from_result
from capture.domain import Frame
from capture.pose import matrix_from_euler

H, W = 480, 640


def landmarks(x0=0.25, x1=0.75, y0=0.25, y1=0.75, n=478):
    rng = np.random.default_rng(0)
    pts = [SimpleNamespace(x=float(rng.uniform(x0, x1)), y=float(rng.uniform(y0, y1)), z=0.0)
           for _ in range(n)]
    pts[0], pts[1] = SimpleNamespace(x=x0, y=y0, z=0), SimpleNamespace(x=x1, y=y1, z=0)
    pts[33] = SimpleNamespace(x=0.40, y=0.40, z=0)
    pts[263] = SimpleNamespace(x=0.60, y=0.43, z=0)
    return pts


def result(lms=None, matrix=None, shapes=None):
    return SimpleNamespace(
        face_landmarks=[lms] if lms is not None else [],
        facial_transformation_matrixes=[matrix] if matrix is not None else [],
        face_blendshapes=[shapes] if shapes is not None else [],
    )


def frame():
    return Frame("f1", np.full((H, W, 3), 128, dtype=np.uint8), 0)


def test_converts_landmarker_result():
    shapes = [SimpleNamespace(category_name="jawOpen", score=0.1),
              SimpleNamespace(category_name="mouthSmileLeft", score=0.4)]
    obs = observation_from_result(result(landmarks(), matrix_from_euler(30, 5, -3), shapes), frame())
    assert obs is not None
    assert (obs.yaw, obs.pitch, obs.roll) == pytest.approx((30, 5, -3))
    assert obs.face_box == (160, 120, 320, 240)
    assert obs.face_height_px == 240
    assert obs.face_crop.dtype == np.uint8 and obs.face_crop.ndim == 2
    assert obs.blendshapes == {"jawOpen": 0.1, "mouthSmileLeft": 0.4}
    assert obs.landmark_visibility == 1.0
    assert obs.eye_roll_deg == pytest.approx(math.degrees(math.atan2(0.03 * H, 0.2 * W)))


def test_landmarks_outside_frame_lower_visibility():
    lms = landmarks(x0=0.8, x1=1.3)
    obs = observation_from_result(result(lms, np.eye(4)), frame())
    assert obs is not None and obs.landmark_visibility < 0.6


def test_no_face_or_no_matrix_returns_none():
    assert observation_from_result(result(), frame()) is None
    assert observation_from_result(result(landmarks(), None), frame()) is None
