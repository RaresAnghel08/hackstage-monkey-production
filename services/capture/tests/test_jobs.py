"""Job table with leases (ADR-0003, test plan J1): in memory and in Postgres."""

import os
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from test_consent import consent
from test_postgres import db, db_url, pg_service  # noqa: F401 - shared fixtures
from test_service import ALL, T0, Clock, png_bytes, raw_files

from capture.api import create_app
from capture.jobs import ANALYZE, CANCELLED, LEASE_EXPIRED, JobState
from capture.maintenance import JobWorker
from capture.service import CaptureService
from capture.session import SessionState
from capture.storage import LocalStorage
from capture.verify import FictionalOnlyVerifier
from conftest import ScriptedAnalyzer

TOKEN = "test-token-0123456789"
H = {"X-Internal-Token": TOKEN}
LEASE = timedelta(minutes=5)
HASH = "a" * 64
PG = os.environ.get("CAPTURE_TEST_DATABASE_URL")
needs_pg = pytest.mark.skipif(not PG, reason="CAPTURE_TEST_DATABASE_URL is not set")


def analyzers(*plans):
    """Factory yielding one analyzer per attempt; a plan is a yaw script or an int crash index."""
    queue = list(plans)

    def factory(mode):
        plan = queue.pop(0) if len(queue) > 1 else queue[0]
        if isinstance(plan, int):
            return ScriptedAnalyzer(ALL, fail_at=plan)
        return ScriptedAnalyzer(plan)

    return factory


def memory_service(tmp_path, factory, clock, **kw):
    return CaptureService(
        analyzer_factory=factory, storage=LocalStorage(tmp_path / "store"),
        verifier=FictionalOnlyVerifier(), clock=clock, **kw,
    )


@pytest.fixture(params=["memory", pytest.param("postgres", marks=needs_pg)])
def make(request, tmp_path):
    """make(factory, **kw) -> a service on the in-memory or the Postgres job queue."""
    clock = Clock()
    database = request.getfixturevalue("db") if request.param == "postgres" else None

    def build(factory=None, **kw):
        factory = factory or analyzers(ALL)
        if database is None:
            return memory_service(tmp_path, factory, clock, **kw)
        return pg_service(database, tmp_path, clock=clock, analyzer_factory=factory, **kw)

    return build


@pytest.fixture
def make_pg(request, tmp_path):
    if not PG:
        pytest.skip("CAPTURE_TEST_DATABASE_URL is not set")
    database = request.getfixturevalue("db")
    clock = Clock()

    def build(factory=None, **kw):
        svc = pg_service(database, tmp_path, clock=clock,
                         analyzer_factory=factory or analyzers(ALL), **kw)
        return svc, clock

    return build


def uploads(tmp_path):
    return [p for p in raw_files(tmp_path) if "uploads" in p.parts]


# ---- the queue itself ----------------------------------------------------------------


def test_enqueue_is_idempotent_and_requeues_finished_jobs(make):
    svc = make()
    q = svc.jobs
    s = svc.create_session("fictional", "generated")
    j1, created = q.enqueue(s.id, ANALYZE, HASH, {"n": 1}, T0)
    assert created and j1.state is JobState.QUEUED and j1.attempts == 0
    j2, created = q.enqueue(s.id, ANALYZE, HASH, {"n": 2}, T0)
    assert not created and j2.id == j1.id and j2.payload == {"n": 1}
    assert q.find(s.id, ANALYZE, HASH).id == j1.id

    assert q.claim(T0, LEASE).id == j1.id
    assert q.succeed(j1.id, T0).state is JobState.SUCCEEDED
    j3, created = q.enqueue(s.id, ANALYZE, HASH, {"n": 3}, T0 + timedelta(seconds=1))
    assert created and j3.id == j1.id and j3.state is JobState.QUEUED
    assert j3.attempts == 0 and j3.payload == {"n": 3}


