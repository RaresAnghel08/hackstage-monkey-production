"""Postgres repositories, outbox and migrations (ADR capture-0005, test plan J1, R1, W1).

Runs when CAPTURE_TEST_DATABASE_URL points to a server where the user may create databases,
for example postgresql://postgres@127.0.0.1:5432/postgres. Each test gets a fresh database.
"""

import os
import time
import uuid
from datetime import timedelta

import psycopg
import pytest
from psycopg import errors
from test_consent import consent
from test_service import ALL, LEFT_HALF, RIGHT_HALF, T0, Clock, png_bytes, raw_files, write_video

from capture.consent import ConsentError
from capture.package import PackageIntegrityError
from capture.postgres import (
    PostgresDatabase,
    PostgresJobQueue,
    PostgresOutbox,
    PostgresPackageStore,
    PostgresSessionRepository,
)
from capture.service import CaptureService
from capture.session import InvalidTransition, SessionState
from capture.storage import LocalStorage
from capture.verify import FictionalOnlyVerifier
from conftest import ScriptedAnalyzer, scripted_factory

ADMIN_URL = os.environ.get("CAPTURE_TEST_DATABASE_URL")
pytestmark = [
    pytest.mark.postgres,
    pytest.mark.skipif(not ADMIN_URL, reason="CAPTURE_TEST_DATABASE_URL is not set"),
]
LST = "lst_01JF0000000000000000000000"


