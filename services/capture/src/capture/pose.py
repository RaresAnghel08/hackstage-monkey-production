"""Head pose from MediaPipe's facial transformation matrix (design.md §3.1).

MediaPipe's metric space is right-handed with x to the image right, y up and z toward the
camera; the canonical face looks along +z. We decompose R = Ry(yaw) · Rx(b) · Rz(roll).

Our convention: yaw > 0 means the subject turned toward their own left. Seen by an
unmirrored camera, the nose then points to the image right (+x), which is a positive
rotation about +y, so yaw = atan2(R[0,2], R[2,2]) needs no sign flip. Pitch > 0 means
chin up. The yaw sign is pinned against the real model by
tests/test_mediapipe_integration.py (drawn face, turned and mirrored); pitch is not, since the
angle bins are symmetric in pitch.
"""

import math

import numpy as np
from numpy.typing import ArrayLike


def euler_from_matrix(matrix: ArrayLike) -> tuple[float, float, float]:
    """Return (yaw, pitch, roll) in degrees from a 4x4 or 3x3 transform (scale ignored)."""
    m = np.asarray(matrix, dtype=np.float64)
    if m.shape not in {(4, 4), (3, 3)}:
        raise ValueError(f"expected 4x4 or 3x3 matrix, got {m.shape}")
    r = m[:3, :3].copy()
    norms = np.linalg.norm(r, axis=0)
    if np.any(norms == 0):
        raise ValueError("degenerate rotation matrix")
    r /= norms
    yaw = math.atan2(r[0, 2], r[2, 2])
    pitch = math.asin(float(np.clip(r[1, 2], -1.0, 1.0)))  # r[1,2] = -sin(b); b>0 = nose down
    roll = math.atan2(r[1, 0], r[1, 1])
    return math.degrees(yaw), math.degrees(pitch), math.degrees(roll)


def matrix_from_euler(yaw: float, pitch: float, roll: float) -> np.ndarray:
    """Inverse of euler_from_matrix (degrees in, 4x4 out). Used by tests and fixtures."""
    a, b, c = math.radians(yaw), -math.radians(pitch), math.radians(roll)
    ry = np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]])
    rx = np.array([[1, 0, 0], [0, math.cos(b), -math.sin(b)], [0, math.sin(b), math.cos(b)]])
    rz = np.array([[math.cos(c), -math.sin(c), 0], [math.sin(c), math.cos(c), 0], [0, 0, 1]])
    out = np.eye(4)
    out[:3, :3] = ry @ rx @ rz
    return out