def test_leases_expire_and_exhausted_jobs_are_not_claimed(make):
    svc = make()
    q = svc.jobs
    s = svc.create_session("fictional", "generated")
    job, _ = q.enqueue(s.id, ANALYZE, HASH, {}, T0)
    first = q.claim(T0, LEASE)
    assert first.attempts == 1 and first.lease_until == T0 + LEASE
    assert q.claim(T0 + timedelta(minutes=1), LEASE) is None  # lease held
    second = q.claim(T0 + timedelta(minutes=6), LEASE)  # the worker died: resume
    assert second.id == job.id and second.attempts == 2
    third = q.claim(T0 + timedelta(minutes=12), LEASE)
    assert third.attempts == 3
    late = T0 + timedelta(minutes=18)
    assert q.claim(late, LEASE) is None  # no attempts left
    assert [j.id for j in q.expired_exhausted(late)] == [job.id]
    assert q.mark_failed(job.id, LEASE_EXPIRED, late).state is JobState.FAILED
    assert q.expired_exhausted(late) == []


def test_fail_retries_after_backoff_then_fails_for_good(make):
    svc = make()
    q = svc.jobs
    s = svc.create_session("fictional", "generated")
    job, _ = q.enqueue(s.id, ANALYZE, HASH, {}, T0, max_attempts=2)
    q.claim(T0, LEASE)
    retry = q.fail(job.id, "RuntimeError", T0, T0 + timedelta(seconds=10))
    assert retry.state is JobState.QUEUED and retry.last_error == "RuntimeError"
    assert q.claim(T0, LEASE) is None  # not due yet
    assert q.claim(T0, LEASE, job_id=job.id).attempts == 2  # by id ignores the due time
    final = q.fail(job.id, "RuntimeError", T0, T0 + timedelta(seconds=20))
    assert final.state is JobState.FAILED and final.lease_until is None
    assert q.fail(job.id, "RuntimeError", T0, None) is None  # no longer running
    assert q.latest(s.id, ANALYZE).summary() == {
        "job_id": job.id, "stage": "analyze", "state": "failed", "attempts": 2,
        "max_attempts": 2, "error": "RuntimeError"}


# ---- the service on top of it --------------------------------------------------------


def test_transient_failure_is_retried(make, tmp_path):
    svc = make(analyzers(2, ALL))  # first attempt crashes on the third frame
    s = svc.create_session("fictional", "generated")
    report = svc.analyze_photos(s.id, [png_bytes()] * 5)
    assert report.complete
    rep = svc.report(s.id)
    assert rep["state"] == "ready_for_review" and rep["attempts"] == 1
    assert rep["analysis"]["state"] == "succeeded" and rep["analysis"]["attempts"] == 2
    assert len(raw_files(tmp_path)) == 5 and uploads(tmp_path) == []


def test_permanent_failure_restores_state_and_deletes_upload(make, tmp_path):
    svc = make(analyzers(1))
    s = svc.create_session("fictional", "generated")
    with pytest.raises(RuntimeError):
        svc.analyze_photos(s.id, [png_bytes()] * 5)
    rep = svc.report(s.id)
    assert rep["state"] == "created"
    assert rep["analysis"] | {"job_id": None} == {
        "job_id": None, "stage": "analyze", "state": "failed", "attempts": 3,
        "max_attempts": 3, "error": "RuntimeError"}
    assert raw_files(tmp_path) == []


def test_bad_file_fails_at_once(make, tmp_path):
    from capture.ingest import IngestError

    svc = make()
    s = svc.create_session("fictional", "generated")
    with pytest.raises(IngestError):
        svc.analyze_photos(s.id, [b"not an image"])
    assert svc.report(s.id)["analysis"]["attempts"] == 1  # permanent: no retry
    assert svc.sessions.get(s.id).state is SessionState.CREATED
    assert raw_files(tmp_path) == []


def test_withdrawal_cancels_queued_job(make, tmp_path):
    clock = Clock()
    svc = make(demo_consent_mode=True)
    s = svc.create_session("real_creator", "multi_angle_photos", consent=consent(clock))
    job = svc.submit_photos(s.id, [png_bytes()] * 5)
    assert svc.sessions.get(s.id).state is SessionState.ANALYZING
    svc.withdraw_consent(s.asset_id)
    cancelled = svc.jobs.get(job.id)
    assert cancelled.state is JobState.FAILED and cancelled.last_error == CANCELLED
    assert svc.run_next_job() is False
    assert raw_files(tmp_path) == []


# ---- Postgres: asynchronous API, crashes, dead workers -------------------------------


