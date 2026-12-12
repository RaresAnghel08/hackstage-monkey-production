"""Runs only when the real model is present (python -m capture.cli fetch-model)."""

import json
import os
from pathlib import Path

import numpy as np
import pytest

from capture.domain import Frame
from capture.model import DEFAULT_MODEL_PATH

needs_model = pytest.mark.skipif(not DEFAULT_MODEL_PATH.is_file(), reason="model not downloaded")


@needs_model
def test_blank_frame_has_no_face():
    from capture.analyzer import MediaPipeFaceAnalyzer

    with MediaPipeFaceAnalyzer(DEFAULT_MODEL_PATH) as analyzer:
        assert analyzer.analyze(Frame("f0", np.full((480, 640, 3), 127, np.uint8))) is None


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
