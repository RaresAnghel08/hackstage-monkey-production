import pytest
from fastapi.testclient import TestClient

from capture.api import create_app
from capture.service import CaptureService
from capture.storage import LocalStorage
from capture.verify import FictionalOnlyVerifier
from conftest import scripted_factory, write_video

TOKEN = "test-token-0123456789"
H = {"X-Internal-Token": TOKEN}


@pytest.fixture
def client(tmp_path):
    svc = CaptureService(
        analyzer_factory=scripted_factory([0, 37, -37, 85, -85, None, None, None, None, None]),
        storage=LocalStorage(tmp_path / "store"), verifier=FictionalOnlyVerifier(),
    )
    return TestClient(create_app(svc, TOKEN))


def test_requires_internal_token(client):
    assert client.post("/capture-sessions", json={}).status_code == 401
    assert client.get("/capture-sessions/x/report", headers={"X-Internal-Token": "wrong"}).status_code == 401


def test_refuses_weak_token(tmp_path):
    svc = CaptureService(analyzer_factory=scripted_factory(), storage=LocalStorage(tmp_path),
                         verifier=FictionalOnlyVerifier())
    with pytest.raises(ValueError):
        create_app(svc, "short")


def test_full_flow(client, tmp_path):
    r = client.post("/capture-sessions", headers=H,
                    json={"identity_kind": "fictional", "source": "guided_video"})
    assert r.status_code == 201
    sid, asset = r.json()["capture_session_id"], r.json()["asset_id"]

    assert client.post(f"/capture-sessions/{sid}/package", headers=H).status_code == 409

    clip = tmp_path / "clip.avi"
    write_video(clip, n_frames=40)
    with clip.open("rb") as f:
        r = client.post(f"/capture-sessions/{sid}/frames", headers=H,
                        files=[("files", ("clip.avi", f, "video/x-msvideo"))])
    assert r.status_code == 202 and r.json()["state"] == "ready_for_review"  # inline queue

    assert client.get(f"/capture-sessions/{sid}/report", headers=H).json()["complete"]
    pkg = client.post(f"/capture-sessions/{sid}/package", headers=H).json()
    assert pkg["version"] == 1
    got = client.get(f"/identity-packages/{asset}/versions/1", headers=H)
    assert got.status_code == 200 and got.json()["content_hash"] == pkg["content_hash"]


def test_error_mapping(client):
    r = client.post("/capture-sessions", headers=H,
                    json={"identity_kind": "real_creator", "source": "guided_video"})
    assert r.status_code == 403
    assert client.get("/capture-sessions/cap_missing/report", headers=H).status_code == 404
    r = client.post("/capture-sessions", headers=H,
                    json={"identity_kind": "fictional", "source": "guided_video", "asset_id": "bad"})
    assert r.status_code == 422
