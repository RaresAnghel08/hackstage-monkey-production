"""Face analyzer: MediaPipe Face Landmarker → FaceObservation (pipeline stage S2).

`observation_from_result` is pure and unit-tested with fake results. `MediaPipeFaceAnalyzer`
wraps the real model; mediapipe is imported lazily so the rest of the package works without it.
"""

import math
from collections.abc import Sequence
from pathlib import Path
from types import TracebackType
from typing import Any, Literal, Protocol, Self

import numpy as np

from capture.domain import FaceObservation, Frame
from capture.pose import euler_from_matrix

Mode = Literal["image", "video"]

# MediaPipe face mesh indices: outer corners of the subject's right and left eye.
RIGHT_EYE_OUTER = 33
LEFT_EYE_OUTER = 263
CROP_MARGIN = 0.15


class FaceAnalyzer(Protocol):
    def analyze(self, frame: Frame) -> FaceObservation | None: ...

    def close(self) -> None: ...


def _crop_gray(rgb: np.ndarray, box: tuple[int, int, int, int]) -> np.ndarray:
    x, y, w, h = box
    mx, my = int(w * CROP_MARGIN), int(h * CROP_MARGIN)
    H, W = rgb.shape[:2]
    x0, y0 = max(0, x - mx), max(0, y - my)
    x1, y1 = min(W, x + w + mx), min(H, y + h + my)
    crop = rgb[y0:y1, x0:x1, :3].astype(np.float64)
    gray: np.ndarray = crop @ np.array([0.299, 0.587, 0.114])
    out: np.ndarray = np.clip(gray, 0, 255).astype(np.uint8)
    return out


def observation_from_result(result: Any, frame: Frame) -> FaceObservation | None:
    """Convert a FaceLandmarkerResult for one frame. Returns None when no usable face."""
    faces: Sequence[Any] = getattr(result, "face_landmarks", None) or []
    matrices: Sequence[Any] = getattr(result, "facial_transformation_matrixes", None) or []
    if not faces or not matrices:
        return None
    landmarks = faces[0]
    H, W = frame.rgb.shape[:2]
    xs = np.array([lm.x for lm in landmarks], dtype=np.float64)
    ys = np.array([lm.y for lm in landmarks], dtype=np.float64)
    inside = float(np.mean((xs >= 0) & (xs <= 1) & (ys >= 0) & (ys <= 1)))

    x0 = int(np.clip(xs.min(), 0, 1) * W)
    x1 = int(np.clip(xs.max(), 0, 1) * W)
    y0 = int(np.clip(ys.min(), 0, 1) * H)
    y1 = int(np.clip(ys.max(), 0, 1) * H)
    if x1 - x0 < 2 or y1 - y0 < 2:
        return None
    box = (x0, y0, x1 - x0, y1 - y0)

    eye_roll = 0.0
    if len(landmarks) > LEFT_EYE_OUTER:
        r, left = landmarks[RIGHT_EYE_OUTER], landmarks[LEFT_EYE_OUTER]
        eye_roll = math.degrees(math.atan2((left.y - r.y) * H, (left.x - r.x) * W))

    blend: dict[str, float] = {}
    shapes: Sequence[Any] = getattr(result, "face_blendshapes", None) or []
    if shapes:
        blend = {c.category_name: float(c.score) for c in shapes[0]}

    yaw, pitch, roll = euler_from_matrix(matrices[0])
    return FaceObservation(
        frame_id=frame.frame_id,
        yaw=yaw,
        pitch=pitch,
        roll=roll,
        face_height_px=box[3],
        landmark_visibility=inside,
        face_crop=_crop_gray(frame.rgb, box),
        blendshapes=blend,
        face_box=box,
        eye_roll_deg=eye_roll,
    )


class MediaPipeFaceAnalyzer:
    """Runs MediaPipe Face Landmarker. Use mode="video" for clips (needs timestamps)."""

    def __init__(self, model_path: str | Path, mode: Mode = "image") -> None:
        path = Path(model_path)
        if not path.is_file():
            raise FileNotFoundError(
                f"Face Landmarker model not found at {path}. Run: python -m capture.cli fetch-model"
            )
        import mediapipe as mp
        from mediapipe.tasks import python as mp_python
        from mediapipe.tasks.python import vision

        self._mp = mp
        self._mode = mode
        running = vision.RunningMode.VIDEO if mode == "video" else vision.RunningMode.IMAGE
        options = vision.FaceLandmarkerOptions(
            base_options=mp_python.BaseOptions(model_asset_path=str(path)),
            running_mode=running,
            num_faces=1,
            output_face_blendshapes=True,
            output_facial_transformation_matrixes=True,
            # Lower than MediaPipe's 0.5 defaults so a face turning toward profile stays
            # tracked; the quality checks still reject bad frames.
            min_face_detection_confidence=0.3,
            min_face_presence_confidence=0.3,
            min_tracking_confidence=0.3,
        )
        self._landmarker = vision.FaceLandmarker.create_from_options(options)
        self._last_ts = -1

    def analyze(self, frame: Frame) -> FaceObservation | None:
        rgb = np.ascontiguousarray(frame.rgb[:, :, :3], dtype=np.uint8)
        image = self._mp.Image(image_format=self._mp.ImageFormat.SRGB, data=rgb)
        if self._mode == "video":
            ts = frame.timestamp_ms if frame.timestamp_ms is not None else self._last_ts + 1
            ts = max(ts, self._last_ts + 1)  # MediaPipe requires strictly increasing timestamps
            self._last_ts = ts
            result = self._landmarker.detect_for_video(image, ts)
        else:
            result = self._landmarker.detect(image)
        return observation_from_result(result, frame)

    def close(self) -> None:
        self._landmarker.close()

    def __enter__(self) -> Self:
        return self

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        tb: TracebackType | None,
    ) -> None:
        self.close()
