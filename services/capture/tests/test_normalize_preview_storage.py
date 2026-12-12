import io

import pytest
from PIL import Image

from capture.domain import ANGLE_ORDER, Angle
from capture.normalize import NormalizationError, normalize_reference
from capture.preview import make_turntable
from capture.storage import PACKAGES, RAW, LocalStorage, StorageError
from conftest import FACE_BOX, frame_rgb


def test_reference_is_square_png_without_metadata():
    ref = normalize_reference(frame_rgb(), FACE_BOX, eye_roll_deg=4.0, angle=Angle.FRONT)
    assert (ref.width, ref.height) == (1360, 1360)  # 400 * 1.7 = 680, upscaled 2x max
    with Image.open(io.BytesIO(ref.png)) as img:
        assert img.format == "PNG" and img.size == (1360, 1360)
        assert "exif" not in img.info and "icc_profile" not in img.info
    assert len(ref.sha256) == 64


def test_normalization_is_deterministic():
    a = normalize_reference(frame_rgb(), FACE_BOX, 0.0, Angle.FRONT)
    b = normalize_reference(frame_rgb(), FACE_BOX, 0.0, Angle.FRONT)
    assert a.sha256 == b.sha256


def test_small_face_cannot_make_a_reference():
    with pytest.raises(NormalizationError):
        normalize_reference(frame_rgb(), (10, 10, 60, 60), 0.0, Angle.FRONT)


def test_turntable_is_animated_webp():
    # Distinct images per angle: WebP merges identical consecutive frames.
    pngs = {}
    for i, a in enumerate(ANGLE_ORDER):
        rgb = (frame_rgb().astype(int) * (i + 2) // 7).astype("uint8")
        pngs[a] = normalize_reference(rgb, FACE_BOX, 0.0, a).png
    data = make_turntable(pngs, size=128)
    assert data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    with Image.open(io.BytesIO(data)) as img:
        assert img.n_frames == 8


def test_storage_round_trip_and_prefix_delete(tmp_path):
    s = LocalStorage(tmp_path)
    uri = s.put(RAW, "cap_1/selected/a.png", b"x")
    s.put(RAW, "cap_1/selected/b.png", b"y")
    assert s.get(uri) == b"x"
    assert s.delete_prefix(RAW, "cap_1") == 2
    with pytest.raises(KeyError):
        s.get(uri)
    assert s.put(PACKAGES, "ast_1/refs/h.png", b"z").startswith("local://identity-packages/")


@pytest.mark.parametrize("key", ["../escape", "/abs", "a/../../b", ""])
def test_storage_rejects_traversal(tmp_path, key):
    with pytest.raises(StorageError):
        LocalStorage(tmp_path).put(RAW, key, b"x")


def test_storage_rejects_unknown_bucket_and_oversized_stream(tmp_path):
    s = LocalStorage(tmp_path)
    with pytest.raises(StorageError):
        s.put("marketplace", "k", b"x")
    with pytest.raises(StorageError):
        s.put_stream(RAW, "big.bin", io.BytesIO(b"x" * 100), max_bytes=10)
