"""Outbox pull feed: GET /events (architecture.md §7.2, ADR capture-0005)."""

from fastapi.testclient import TestClient
from test_service import ALL, Clock, png_bytes

from capture.api import create_app
from capture.events import Outbox
from capture.service import CaptureService
from capture.storage import LocalStorage
from capture.verify import FictionalOnlyVerifier
from conftest import scripted_factory

TOKEN = "test-token-0123456789"
H = {"X-Internal-Token": TOKEN}


def test_in_memory_outbox_numbers_events_and_pages():
    box = Outbox()
    for i in range(5):
        box.emit("t", {"i": i})
    assert [e.seq for e in box.events] == [1, 2, 3, 4, 5]
    assert [e.seq for e in box.after(0, 2)] == [1, 2]
    assert [e.seq for e in box.after(3, 10)] == [4, 5]
    assert box.after(5, 10) == []
    assert box.stream_id().startswith("mem:") and box.stream_id() != Outbox().stream_id()


def test_feed_requires_token_and_bounds_limit(tmp_path):
    svc = CaptureService(analyzer_factory=scripted_factory(), storage=LocalStorage(tmp_path),
                         verifier=FictionalOnlyVerifier())
    client = TestClient(create_app(svc, TOKEN))
    assert client.get("/events").status_code == 401
    assert client.get("/events?limit=501", headers=H).status_code == 422
    assert client.get("/events?after=-1", headers=H).status_code == 422
    empty = client.get("/events?after=7", headers=H).json()
    assert empty["events"] == [] and empty["next_after"] == 7


def test_feed_pages_through_erasure_events(tmp_path):
    svc = CaptureService(analyzer_factory=scripted_factory(ALL), storage=LocalStorage(tmp_path),
                         verifier=FictionalOnlyVerifier(), clock=Clock())
    client = TestClient(create_app(svc, TOKEN))
    s = svc.create_session("fictional", "generated")
    svc.analyze_photos(s.id, [png_bytes()] * 5)
    svc.build_package(s.id)
    svc.erase_asset(s.asset_id, "test")

    first = client.get("/events?limit=2", headers=H).json()
    assert [e["type"] for e in first["events"]] == [
        "capture.session.completed", "identity.package.version_created"
    ]
    assert first["next_after"] == 2
    rest = client.get(f"/events?after={first['next_after']}", headers=H).json()
    assert rest["stream_id"] == first["stream_id"]
    erased = rest["events"][0]
    assert erased["type"] == "identity.asset.erased" and erased["seq"] == 3
    assert erased["payload"] == {"asset_id": s.asset_id, "reason": "test"}
    assert set(erased) == {"seq", "event_id", "type", "occurred_at", "payload"}