@pytest.fixture
def db_url():
    assert ADMIN_URL is not None
    name = f"capture_test_{uuid.uuid4().hex[:12]}"
    with psycopg.connect(ADMIN_URL, autocommit=True) as admin:
        admin.execute(f'CREATE DATABASE "{name}"')
    url = psycopg.conninfo.make_conninfo(ADMIN_URL, dbname=name)
    yield url
    with psycopg.connect(ADMIN_URL, autocommit=True) as admin:
        admin.execute(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')


@pytest.fixture
def db(db_url):
    database = PostgresDatabase(db_url, max_size=4)
    database.migrate()
    yield database
    database.close()


def pg_service(db, tmp_path, *scripts, clock=None, analyzer_factory=None, **kw):
    return CaptureService(
        analyzer_factory=analyzer_factory or scripted_factory(*scripts),
        storage=LocalStorage(tmp_path / "store"),
        verifier=FictionalOnlyVerifier(),
        db=db,
        packages=PostgresPackageStore(db),
        sessions=PostgresSessionRepository(db),
        outbox=PostgresOutbox(db),
        jobs=PostgresJobQueue(db),
        clock=clock or Clock(),
        **kw,
    )


@pytest.fixture
def clip(tmp_path):
    path = tmp_path / "clip.avi"
    write_video(path, n_frames=40)
    return path


def test_migrations_are_idempotent(db_url):
    database = PostgresDatabase(db_url)
    try:
        assert database.migrate() == [
            "0001_identity_private.sql", "0002_outbox_feed.sql", "0003_jobs.sql"
        ]
        assert database.migrate() == []
    finally:
        database.close()


def test_session_survives_a_restart_and_retake_keeps_accepted_angles(db, tmp_path, clip):
    svc = pg_service(db, tmp_path, LEFT_HALF)
    s = svc.create_session("fictional", "guided_video")
    svc.analyze_video_file(s.id, clip)

    # A new process: fresh service objects, same database and storage.
    svc2 = pg_service(db, tmp_path, RIGHT_HALF)
    loaded = svc2.sessions.get(s.id)
    assert loaded.state is SessionState.NEEDS_RETAKE
    assert sorted(loaded.selected) == ["front", "profile_left", "three_quarter_left"]
    assert loaded.report is not None and loaded.report.stats.frames == 10
    assert [str(a) for a in loaded.report.retake_angles()] == [
        "three_quarter_right", "profile_right"
    ]

    svc2.analyze_video_file(s.id, clip)
    report = svc2.report(s.id)
    assert report["state"] == "ready_for_review" and report["attempts"] == 2
    assert len(raw_files(tmp_path)) == 5
    assert len(svc2.outbox.of_type("capture.session.completed")) == 1


def test_package_versions_and_bindings(db, tmp_path):
    svc = pg_service(db, tmp_path, ALL, ALL)
    s1 = svc.create_session("fictional", "generated")
    svc.analyze_photos(s1.id, [png_bytes()] * 5)
    pkg = svc.build_package(s1.id)
    assert pkg["version"] == 1 and pkg["permitted_uses_ref"] is None
    assert svc.build_package(s1.id) == pkg  # idempotent (P1)
    assert svc.sessions.get(s1.id).state is SessionState.PACKAGED

    s2 = svc.create_session("fictional", "generated", asset_id=s1.asset_id)
    svc.analyze_photos(s2.id, [png_bytes()] * 5)
    assert svc.build_package(s2.id)["version"] == 2
    assert svc.packages.get(s1.asset_id, 1) == pkg  # v1 unchanged (P2)
    assert [e.payload["version"] for e in svc.outbox.of_type(
        "identity.package.version_created")] == [1, 2]

    svc.packages.bind_listing(s1.asset_id, LST)
    svc.packages.bind_provider_handle(s1.asset_id, 2, "higgsfield_soul_id", "h2")
    v1, v2 = svc.packages.get(s1.asset_id, 1), svc.packages.get(s1.asset_id, 2)
    assert v1["permitted_uses_ref"] == v2["permitted_uses_ref"] == LST
    assert v1["provider_handles"] == {} and v2["provider_handles"] == {"higgsfield_soul_id": "h2"}
    assert v2["content_hash"] == svc.packages.latest_core(s1.asset_id)["content_hash"]
    with pytest.raises(KeyError):
        svc.packages.bind_provider_handle(s1.asset_id, 3, "higgsfield_soul_id", "h3")

    assert svc.handle_creator_withdrawn(s1.asset_id) == 2
    v2 = svc.packages.get(s1.asset_id, 2)
    assert v2["permitted_uses_ref"] is None and v2["provider_handles"] == {}
    assert raw_files(tmp_path) == []


def test_database_refuses_edits_and_gaps(db, tmp_path):
    svc = pg_service(db, tmp_path, ALL)
    s = svc.create_session("fictional", "generated")
    svc.analyze_photos(s.id, [png_bytes()] * 5)
    core = svc.packages.latest_core(svc.build_package(s.id)["asset_id"])
    assert core is not None

    with pytest.raises(PackageIntegrityError):
        svc.packages.insert(core)  # same version again
    with pytest.raises(PackageIntegrityError):
        svc.packages.insert({**core, "version": 3})  # gap
    with db.connection() as conn, pytest.raises(errors.CheckViolation, match="immutable"):
        conn.execute(
            "UPDATE identity_private.package_versions SET core = core || '{\"x\": 1}'"
        )


def test_failed_event_rolls_back_the_package(db, tmp_path, monkeypatch):
    svc = pg_service(db, tmp_path, ALL)
    s = svc.create_session("fictional", "generated")
    svc.analyze_photos(s.id, [png_bytes()] * 5)

    def boom(*args, **kwargs):
        raise RuntimeError("outbox unavailable")

    monkeypatch.setattr(svc.outbox, "emit", boom)
    with pytest.raises(RuntimeError):
        svc.build_package(s.id)
    assert svc.packages.latest_core(s.asset_id) is None
    assert svc.sessions.get(s.id).state is SessionState.READY_FOR_REVIEW

    monkeypatch.undo()
    assert svc.build_package(s.id)["version"] == 1


def test_analyzer_crash_restores_state(db, tmp_path, clip):
    svc = pg_service(
        db, tmp_path, analyzer_factory=lambda mode: ScriptedAnalyzer(ALL, fail_at=2)
    )
    s = svc.create_session("fictional", "guided_video")
    with pytest.raises(RuntimeError):
        svc.analyze_video_file(s.id, clip)
    loaded = svc.sessions.get(s.id)
    assert loaded.state is SessionState.CREATED and loaded.selected == {}
    assert raw_files(tmp_path) == []


def test_consent_is_stored_and_withdrawal_erases_everything(db, tmp_path):
    clock = Clock()
    svc = pg_service(db, tmp_path, ALL, clock=clock, demo_consent_mode=True)
    c = consent(clock)
    s = svc.create_session("real_creator", "multi_angle_photos", consent=c)
    svc.analyze_photos(s.id, [png_bytes()] * 5)
    pkg = svc.build_package(s.id)
    assert pkg["identity_kind"] == "real_creator"
    loaded = svc.sessions.get(s.id).consent
    assert loaded is not None and loaded.scopes == c.scopes and loaded.expires_at == c.expires_at
    assert svc.asset_status(s.asset_id)["usable_for_generation"]

    clock.now = T0 + timedelta(hours=1)
    assert svc.withdraw_consent(s.asset_id) == [s.id]
    assert svc.sessions.get(s.id).consent.withdrawn_at == clock.now
    with pytest.raises(KeyError):
        svc.packages.get(s.asset_id, 1)
    assert raw_files(tmp_path) == []
    types = [e.type for e in PostgresOutbox(db).pending()]
    assert types == ["consent.recorded", "capture.session.completed",
                     "identity.package.version_created", "consent.withdrawn",
                     "identity.asset.erased"]


def test_withdrawal_during_analysis_wins(db, tmp_path):
    clock = Clock()
    holder: dict[str, CaptureService] = {}

    class WithdrawingAnalyzer(ScriptedAnalyzer):
        def analyze(self, frame):
            if self._i == 1:
                holder["svc"].withdraw_consent(holder["asset"])
            return super().analyze(frame)

    svc = pg_service(
        db, tmp_path, clock=clock, demo_consent_mode=True,
        analyzer_factory=lambda mode: WithdrawingAnalyzer(ALL),
    )
    s = svc.create_session("real_creator", "multi_angle_photos", consent=consent(clock))
    holder.update(svc=svc, asset=s.asset_id)
    with pytest.raises(InvalidTransition):
        svc.analyze_photos(s.id, [png_bytes()] * 5)
    assert svc.sessions.get(s.id).state is SessionState.PURGED
    assert raw_files(tmp_path) == []


def test_purge_expires_consent_and_old_raw_frames(db, tmp_path):
    clock = Clock()
    svc = pg_service(db, tmp_path, ALL, ALL, clock=clock, demo_consent_mode=True)
    real = svc.create_session("real_creator", "multi_angle_photos", consent=consent(clock))
    svc.analyze_photos(real.id, [png_bytes()] * 5)
    svc.build_package(real.id)
    fic = svc.create_session("fictional", "generated")
    svc.analyze_photos(fic.id, [png_bytes()] * 5)
    svc.build_package(fic.id)

    assert svc.purge(T0 + timedelta(hours=1)) == []
    assert sorted(svc.purge(T0 + timedelta(days=8))) == sorted([real.id, fic.id])
    assert svc.sessions.get(real.id).purge_reason == "consent_expired"
    assert svc.sessions.get(fic.id).purge_reason == "retention"
    assert svc.packages.get(fic.asset_id, 1)["version"] == 1  # C2 survives retention
    assert svc.sessions.not_purged() == []
    with pytest.raises(KeyError):
        svc.packages.get(real.asset_id, 1)  # expired consent erases the asset


def test_relay_delivers_in_order_and_retries(db, tmp_path):
    outbox = PostgresOutbox(db)
    for i in range(3):
        outbox.emit("test.event", {"i": i}, T0)
    seen: list[int] = []
    down = [True]

    def flaky(event):
        if event.payload["i"] == 1 and down:
            down.clear()  # fail once, then recover
            seen.append(-1)
            raise ConnectionError("consumer down")
        seen.append(event.payload["i"])

    assert outbox.relay(flaky) == 1  # stops at the failure to keep order
    assert [e.payload["i"] for e in outbox.pending()] == [1, 2]
    assert outbox.relay(flaky) == 2
    assert outbox.pending() == [] and seen == [0, -1, 1, 2]
    with db.connection() as conn:
        row = conn.execute(
            "SELECT attempts, last_error FROM identity_private.outbox WHERE payload->>'i' = '1'"
        ).fetchone()
    assert row == {"attempts": 2, "last_error": None}


def test_consent_expiring_during_analysis_restores_state(db, tmp_path):
    clock = Clock()

    class SlowAnalyzer(ScriptedAnalyzer):
        def analyze(self, frame):
            clock.now = T0 + timedelta(hours=25)  # consent (24 h) runs out mid-analysis
            return super().analyze(frame)

    svc = pg_service(
        db, tmp_path, clock=clock, demo_consent_mode=True,
        analyzer_factory=lambda mode: SlowAnalyzer(ALL),
    )
    s = svc.create_session("real_creator", "multi_angle_photos", consent=consent(clock))
    with pytest.raises(ConsentError):
        svc.analyze_photos(s.id, [png_bytes()] * 5)
    assert svc.sessions.get(s.id).state is SessionState.CREATED
    assert svc.purge() == [s.id]  # and the purge erases the expired asset
    assert raw_files(tmp_path) == []


def visible(outbox, count, after=0, timeout=15.0):
    """The feed hides rows newer than the oldest running transaction in the whole cluster,
    so another test run on the same server can delay (never drop) events: wait for them."""
    deadline = time.monotonic() + timeout
    while True:
        events = outbox.after(after, 100)
        if len(events) >= count or time.monotonic() > deadline:
            return events
        time.sleep(0.05)


def test_feed_reads_committed_events_in_order(db, db_url):
    outbox = PostgresOutbox(db)
    stream = outbox.stream_id()
    assert stream.startswith("pg:")
    outbox.emit("test.event", {"i": 0}, T0)

    # An open transaction holding an earlier seq hides every later row until it commits.
    with psycopg.connect(db_url, autocommit=False) as other:
        other.execute(
            "INSERT INTO identity_private.outbox (event_id, type, occurred_at, payload)"
            " VALUES ('slow', 'test.event', now(), '{\"i\": 1}')"
        )
        outbox.emit("test.event", {"i": 2}, T0)
        assert [e.payload["i"] for e in outbox.after(0, 10)] in ([], [0])
        other.commit()

    events = visible(outbox, 3)
    assert [e.payload["i"] for e in events] == [0, 1, 2]
    assert [e.seq for e in events] == sorted(e.seq for e in events)
    assert [e.payload["i"] for e in outbox.after(events[0].seq, 1)] == [1]
    assert outbox.after(events[-1].seq, 10) == []
    assert outbox.stream_id() == stream
    # The push relay's bookkeeping does not affect the feed.
    outbox.relay(lambda e: None)
    assert len(visible(outbox, 3)) == 3


def test_feed_endpoint_on_postgres(db, tmp_path):
    from fastapi.testclient import TestClient

    from capture.api import create_app

    svc = pg_service(db, tmp_path, ALL)
    s = svc.create_session("fictional", "generated")
    svc.analyze_photos(s.id, [png_bytes()] * 5)
    svc.build_package(s.id)
    svc.erase_asset(s.asset_id, "test")
    expected = len(visible(svc.outbox, 5))
    token = "test-token-0123456789"
    page = TestClient(create_app(svc, token)).get(
        "/events?after=0", headers={"X-Internal-Token": token}
    ).json()
    assert len(page["events"]) == expected
    assert [e["type"] for e in page["events"]][-1] == "identity.asset.erased"
    assert page["next_after"] == page["events"][-1]["seq"]
