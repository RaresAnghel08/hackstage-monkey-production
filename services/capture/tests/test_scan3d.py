"""Full-head 3D scan (ADR capture-0008). The COLMAP/OpenMVS chain itself is not run here:
a fake runner stands in, so these tests cover frame selection, the job lifecycle, retention,
consent and the endpoints. tests/test_scan3d_tools.py runs the real tools when installed."""

import io
import time
from datetime import timedelta
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from test_service import T0, Clock

from capture.api import create_app
from capture.consent import REQUIRED_SCOPES, STATEMENT_VERSION, record_consent
from capture.devui import THREE_DIR
from capture.glb import write_glb
from capture.phone import PhoneLinks, create_phone_app
from capture.quality import sharpness, to_gray
from capture.scan3d import Scan3DManager, ScanError, Tools, select_frames
from capture.service import CaptureService
from capture.storage import LocalStorage
from capture.verify import FictionalOnlyVerifier
from conftest import box_blur, checkerboard

TOKEN = "test-token-0123456789"
DEV = {"X-Dev-UI": "1"}
TRIANGLE = write_glb([(0, 0, 0), (1, 0, 0), (0, 1, 0)], [0, 1, 2], generator="fake")


def fake_tools(root: Path) -> Path:
    (root / "colmap" / "bin").mkdir(parents=True)
    (root / "colmap" / "bin" / "colmap.exe").write_bytes(b"")
    (root / "openmvs").mkdir()
    (root / "openmvs" / "DensifyPointCloud.exe").write_bytes(b"")
    return root


def make(tmp_path, clock=None, runner=None, demo=False):
    clock = clock or Clock()
    svc = CaptureService(
        analyzer_factory=lambda mode: None, storage=LocalStorage(tmp_path / "store"),
        verifier=FictionalOnlyVerifier(), demo_consent_mode=demo, clock=clock,
    )
    seg = tmp_path / "seg.tflite"
    seg.write_bytes(b"model")
    calls = []

    def default_runner(clip, work, **kw):
        calls.append((Path(clip).read_bytes(), kw["mirrored"]))
        kw["job"].frames_used, kw["job"].images_registered = 70, 66
        return TRIANGLE

    mgr = Scan3DManager(svc, segmenter=seg, tools_root=fake_tools(tmp_path / "tools"), runner=runner or default_runner)
    return svc, mgr, calls, clock


def wait(mgr, sid, timeout=5.0):
    end = time.time() + timeout
    while time.time() < end:
        s = mgr.status(sid)
        if s and s["state"] in {"done", "failed"}:
            return s
        time.sleep(0.02)
    raise AssertionError("scan did not finish")


def scan_files(tmp_path):
    return [p for p in (tmp_path / "store").rglob("*") if p.is_file() and "scan3d" in p.as_posix()]


def test_select_frames_keeps_the_sharp_frame_of_each_slice(tmp_path):
    import cv2

    path = tmp_path / "clip.avi"
    sharp = np.repeat(checkerboard(size=480, square=8)[:, :, None], 3, 2).astype(np.uint8)
    soft = box_blur(sharp.astype(float), 6).astype(np.uint8)
    w = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"MJPG"), 30, (480, 480))
    for i in range(60):
        w.write(sharp if i % 3 == 1 else soft)
    w.release()
    frames = select_frames(path, count=20)
    assert len(frames) == 20
    soft_score = sharpness(to_gray(soft))
    # every pick is a sharp frame, never one of its blurred neighbours
    assert min(sharpness(to_gray(f)) for f in frames) > 3 * soft_score


def test_short_clip_is_refused(tmp_path):
    import cv2

    path = tmp_path / "short.avi"
    w = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"MJPG"), 30, (64, 64))
    for _ in range(5):
        w.write(np.zeros((64, 64, 3), np.uint8))
    w.release()
    with pytest.raises(ScanError, match="too short"):
        select_frames(path)


