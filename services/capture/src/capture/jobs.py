"""Job table with leases (ADR-0003, design.md §2).

A job is one pipeline stage for one session, keyed by `(capture_session_id, stage,
input_hash)`, so enqueueing the same input twice returns the same job. Workers claim a job
with a lease; a crashed worker's lease expires and another worker resumes the same,
idempotent stage. `last_error` holds an exception class name only, never a message or any
personal data.

`InMemoryJobQueue` is `inline`: the service runs a job as soon as it is enqueued, in the
caller's thread (unit tests, CLI, self-test). `capture.postgres.PostgresJobQueue` is not:
the background `JobWorker` (maintenance.py) runs its jobs.
"""

import threading
import uuid
from dataclasses import dataclass, replace
from datetime import datetime, timedelta
from enum import StrEnum
from typing import Any, Protocol

ANALYZE = "analyze"
STAGES = frozenset({ANALYZE})
DEFAULT_MAX_ATTEMPTS = 3
CANCELLED = "Cancelled"
LEASE_EXPIRED = "LeaseExpired"


class JobState(StrEnum):
    QUEUED = "queued"
    RUNNING = "running"
    SUCCEEDED = "succeeded"
    FAILED = "failed"


TERMINAL = frozenset({JobState.SUCCEEDED, JobState.FAILED})


@dataclass(frozen=True)
class Job:
    id: str
    capture_session_id: str
    stage: str
    input_hash: str
    payload: dict[str, Any]
    state: JobState
    attempts: int
    max_attempts: int
    run_after: datetime
    lease_until: datetime | None
    last_error: str | None
    created_at: datetime
    updated_at: datetime

    def summary(self) -> dict[str, Any]:
        """What the report shows about the job: no payload, no storage URIs."""
        return {"job_id": self.id, "stage": self.stage, "state": str(self.state),
                "attempts": self.attempts, "max_attempts": self.max_attempts,
                "error": self.last_error}


class JobQueue(Protocol):
    @property
    def inline(self) -> bool: ...

    def find(self, session_id: str, stage: str, input_hash: str) -> Job | None: ...

    def enqueue(
        self, session_id: str, stage: str, input_hash: str, payload: dict[str, Any],
        now: datetime, max_attempts: int = DEFAULT_MAX_ATTEMPTS,
    ) -> tuple[Job, bool]:
        """Insert the job, or return the pending one for the key (created = False).

        A finished job (succeeded or failed) with the same key is reset and queued again with
        the new payload, keeping its id: a retake may resend the same file.
        """
        ...

    def claim(self, now: datetime, lease: timedelta, job_id: str | None = None) -> Job | None:
        """Lease the next runnable job (queued and due, or running with an expired lease and
        attempts left), counting one attempt. With `job_id`, only that job, due or not."""
        ...

    def succeed(self, job_id: str, now: datetime) -> Job | None: ...

    def fail(
        self, job_id: str, error: str, now: datetime, retry_at: datetime | None
    ) -> Job | None:
        """Record a failed attempt of a running job. `retry_at=None`, or no attempts left,
        fails it for good; otherwise it is queued again. None if it was no longer running."""
        ...

    def expired_exhausted(self, now: datetime) -> list[Job]:
        """Running jobs whose lease expired with no attempts left (their worker died)."""
        ...

    def mark_failed(self, job_id: str, error: str, now: datetime) -> Job | None:
        """Fail a queued or running job for good (lease reaped, or the session was purged)."""
        ...

    def cancel_for_session(self, session_id: str, now: datetime) -> list[Job]: ...

    def get(self, job_id: str) -> Job: ...

    def latest(self, session_id: str, stage: str) -> Job | None: ...


def new_job_id() -> str:
    return uuid.uuid4().hex