def test_api_returns_202_and_the_worker_finishes(make_pg, tmp_path):
    svc, _ = make_pg()
    client = TestClient(create_app(svc, TOKEN))
    sid = client.post("/capture-sessions", headers=H,
                      json={"identity_kind": "fictional", "source": "generated"}
                      ).json()["capture_session_id"]
    files = [("files", (f"p{i}.png", png_bytes(), "image/png")) for i in range(5)]
    r = client.post(f"/capture-sessions/{sid}/frames", headers=H, files=files)
    assert r.status_code == 202
    assert r.json()["state"] == "analyzing" and r.json()["analysis"]["state"] == "queued"
    assert len(uploads(tmp_path)) == 5

    again = client.post(f"/capture-sessions/{sid}/frames", headers=H, files=files)
    assert again.json()["analysis"]["job_id"] == r.json()["analysis"]["job_id"]  # pending dup
    assert len(uploads(tmp_path)) == 5

    assert JobWorker(svc, 1).run_available() == 1
    rep = client.get(f"/capture-sessions/{sid}/report", headers=H).json()
    assert rep["state"] == "ready_for_review" and rep["analysis"]["state"] == "succeeded"
    assert uploads(tmp_path) == [] and len(raw_files(tmp_path)) == 5
    assert client.post(f"/capture-sessions/{sid}/package", headers=H).json()["version"] == 1


class SimulatedCrash(BaseException):
    """The process dies: no exception handler records anything."""


def test_crash_mid_job_resumes_without_duplicate_frames_or_events(make_pg, tmp_path, monkeypatch):
    svc, clock = make_pg()
    s = svc.create_session("fictional", "generated")
    job = svc.submit_photos(s.id, [png_bytes()] * 5)

    def die(*args, **kwargs):
        raise SimulatedCrash

    monkeypatch.setattr(svc.outbox, "emit", die)  # after the frames are written, before commit
    with pytest.raises(SimulatedCrash):
        svc.run_next_job()
    monkeypatch.undo()
    assert svc.jobs.get(job.id).state is JobState.RUNNING
    assert len(raw_files(tmp_path)) == 10  # 5 uploads + 5 frames the dead run wrote

    assert svc.run_next_job() is False  # the lease still holds
    clock.now = T0 + timedelta(minutes=6)
    assert svc.run_next_job() is True
    assert svc.jobs.get(job.id).attempts == 2
    loaded = svc.sessions.get(s.id)
    assert loaded.state is SessionState.READY_FOR_REVIEW and loaded.attempts == 1
    assert len(raw_files(tmp_path)) == 5 and uploads(tmp_path) == []  # overwritten, not added
    assert len(svc.outbox.of_type("capture.session.completed")) == 1


def test_dead_worker_on_last_attempt_is_reaped(make_pg, tmp_path):
    svc, clock = make_pg()
    s = svc.create_session("fictional", "generated")
    job = svc.submit_photos(s.id, [png_bytes()] * 5)
    for minute in (0, 6, 12):  # three workers claim it and die
        assert svc.jobs.claim(T0 + timedelta(minutes=minute), LEASE).id == job.id
    clock.now = T0 + timedelta(minutes=18)
    assert svc.run_next_job() is False
    reaped = svc.jobs.get(job.id)
    assert reaped.state is JobState.FAILED and reaped.last_error == LEASE_EXPIRED
    assert svc.sessions.get(s.id).state is SessionState.CREATED
    assert raw_files(tmp_path) == []


def test_upload_for_a_busy_session_is_refused_and_not_kept(make_pg, tmp_path):
    from capture.session import InvalidTransition

    svc, _ = make_pg()
    s = svc.create_session("fictional", "generated")
    svc.submit_photos(s.id, [png_bytes()] * 5)
    with pytest.raises(InvalidTransition):
        svc.submit_photos(s.id, [png_bytes()] * 4)  # different input while analyzing
    assert len(uploads(tmp_path)) == 5


def test_job_worker_survives_errors():
    class Broken:
        def run_next_job(self):
            raise RuntimeError("database down")

    class TwoJobs:
        def __init__(self):
            self.left = 2

        def run_next_job(self):
            self.left -= 1
            return self.left >= 0

    assert JobWorker(Broken(), 1).run_available() == 0
    assert JobWorker(TwoJobs(), 1).run_available() == 2
    with pytest.raises(ValueError):
        JobWorker(TwoJobs(), 0)
