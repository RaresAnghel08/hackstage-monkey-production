"""Locate and fetch the MediaPipe models (Apache-2.0, published by Google).

- Face Landmarker: pose and landmarks for every capture.
- Selfie multiclass segmenter: hair / face-skin masks for the 3D scan (ADR capture-0008).
"""

import urllib.request
from pathlib import Path

MODEL_URL = (
    "https://storage.googleapis.com/mediapipe-models/face_landmarker/"
    "face_landmarker/float16/1/face_landmarker.task"
)
DEFAULT_MODEL_PATH = Path(__file__).resolve().parents[2] / "models" / "face_landmarker.task"
MIN_MODEL_BYTES = 1_000_000


def fetch_model(dest: Path = DEFAULT_MODEL_PATH, url: str = MODEL_URL) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(".part")
    with urllib.request.urlopen(url, timeout=60) as resp, tmp.open("wb") as out:
        while chunk := resp.read(1 << 20):
            out.write(chunk)
    if tmp.stat().st_size < MIN_MODEL_BYTES:
        tmp.unlink()
        raise RuntimeError("downloaded model is unexpectedly small")
    tmp.replace(dest)
    return dest


SEGMENTER_URL = (
    "https://storage.googleapis.com/mediapipe-models/image_segmenter/"
    "selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite"
)
SEGMENTER_PATH = DEFAULT_MODEL_PATH.parent / "selfie_multiclass_256x256.tflite"


def fetch_segmenter(dest: Path = SEGMENTER_PATH) -> Path:
    return fetch_model(dest, SEGMENTER_URL)