def test_tools_must_be_installed(tmp_path):
    with pytest.raises(ScanError, match="COLMAP or OpenMVS not found"):
        Tools.find(tmp_path)
    _svc, mgr, _, _ = make(tmp_path)
    assert mgr.missing() is None


def test_scan_stores_glb_and_deletes_the_clip(tmp_path):
    svc, mgr, calls, _ = make(tmp_path)
    s = svc.create_session("fictional", "guided_video")
    mgr.start(s.id, io.BytesIO(b"clip-bytes"), "scan.webm", mirrored=True)
    status = wait(mgr, s.id)
    assert status["state"] == "done" and status["has_model"] and status["images_registered"] == 66
    assert calls == [(b"clip-bytes", True)]
    assert mgr.model(s.id) == TRIANGLE
    assert [p.name for p in scan_files(tmp_path)] == [p.name for p in scan_files(tmp_path) if p.suffix == ".glb"]
    assert svc.outbox.of_type("scan3d.completed")


def test_failed_scan_reports_and_keeps_nothing(tmp_path):
    def broken(clip, work, **kw):
        raise ScanError("Only a few frames lined up.")

    svc, mgr, _, _ = make(tmp_path, runner=broken)
    s = svc.create_session("fictional", "guided_video")
    mgr.start(s.id, io.BytesIO(b"x"), "scan.mp4")
    status = wait(mgr, s.id)
    assert status["state"] == "failed" and "lined up" in status["message"]
    assert scan_files(tmp_path) == []
    with pytest.raises(KeyError):
        mgr.model(s.id)


def test_unsupported_clip_and_double_start(tmp_path):
    def slow(clip, work, **kw):
        time.sleep(0.3)
        return TRIANGLE

    svc, mgr, _, _ = make(tmp_path, runner=slow)
    s = svc.create_session("fictional", "guided_video")
    with pytest.raises(ScanError, match="Unsupported"):
        mgr.start(s.id, io.BytesIO(b"x"), "scan.exe")
    mgr.start(s.id, io.BytesIO(b"x"), "scan.webm")
    with pytest.raises(ScanError, match="already running"):
        mgr.start(s.id, io.BytesIO(b"x"), "scan.webm")
    wait(mgr, s.id)


def consent(clock, hours=24):
    return record_consent(subject_label="Test", statement_version=STATEMENT_VERSION, accepted=True,
                          scopes=set(REQUIRED_SCOPES), organizer_exception_ref="self-test", now=clock(),
                          expires_at=T0 + timedelta(hours=hours))


def test_consent_ending_during_the_scan_keeps_no_model(tmp_path):
    clock = Clock()

    def expires_midway(clip, work, **kw):
        clock.now = T0 + timedelta(hours=3)
        return TRIANGLE

    svc, mgr, _, _ = make(tmp_path, clock=clock, runner=expires_midway, demo=True)
    s = svc.create_session("real_creator", "guided_video", consent=consent(clock, hours=2))
    mgr.start(s.id, io.BytesIO(b"x"), "scan.webm")
    status = wait(mgr, s.id)
    assert status["state"] == "failed" and "Consent ended" in status["message"]
    assert scan_files(tmp_path) == []


def test_withdrawal_erases_the_model(tmp_path):
    clock = Clock()
    svc, mgr, _, _ = make(tmp_path, clock=clock, demo=True)
    s = svc.create_session("real_creator", "guided_video", consent=consent(clock))
    mgr.start(s.id, io.BytesIO(b"x"), "scan.webm")
    wait(mgr, s.id)
    assert scan_files(tmp_path)
    erased = svc.withdraw_consent(s.asset_id)
    mgr.forget(erased)
    assert scan_files(tmp_path) == [] and mgr.status(s.id) is None


