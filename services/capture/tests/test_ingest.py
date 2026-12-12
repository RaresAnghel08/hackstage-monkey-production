import io

import numpy as np
import pytest
from PIL import Image

from capture.ingest import IngestError, load_photo, sample_video
from conftest import write_video


def test_samples_video_at_target_fps(tmp_path):
    path = tmp_path / "clip.avi"
    write_video(path, n_frames=60, fps=30)
    frames = list(sample_video(path, target_fps=8))
    assert len(frames) == 15  # every 4th frame
    stamps = [f.timestamp_ms for f in frames]
    assert stamps == sorted(stamps) and stamps[1] - stamps[0] == pytest.approx(133, abs=1)
    assert frames[0].rgb.shape == (480, 640, 3) and frames[0].rgb.dtype == np.uint8


def test_mirrored_video_is_flipped_back(tmp_path):
    path = tmp_path / "clip.avi"
    write_video(path, n_frames=4)
    a = next(iter(sample_video(path)))
    b = next(iter(sample_video(path, mirrored=True)))
    assert np.array_equal(a.rgb[:, ::-1], b.rgb)


def test_max_frames_caps_output(tmp_path):
    path = tmp_path / "clip.avi"
    write_video(path, n_frames=60)
    assert len(list(sample_video(path, target_fps=30, max_frames=5))) == 5


def test_unreadable_video_raises(tmp_path):
    bad = tmp_path / "bad.mp4"
    bad.write_bytes(b"not a video")
    with pytest.raises(IngestError):
        list(sample_video(bad))


def test_photo_exif_orientation_applied_and_metadata_dropped():
    img = Image.new("RGB", (40, 20), (200, 10, 10))
    exif = img.getexif()
    exif[0x0112] = 6  # rotate 90 degrees clockwise to display
    buf = io.BytesIO()
    img.save(buf, format="JPEG", exif=exif.tobytes())
    frame = load_photo(buf.getvalue(), "p0")
    assert frame.rgb.shape == (40, 20, 3)


def test_bad_photo_raises():
    with pytest.raises(IngestError):
        load_photo(b"garbage", "p0")