class InMemoryJobQueue:
    def __init__(self) -> None:
        self._jobs: dict[str, Job] = {}
        self._lock = threading.Lock()

    @property
    def inline(self) -> bool:
        return True

    def find(self, session_id: str, stage: str, input_hash: str) -> Job | None:
        with self._lock:
            return self._find(session_id, stage, input_hash)

    def _find(self, session_id: str, stage: str, input_hash: str) -> Job | None:
        for j in self._jobs.values():
            if (j.capture_session_id, j.stage, j.input_hash) == (session_id, stage, input_hash):
                return j
        return None

    def enqueue(
        self, session_id: str, stage: str, input_hash: str, payload: dict[str, Any],
        now: datetime, max_attempts: int = DEFAULT_MAX_ATTEMPTS,
    ) -> tuple[Job, bool]:
        if stage not in STAGES:
            raise ValueError(f"unknown stage {stage!r}")
        with self._lock:
            existing = self._find(session_id, stage, input_hash)
            if existing is not None and existing.state not in TERMINAL:
                return existing, False
            if existing is not None:
                job = replace(existing, payload=dict(payload), state=JobState.QUEUED, attempts=0,
                              max_attempts=max_attempts, run_after=now, lease_until=None,
                              last_error=None, updated_at=now)
            else:
                job = Job(id=new_job_id(), capture_session_id=session_id, stage=stage,
                          input_hash=input_hash, payload=dict(payload), state=JobState.QUEUED,
                          attempts=0, max_attempts=max_attempts, run_after=now,
                          lease_until=None, last_error=None, created_at=now, updated_at=now)
            self._jobs[job.id] = job
            return job, True

    def claim(self, now: datetime, lease: timedelta, job_id: str | None = None) -> Job | None:
        with self._lock:
            candidates = [self._jobs[job_id]] if job_id in self._jobs else []
            if job_id is None:
                candidates = sorted(self._jobs.values(), key=lambda j: (j.run_after, j.created_at))
            for j in candidates:
                if _claimable(j, now, ignore_due=job_id is not None):
                    claimed = replace(j, state=JobState.RUNNING, attempts=j.attempts + 1,
                                      lease_until=now + lease, updated_at=now)
                    self._jobs[j.id] = claimed
                    return claimed
            return None

    def succeed(self, job_id: str, now: datetime) -> Job | None:
        with self._lock:
            j = self._jobs.get(job_id)
            if j is None or j.state != JobState.RUNNING:
                return None
            done = replace(j, state=JobState.SUCCEEDED, lease_until=None, last_error=None,
                           updated_at=now)
            self._jobs[job_id] = done
            return done

    def fail(
        self, job_id: str, error: str, now: datetime, retry_at: datetime | None
    ) -> Job | None:
        with self._lock:
            j = self._jobs.get(job_id)
            if j is None or j.state != JobState.RUNNING:
                return None
            final = retry_at is None or j.attempts >= j.max_attempts
            out = replace(j, state=JobState.FAILED if final else JobState.QUEUED,
                          run_after=j.run_after if retry_at is None else retry_at,
                          lease_until=None, last_error=error, updated_at=now)
            self._jobs[job_id] = out
            return out

    def expired_exhausted(self, now: datetime) -> list[Job]:
        with self._lock:
            return [j for j in self._jobs.values()
                    if j.state == JobState.RUNNING and j.lease_until is not None
                    and j.lease_until <= now and j.attempts >= j.max_attempts]

    def mark_failed(self, job_id: str, error: str, now: datetime) -> Job | None:
        with self._lock:
            j = self._jobs.get(job_id)
            if j is None or j.state in TERMINAL:
                return None
            out = replace(j, state=JobState.FAILED, lease_until=None, last_error=error,
                          updated_at=now)
            self._jobs[job_id] = out
            return out

    def cancel_for_session(self, session_id: str, now: datetime) -> list[Job]:
        ids = [j.id for j in list(self._jobs.values())
               if j.capture_session_id == session_id and j.state not in TERMINAL]
        return [j for i in ids if (j := self.mark_failed(i, CANCELLED, now)) is not None]

    def get(self, job_id: str) -> Job:
        with self._lock:
            try:
                return self._jobs[job_id]
            except KeyError:
                raise KeyError(f"job {job_id} not found") from None

    def latest(self, session_id: str, stage: str) -> Job | None:
        with self._lock:
            mine = [j for j in self._jobs.values()
                    if j.capture_session_id == session_id and j.stage == stage]
        return max(mine, key=lambda j: (j.updated_at, j.created_at), default=None)


def _claimable(j: Job, now: datetime, *, ignore_due: bool) -> bool:
    if j.state == JobState.QUEUED:
        return ignore_due or j.run_after <= now
    return (j.state == JobState.RUNNING and j.lease_until is not None
            and j.lease_until <= now and j.attempts < j.max_attempts)