def test_dev_ui_and_phone_endpoints(tmp_path):
    svc, mgr, _, _ = make(tmp_path)
    desk = TestClient(create_app(svc, TOKEN, dev_ui=True, scan3d=mgr))
    assert desk.get("/dev/api/scan3d/available", headers=DEV).json() == {"available": True, "reason": None}
    s = svc.create_session("fictional", "guided_video")
    assert desk.get(f"/dev/api/sessions/{s.id}/scan3d", headers=DEV).json() == {"state": "none"}
    r = desk.post(f"/dev/api/sessions/{s.id}/scan3d", headers=DEV, files=[("files", ("scan.webm", b"x", "video/webm"))])
    assert r.status_code == 202
    wait(mgr, s.id)
    assert desk.get(f"/dev/api/sessions/{s.id}/scan3d/model.glb", headers=DEV).content == TRIANGLE

    links = PhoneLinks()
    token, _ = links.create(s.id, svc.now())
    mobile = TestClient(create_phone_app(svc, links, mgr))
    assert mobile.get(f"/p/{token}/api/scan3d", headers={"X-Phone-UI": "1"}).json()["state"] == "done"
    r = mobile.post(f"/p/{token}/api/scan3d", headers={"X-Phone-UI": "1"},
                    files=[("files", ("scan.mp4", b"y", "video/mp4"))])
    assert r.status_code == 202
    wait(mgr, s.id)


@pytest.mark.skipif(not THREE_DIR.is_dir(), reason="apps/web dependencies not installed")
def test_viewer_library_is_served_without_escaping_its_folder(tmp_path):
    svc, mgr, _, _ = make(tmp_path)
    desk = TestClient(create_app(svc, TOKEN, dev_ui=True, scan3d=mgr))
    ok = desk.get("/dev/vendor/three/build/three.module.js")
    assert ok.status_code == 200 and ok.headers["content-type"].startswith("text/javascript")
    assert desk.get("/dev/vendor/three/../../package.json").status_code in {403, 404}
    assert desk.get("/dev/vendor/three/package.json").status_code == 404


def _glb(doc: dict, binary: bytes) -> bytes:
    import json
    import struct

    js = json.dumps(doc).encode()
    js += b" " * (-len(js) % 4)
    binary += b"\0" * (-len(binary) % 4)
    total = 12 + 8 + len(js) + 8 + len(binary)
    return (struct.pack("<4sII", b"glTF", 2, total) + struct.pack("<I4s", len(js), b"JSON") + js
            + struct.pack("<I4s", len(binary), b"BIN\0") + binary)


def test_external_texture_is_embedded_into_the_glb(tmp_path):
    import json
    import struct

    from capture.glb import validate_glb
    from capture.scan3d import embed_external_images

    tex = b"\x89PNG fake texture bytes"
    (tmp_path / "head_0.png").write_bytes(tex)
    doc = json.loads(TRIANGLE[20 : 20 + struct.unpack_from("<I", TRIANGLE, 12)[0]])
    bin_len = struct.unpack_from("<I", TRIANGLE, 20 + struct.unpack_from("<I", TRIANGLE, 12)[0])[0]
    binary = TRIANGLE[-bin_len:]
    doc["images"] = [{"name": "head_0", "uri": "head_0.png"}]
    out = embed_external_images(_glb(doc, binary), tmp_path)
    validate_glb(out)
    jl = struct.unpack_from("<I", out, 12)[0]
    new = json.loads(out[20 : 20 + jl])
    img = new["images"][0]
    assert "uri" not in img and img["mimeType"] == "image/png"
    view = new["bufferViews"][img["bufferView"]]
    start = 20 + jl + 8 + view["byteOffset"]
    assert out[start : start + view["byteLength"]] == tex


def test_texture_outside_the_work_folder_is_refused(tmp_path):
    import json
    import struct

    from capture.scan3d import embed_external_images

    doc = json.loads(TRIANGLE[20 : 20 + struct.unpack_from("<I", TRIANGLE, 12)[0]])
    doc["images"] = [{"uri": "../secret.png"}]
    (tmp_path.parent / "secret.png").write_bytes(b"x")
    with pytest.raises(ScanError):
        embed_external_images(_glb(doc, b""), tmp_path)
