from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from test_service import ALL, T0, Clock, png_bytes, scripted_factory

from capture.api import create_app
from capture.consent import REQUIRED_SCOPES, STATEMENT_VERSION
from capture.service import CaptureService
from capture.storage import LocalStorage
from capture.verify import FictionalOnlyVerifier
from conftest import write_video

TOKEN = "test-token-0123456789"
H = {"X-Internal-Token": TOKEN}
DEV = {"X-Dev-UI": "1"}


def make(tmp_path, clock, *scripts):
    svc = CaptureService(
        analyzer_factory=scripted_factory(*scripts), storage=LocalStorage(tmp_path / "store"),
        verifier=FictionalOnlyVerifier(), demo_consent_mode=True, clock=clock,
    )
    return svc, TestClient(create_app(svc, TOKEN, dev_ui=True))


def consent_body():
    return {"identity_kind": "real_creator", "source": "guided_video", "consent": {
        "subject_label": "Test Rares", "statement_version": STATEMENT_VERSION, "accepted": True,
        "scopes": sorted(REQUIRED_SCOPES), "organizer_exception_ref": "test propriu"}}


def test_dev_ui_serves_page_and_guards_api(tmp_path):
    _, client = make(tmp_path, Clock())
    page = client.get("/dev/")
    assert page.status_code == 200 and "Retrage acordul" in page.text
    assert client.get("/dev/api/config").status_code == 403  # missing X-Dev-UI
    assert client.get("/dev/api/config", headers={**DEV, "Host": "evil.example"}).status_code == 403
    cfg = client.get("/dev/api/config", headers=DEV).json()
    assert cfg["demo_consent_mode"] is True


def test_dev_ui_full_self_test_flow(tmp_path):
    clock = Clock()
    _svc, client = make(tmp_path, clock, [0, 37, -37, 85, -85, None, None, None, None, None])
    s = client.post("/dev/api/sessions", headers=DEV, json=consent_body()).json()
    clip = tmp_path / "capture.webm"
    write_video(clip.with_suffix(".avi"), n_frames=40)
    with clip.with_suffix(".avi").open("rb") as f:
        rep = client.post(f"/dev/api/sessions/{s['capture_session_id']}/frames", headers=DEV,
                          files=[("files", ("capture.avi", f, "video/x-msvideo"))]).json()
    assert rep["complete"] and rep["consent"]["subject_label"] == "Test Rares"
    pkg = client.post(f"/dev/api/sessions/{s['capture_session_id']}/package", headers=DEV).json()
    base = f"/dev/api/packages/{pkg['asset_id']}/{pkg['version']}"
    assert client.get(f"{base}/preview.webp", headers=DEV).headers["content-type"] == "image/webp"
    assert client.get(f"{base}/refs/front.png", headers=DEV).content[:4] == b"\x89PNG"

    erased = client.post(f"/dev/api/assets/{pkg['asset_id']}/withdraw", headers=DEV).json()
    assert len(erased["erased_sessions"]) == 1
    assert client.get(f"{base}/refs/front.png", headers=DEV).status_code == 404


def test_generation_endpoints_follow_consent(tmp_path):
    clock = Clock()
    svc, client = make(tmp_path, clock, ALL)
    s = svc.create_session("fictional", "generated")
    svc.analyze_photos(s.id, [png_bytes()] * 5)
    svc.build_package(s.id)
    st = client.get(f"/identity-assets/{s.asset_id}/status", headers=H).json()
    assert st["usable_for_generation"] and st["identity_kind"] == "fictional"
    ref = client.get(f"/identity-packages/{s.asset_id}/versions/1/references/front", headers=H)
    assert ref.status_code == 200 and ref.content[:4] == b"\x89PNG"
    assert client.get(f"/identity-assets/{s.asset_id}/status").status_code == 401


def test_reference_refused_after_consent_expires(tmp_path):
    clock = Clock()
    svc, client = make(tmp_path, clock, ALL)
    r = client.post("/capture-sessions", headers=H, json=consent_body()).json()
    svc.analyze_photos(r["capture_session_id"], [png_bytes()] * 5)
    svc.build_package(r["capture_session_id"])
    asset = r["asset_id"]
    url = f"/identity-packages/{asset}/versions/1/references/front"
    assert client.get(url, headers=H).status_code == 200
    clock.now = T0 + timedelta(hours=25)
    assert client.get(f"/identity-assets/{asset}/status", headers=H).json()["usable_for_generation"] is False
    assert client.get(url, headers=H).status_code == 403


@pytest.mark.parametrize("fps", [0.0, 1000.0])
def test_browser_webm_fps_quirks(tmp_path, monkeypatch, fps):
    import cv2

    from capture.ingest import sample_video

    path = tmp_path / "clip.avi"
    write_video(path, n_frames=30)
    real = cv2.VideoCapture

    class Quirky:
        def __init__(self, p):
            self._c = real(p)

        def get(self, prop):
            return fps if prop == cv2.CAP_PROP_FPS else self._c.get(prop)

        def __getattr__(self, name):
            return getattr(self._c, name)

    monkeypatch.setattr(cv2, "VideoCapture", Quirky)
    assert len(list(sample_video(path, target_fps=8))) == 8  # treated as 30 fps, every 4th
