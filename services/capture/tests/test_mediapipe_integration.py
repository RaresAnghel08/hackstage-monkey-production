"""Runs only when the real model is present (python -m capture.cli fetch-model)."""

import io
import json
import os
from pathlib import Path

import numpy as np
import pytest
from PIL import Image, ImageDraw, ImageFilter

from capture.domain import Angle, Frame
from capture.model import DEFAULT_MODEL_PATH

needs_model = pytest.mark.skipif(not DEFAULT_MODEL_PATH.is_file(), reason="model not downloaded")


@needs_model
def test_blank_frame_has_no_face():
    from capture.analyzer import MediaPipeFaceAnalyzer

    with MediaPipeFaceAnalyzer(DEFAULT_MODEL_PATH) as analyzer:
        assert analyzer.analyze(Frame("f0", np.full((480, 640, 3), 127, np.uint8))) is None


def drawn_face(shift: float) -> np.ndarray:
    """Crude drawn face (fictional, generated in code). `shift` moves features sideways."""
    W, H = 640, 640
    img = Image.new("RGB", (W, H), (70, 90, 110))
    d = ImageDraw.Draw(img)
    cx, cy = 320, 330
    d.ellipse([cx-150, cy-200, cx+150, cy+200], fill=(224, 182, 150))       # head
    d.ellipse([cx-170, cy-230, cx+170, cy-80], fill=(60, 40, 30))          # hair
    s = shift * 60
    for ex in (-65, 65):                                                    # eyes
        x = cx + ex + s * (0.6 if ex < 0 else 1.0)
        d.ellipse([x-28, cy-40, x+28, cy-12], fill=(250, 250, 250))
        d.ellipse([x-11, cy-37, x+11, cy-15], fill=(60, 40, 30))
        d.line([x-32, cy-62, x+32, cy-66], fill=(60, 40, 30), width=7)    # brows
    d.polygon([(cx+s*1.4, cy-5), (cx-18+s*1.2, cy+60), (cx+22+s*1.5, cy+60)], fill=(200, 150, 120))  # nose
    d.ellipse([cx-50+s, cy+95, cx+50+s, cy+125], fill=(170, 80, 80))       # mouth
    return np.asarray(img.filter(ImageFilter.GaussianBlur(2)), dtype=np.uint8)


@pytest.fixture(scope="module")
def analyzer():
    if not DEFAULT_MODEL_PATH.is_file():
        pytest.skip("model not downloaded")
    from capture.analyzer import MediaPipeFaceAnalyzer

    with MediaPipeFaceAnalyzer(DEFAULT_MODEL_PATH) as a:
        yield a


def test_yaw_sign_convention_on_drawn_face(analyzer):
    """Features shifted to the image right = subject turned to their own left = yaw > 0."""
    front = analyzer.analyze(Frame("front", drawn_face(0.0)))
    right = analyzer.analyze(Frame("turned", drawn_face(1.0)))
    mirrored = analyzer.analyze(Frame("mirror", drawn_face(1.0)[:, ::-1].copy()))
    assert front is not None and right is not None and mirrored is not None
    assert abs(front.yaw) < 10
    assert right.yaw > 10
    assert mirrored.yaw < -10


def test_normalization_levels_a_tilted_face(analyzer):
    from capture.normalize import normalize_reference

    tilted = np.asarray(Image.fromarray(drawn_face(0.0)).rotate(12, fillcolor=(70, 90, 110)))
    obs = analyzer.analyze(Frame("tilted", tilted))
    assert obs is not None and obs.face_box is not None
    assert obs.eye_roll_deg < -8  # counter-clockwise tilt: eye line rises to the image right
    ref = normalize_reference(tilted, obs.face_box, obs.eye_roll_deg, Angle.FRONT)
    with Image.open(io.BytesIO(ref.png)) as img:
        again = analyzer.analyze(Frame("leveled", np.asarray(img.convert("RGB"))))
    assert again is not None and abs(again.eye_roll_deg) < 3


GOLDEN = os.environ.get("CAPTURE_GOLDEN_DIR")


@needs_model
@pytest.mark.skipif(not GOLDEN, reason="set CAPTURE_GOLDEN_DIR to a folder of fictional clips")
def test_golden_clips(tmp_path):
    """Each clip <name>.mp4 has <name>.expected.json: {"angles": {"front": "accepted", ...}}.

    Use only fictional or explicitly consented clips, and keep them out of git.
    """
    from capture.app import build_service
    from capture.config import Settings

    clips = sorted(Path(GOLDEN).glob("*.mp4"))
    assert clips, "no clips found"
    for clip in clips:
        expected = json.loads(clip.with_suffix(".expected.json").read_text())
        svc = build_service(Settings(tmp_path, DEFAULT_MODEL_PATH, "", True, 8.0))
        s = svc.create_session("fictional", "guided_video")
        svc.analyze_video_file(s.id, clip, mirrored=expected.get("mirrored", False))
        got = {a["angle"]: a["status"] for a in svc.report(s.id)["angles"]}
        assert got == expected["angles"], clip.name
