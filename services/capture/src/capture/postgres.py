"""Postgres repositories, outbox and migrations for the capture service (ADR capture-0005).

All tables live in the `identity_private` schema (ADR-0004). Repositories never hold a
connection themselves: they borrow the ambient transaction opened by
`PostgresDatabase.transaction()`, or run their single statement in a short transaction of
their own when called outside one.
"""

import logging
import uuid
from collections.abc import Callable, Iterator
from contextlib import AbstractContextManager, contextmanager
from contextvars import ContextVar
from datetime import UTC, datetime, timedelta
from importlib import resources
from typing import Any

import psycopg
from psycopg import errors
from psycopg.rows import DictRow, dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

from capture.codec import report_from_json, report_to_json, selected_from_json, selected_to_json
from capture.consent import ConsentRecord
from capture.domain import Angle
from capture.events import Event
from capture.jobs import CANCELLED, DEFAULT_MAX_ATTEMPTS, Job, JobState, new_job_id
from capture.package import PackageIntegrityError
from capture.session import CaptureSession, SessionState

log = logging.getLogger(__name__)

Conn = psycopg.Connection[DictRow]
SCHEMA = "identity_private"
_MIGRATION_LOCK = 0x5354_4154_5545_544F  # "STATUETO": one migrator at a time


def _ts(dt: datetime) -> str:
    return dt.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


class PostgresDatabase:
    """A connection pool plus the ambient transaction of the current thread or task."""

    def __init__(self, conninfo: str, *, min_size: int = 1, max_size: int = 8) -> None:
        self._current: ContextVar[Conn | None] = ContextVar(
            f"capture_pg_{id(self)}", default=None
        )
        self._pool: ConnectionPool[Conn] = ConnectionPool(
            conninfo,
            min_size=min_size,
            max_size=max_size,
            kwargs={"row_factory": dict_row, "options": "-c timezone=UTC"},
            open=False,
        )
        self._pool.open(wait=True, timeout=30)

    @contextmanager
    def _transaction(self) -> Iterator[None]:
        conn = self._current.get()
        if conn is not None:
            with conn.transaction():  # savepoint
                yield
            return
        with self._pool.connection() as conn:  # commits on success, rolls back on error
            token = self._current.set(conn)
            try:
                yield
            finally:
                self._current.reset(token)

    def transaction(self) -> AbstractContextManager[None]:
        return self._transaction()

    @contextmanager
    def connection(self) -> Iterator[Conn]:
        """The ambient connection, or a pooled one for a single autocommitted call."""
        conn = self._current.get()
        if conn is not None:
            yield conn
            return
        with self._pool.connection() as conn:
            yield conn

    def close(self) -> None:
        self._pool.close()

    # ---- migrations -------------------------------------------------------------------

    def migrate(self) -> list[str]:
        """Apply pending `migrations/NNNN_*.sql` files in order. Safe to run concurrently."""
        files = sorted(
            (f for f in resources.files("capture.migrations").iterdir()
             if f.name.endswith(".sql")),
            key=lambda f: f.name,
        )
        applied: list[str] = []
        with self.transaction(), self.connection() as conn:
            conn.execute("SELECT pg_advisory_xact_lock(%s)", (_MIGRATION_LOCK,))
            conn.execute(f"CREATE SCHEMA IF NOT EXISTS {SCHEMA}")
            conn.execute(
                f"CREATE TABLE IF NOT EXISTS {SCHEMA}.schema_migrations ("
                " name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"
            )
            done = {
                r["name"] for r in conn.execute(f"SELECT name FROM {SCHEMA}.schema_migrations")
            }
            for f in files:
                if f.name in done:
                    continue
                conn.execute(f.read_text(encoding="utf-8"))
                conn.execute(
                    f"INSERT INTO {SCHEMA}.schema_migrations (name) VALUES (%s)", (f.name,)
                )
                applied.append(f.name)
        if applied:
            log.info("applied migrations: %s", ", ".join(applied))
        return applied


class PostgresSessionRepository:
    """Stores the session aggregate: session row, its consent and its selected frames."""

    def __init__(self, db: PostgresDatabase) -> None:
        self._db = db

    def add(self, session: CaptureSession) -> None:
        with self._db.transaction(), self._db.connection() as conn:
            if session.consent is not None:
                _upsert_consent(conn, session.consent)
            conn.execute(
                f"""INSERT INTO {SCHEMA}.capture_sessions
                    (id, asset_id, identity_kind, source, state, attempts, report,
                     package_version, packaged_at, purge_reason, consent_id,
                     created_at, updated_at)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                (session.id, session.asset_id, session.identity_kind, session.source,
                 str(session.state), session.attempts, _report(session),
                 session.package_version, session.packaged_at, session.purge_reason,
                 _consent_id(session), session.created_at, session.updated_at),
            )
            _replace_frames(conn, session)

    def save(self, session: CaptureSession) -> None:
        with self._db.transaction(), self._db.connection() as conn:
            if session.consent is not None:
                _upsert_consent(conn, session.consent)
            cur = conn.execute(
                f"""UPDATE {SCHEMA}.capture_sessions SET
                    state = %s, attempts = %s, report = %s, package_version = %s,
                    packaged_at = %s, purge_reason = %s, consent_id = %s, updated_at = %s
                    WHERE id = %s""",
                (str(session.state), session.attempts, _report(session),
                 session.package_version, session.packaged_at, session.purge_reason,
                 _consent_id(session), session.updated_at, session.id),
            )
            if cur.rowcount != 1:
                raise KeyError(f"capture session {session.id} not found")
            _replace_frames(conn, session)

    def get(self, session_id: str, *, for_update: bool = False) -> CaptureSession:
        lock = " FOR UPDATE OF s" if for_update else ""
        found = self._load(f"s.id = %s{lock}", (session_id,))
        if not found:
            raise KeyError(f"capture session {session_id} not found")
        return found[0]

    def for_asset(self, asset_id: str) -> list[CaptureSession]:
        return self._load("s.asset_id = %s ORDER BY s.created_at, s.id", (asset_id,))

    def not_purged(self) -> list[CaptureSession]:
        return self._load("s.state <> 'purged' ORDER BY s.updated_at, s.id", ())

    def _load(self, where: str, params: tuple[Any, ...]) -> list[CaptureSession]:
        with self._db.connection() as conn:
            rows = conn.execute(
                f"""SELECT s.*, c.subject_label, c.statement_version, c.statement_sha256,
                           c.scopes, c.organizer_exception_ref, c.granted_at, c.expires_at,
                           c.withdrawn_at
                    FROM {SCHEMA}.capture_sessions s
                    LEFT JOIN {SCHEMA}.consents c ON c.consent_id = s.consent_id
                    WHERE {where}""",
                params,
            ).fetchall()
            if not rows:
                return []
            frames: dict[str, list[DictRow]] = {}
            for f in conn.execute(
                f"""SELECT capture_session_id, angle, frame FROM {SCHEMA}.selected_frames
                    WHERE capture_session_id = ANY(%s)""",
                ([r["id"] for r in rows],),
            ):
                frames.setdefault(f["capture_session_id"], []).append(f)
        return [_session(r, frames.get(r["id"], [])) for r in rows]


def _report(session: CaptureSession) -> Jsonb | None:
    return None if session.report is None else Jsonb(report_to_json(session.report))


def _consent_id(session: CaptureSession) -> str | None:
    return None if session.consent is None else session.consent.consent_id


def _upsert_consent(conn: Conn, c: ConsentRecord) -> None:
    # Only withdrawal changes after the consent is recorded; the rest is what was accepted.
    conn.execute(
        f"""INSERT INTO {SCHEMA}.consents
            (consent_id, subject_label, statement_version, statement_sha256, scopes,
             organizer_exception_ref, granted_at, expires_at, withdrawn_at)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            ON CONFLICT (consent_id) DO UPDATE
            SET withdrawn_at = COALESCE({SCHEMA}.consents.withdrawn_at, EXCLUDED.withdrawn_at)""",
        (c.consent_id, c.subject_label, c.statement_version, c.statement_sha256,
         sorted(c.scopes), c.organizer_exception_ref, c.granted_at, c.expires_at,
         c.withdrawn_at),
    )


def _replace_frames(conn: Conn, session: CaptureSession) -> None:
    conn.execute(
        f"DELETE FROM {SCHEMA}.selected_frames WHERE capture_session_id = %s", (session.id,)
    )
    if session.selected:
        with conn.cursor() as cur:
            cur.executemany(
                f"""INSERT INTO {SCHEMA}.selected_frames (capture_session_id, angle, frame)
                    VALUES (%s, %s, %s)""",
                [(session.id, str(a), Jsonb(selected_to_json(s)))
                 for a, s in session.selected.items()],
            )


def _session(r: DictRow, frames: list[DictRow]) -> CaptureSession:
    consent = None
    if r["consent_id"] is not None:
        consent = ConsentRecord(
            consent_id=r["consent_id"], subject_label=r["subject_label"],
            statement_version=r["statement_version"], statement_sha256=r["statement_sha256"],
            scopes=frozenset(r["scopes"]), organizer_exception_ref=r["organizer_exception_ref"],
            granted_at=r["granted_at"], expires_at=r["expires_at"],
            withdrawn_at=r["withdrawn_at"],
        )
    return CaptureSession(
        id=r["id"], asset_id=r["asset_id"], identity_kind=r["identity_kind"],
        source=r["source"], created_at=r["created_at"], updated_at=r["updated_at"],
        state=SessionState(r["state"]), attempts=r["attempts"],
        selected={Angle(f["angle"]): selected_from_json(f["frame"]) for f in frames},
        report=None if r["report"] is None else report_from_json(r["report"]),
        package_version=r["package_version"], packaged_at=r["packaged_at"],
        purge_reason=r["purge_reason"], consent=consent,
    )


class PostgresPackageStore:
    """Immutable cores in `package_versions`; the DB rejects updates and gaps (I-4)."""

    def __init__(self, db: PostgresDatabase) -> None:
        self._db = db

    def latest_core(self, asset_id: str) -> dict[str, Any] | None:
        with self._db.connection() as conn:
            row = conn.execute(
                f"""SELECT core FROM {SCHEMA}.package_versions WHERE asset_id = %s
                    ORDER BY version DESC LIMIT 1""",
                (asset_id,),
            ).fetchone()
        return None if row is None else dict(row["core"])

    def insert(self, core: dict[str, Any]) -> None:
        try:
            with self._db.transaction(), self._db.connection() as conn:
                conn.execute(
                    f"""INSERT INTO {SCHEMA}.package_versions
                        (asset_id, version, content_hash, core) VALUES (%s, %s, %s, %s)""",
                    (core["asset_id"], core["version"], core["content_hash"], Jsonb(core)),
                )
        except (errors.CheckViolation, errors.UniqueViolation) as e:
            raise PackageIntegrityError(
                "versions must be inserted in order and never replaced"
            ) from e

    def bind_listing(self, asset_id: str, listing_id: str) -> None:
        with self._db.transaction(), self._db.connection() as conn:
            self._require(conn, asset_id)
            conn.execute(
                f"""INSERT INTO {SCHEMA}.listing_bindings (asset_id, listing_id)
                    VALUES (%s, %s) ON CONFLICT (asset_id)
                    DO UPDATE SET listing_id = EXCLUDED.listing_id, bound_at = now()""",
                (asset_id, listing_id),
            )

    def bind_provider_handle(self, asset_id: str, version: int, provider: str, handle: str) -> None:
        with self._db.transaction(), self._db.connection() as conn:
            self._require(conn, asset_id, version)
            conn.execute(
                f"""INSERT INTO {SCHEMA}.provider_handles (asset_id, version, provider, handle)
                    VALUES (%s, %s, %s, %s) ON CONFLICT (asset_id, version, provider)
                    DO UPDATE SET handle = EXCLUDED.handle, bound_at = now()""",
                (asset_id, version, provider, handle),
            )

    def unbind_all(self, asset_id: str) -> None:
        with self._db.transaction(), self._db.connection() as conn:
            conn.execute(f"DELETE FROM {SCHEMA}.listing_bindings WHERE asset_id = %s", (asset_id,))
            conn.execute(f"DELETE FROM {SCHEMA}.provider_handles WHERE asset_id = %s", (asset_id,))

    def erase_asset(self, asset_id: str) -> None:
        with self._db.transaction(), self._db.connection() as conn:
            conn.execute(f"DELETE FROM {SCHEMA}.listing_bindings WHERE asset_id = %s", (asset_id,))
            conn.execute(f"DELETE FROM {SCHEMA}.package_versions WHERE asset_id = %s", (asset_id,))

    def get(self, asset_id: str, version: int) -> dict[str, Any]:
        with self._db.connection() as conn:
            row = conn.execute(
                f"""SELECT v.core, l.listing_id,
                        COALESCE((SELECT jsonb_object_agg(h.provider, h.handle)
                                  FROM {SCHEMA}.provider_handles h
                                  WHERE h.asset_id = v.asset_id AND h.version = v.version),
                                 '{{}}'::jsonb) AS handles
                    FROM {SCHEMA}.package_versions v
                    LEFT JOIN {SCHEMA}.listing_bindings l ON l.asset_id = v.asset_id
                    WHERE v.asset_id = %s AND v.version = %s""",
                (asset_id, version),
            ).fetchone()
        if row is None:
            raise KeyError(f"{asset_id} v{version}")
        pkg: dict[str, Any] = dict(row["core"])
        pkg["permitted_uses_ref"] = row["listing_id"]
        pkg["provider_handles"] = dict(row["handles"])
        return pkg

    @staticmethod
    def _require(conn: Conn, asset_id: str, version: int | None = None) -> None:
        if version is None:
            sql = f"SELECT 1 FROM {SCHEMA}.package_versions WHERE asset_id = %s LIMIT 1"
            params: tuple[Any, ...] = (asset_id,)
        else:
            sql = f"SELECT 1 FROM {SCHEMA}.package_versions WHERE asset_id = %s AND version = %s"
            params = (asset_id, version)
        if conn.execute(sql, params).fetchone() is None:
            raise KeyError(asset_id if version is None else f"{asset_id} v{version}")


class PostgresOutbox:
    """Events are inserted with the state change and read in two ways.

    - Pull feed (`after`): consumers read every event in `seq` order and keep their own
      cursor. It ignores `delivered_at`, so any number of consumers can read the same stream.
    - Push relay (`relay`): hands pending events to one callable and records `delivered_at`
      and `attempts`; that bookkeeping describes the push relay only.
    """

    def __init__(self, db: PostgresDatabase) -> None:
        self._db = db

    def emit(self, type_: str, payload: dict[str, Any], now: datetime | None = None) -> Event:
        event_id = uuid.uuid4().hex
        occurred_at = _ts(now or datetime.now(UTC))
        with self._db.connection() as conn:
            row = conn.execute(
                f"""INSERT INTO {SCHEMA}.outbox (event_id, type, occurred_at, payload)
                    VALUES (%s, %s, %s, %s) RETURNING seq""",
                (event_id, type_, occurred_at, Jsonb(payload)),
            ).fetchone()
        assert row is not None
        return Event(event_id=event_id, type=type_, occurred_at=occurred_at, payload=payload,
                     seq=row["seq"])

    def of_type(self, type_: str) -> list[Event]:
        with self._db.connection() as conn:
            rows = conn.execute(
                f"""SELECT seq, event_id, type, occurred_at, payload FROM {SCHEMA}.outbox
                    WHERE type = %s ORDER BY seq""",
                (type_,),
            ).fetchall()
        return [_event(r) for r in rows]

    def after(self, seq: int, limit: int) -> list[Event]:
        """Committed events above `seq`, oldest first.

        `seq` values are taken at insert but transactions commit in any order, so a reader
        could see 5 before 4 commits and move its cursor past 4. Rows written by a
        transaction that is not older than every running one stay hidden until it is.
        """
        with self._db.connection() as conn:
            rows = conn.execute(
                f"""SELECT seq, event_id, type, occurred_at, payload FROM {SCHEMA}.outbox
                    WHERE seq > %s AND txid < pg_snapshot_xmin(pg_current_snapshot())
                    ORDER BY seq LIMIT %s""",
                (seq, limit),
            ).fetchall()
        return [_event(r) for r in rows]

    def stream_id(self) -> str:
        """Changes when the schema is recreated, which restarts `seq`."""
        with self._db.connection() as conn:
            row = conn.execute(
                "SELECT current_database() || ':' || oid::text AS stream"
                " FROM pg_namespace WHERE nspname = %s",
                (SCHEMA,),
            ).fetchone()
        if row is None:
            raise RuntimeError(f"schema {SCHEMA} is missing; run the migrations")
        return f"pg:{row['stream']}"

    def pending(self) -> list[Event]:
        with self._db.connection() as conn:
            rows = conn.execute(
                f"""SELECT seq, event_id, type, occurred_at, payload FROM {SCHEMA}.outbox
                    WHERE delivered_at IS NULL ORDER BY seq"""
            ).fetchall()
        return [_event(r) for r in rows]

    def relay(self, deliver: Callable[[Event], None], limit: int = 100) -> int:
        """Hand pending events to `deliver` in order; returns how many were delivered.

        Several relays can run at once (SKIP LOCKED). A failed delivery is retried on the
        next run; consumers dedupe on `event_id` (architecture.md §7.2).
        """
        delivered = 0
        with self._db.transaction(), self._db.connection() as conn:
            rows = conn.execute(
                f"""SELECT seq, event_id, type, occurred_at, payload FROM {SCHEMA}.outbox
                    WHERE delivered_at IS NULL ORDER BY seq
                    LIMIT %s FOR UPDATE SKIP LOCKED""",
                (limit,),
            ).fetchall()
            for r in rows:
                try:
                    deliver(_event(r))
                except Exception as e:  # noqa: BLE001 - record and retry later
                    conn.execute(
                        f"""UPDATE {SCHEMA}.outbox SET attempts = attempts + 1, last_error = %s
                            WHERE seq = %s""",
                        (type(e).__name__, r["seq"]),
                    )
                    break  # keep per-stream order: stop at the first failure
                conn.execute(
                    f"""UPDATE {SCHEMA}.outbox SET attempts = attempts + 1,
                        delivered_at = now(), last_error = NULL WHERE seq = %s""",
                    (r["seq"],),
                )
                delivered += 1
        return delivered


def _event(r: DictRow) -> Event:
    return Event(
        event_id=r["event_id"], type=r["type"], occurred_at=_ts(r["occurred_at"]),
        payload=dict(r["payload"]), seq=r["seq"],
    )


_JOB_COLUMNS = (
    "id, capture_session_id, stage, input_hash, payload, state, attempts, max_attempts,"
    " run_after, lease_until, last_error, created_at, updated_at"
)


class PostgresJobQueue:
    """`identity_private.jobs`: leases, retries and SKIP LOCKED claims (ADR-0003)."""

    def __init__(self, db: PostgresDatabase) -> None:
        self._db = db

    @property
    def inline(self) -> bool:
        return False

    def find(self, session_id: str, stage: str, input_hash: str) -> Job | None:
        return self._one(
            f"SELECT {_JOB_COLUMNS} FROM {SCHEMA}.jobs"
            " WHERE capture_session_id = %s AND stage = %s AND input_hash = %s",
            (session_id, stage, input_hash),
        )

    def enqueue(
        self, session_id: str, stage: str, input_hash: str, payload: dict[str, Any],
        now: datetime, max_attempts: int = DEFAULT_MAX_ATTEMPTS,
    ) -> tuple[Job, bool]:
        with self._db.transaction():
            job = self._one(
                f"""INSERT INTO {SCHEMA}.jobs AS j
                    (id, capture_session_id, stage, input_hash, payload, state, attempts,
                     max_attempts, run_after, created_at, updated_at)
                    VALUES (%(id)s, %(sid)s, %(stage)s, %(hash)s, %(payload)s, 'queued', 0,
                            %(max)s, %(now)s, %(now)s, %(now)s)
                    ON CONFLICT (capture_session_id, stage, input_hash) DO UPDATE
                    SET payload = EXCLUDED.payload, state = 'queued', attempts = 0,
                        max_attempts = EXCLUDED.max_attempts, run_after = EXCLUDED.run_after,
                        lease_until = NULL, last_error = NULL, updated_at = EXCLUDED.updated_at
                    WHERE j.state IN ('succeeded', 'failed')
                    RETURNING {_JOB_COLUMNS}""",
                {"id": new_job_id(), "sid": session_id, "stage": stage, "hash": input_hash,
                 "payload": Jsonb(payload), "max": max_attempts, "now": now},
            )
            if job is not None:
                return job, True
            existing = self.find(session_id, stage, input_hash)
            if existing is None:  # pragma: no cover - the conflicting row cannot vanish here
                raise KeyError(f"job for {session_id}/{stage} vanished")
            return existing, False

    def claim(self, now: datetime, lease: timedelta, job_id: str | None = None) -> Job | None:
        runnable = (
            "((state = 'queued' AND (run_after <= %(now)s OR %(by_id)s))"
            " OR (state = 'running' AND lease_until <= %(now)s AND attempts < max_attempts))"
        )
        where = f"{runnable} AND id = %(id)s" if job_id is not None else runnable
        return self._one(
            f"""WITH next AS (
                    SELECT id FROM {SCHEMA}.jobs WHERE {where}
                    ORDER BY run_after, created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
                UPDATE {SCHEMA}.jobs j SET state = 'running', attempts = j.attempts + 1,
                    lease_until = %(lease_until)s, updated_at = %(now)s
                FROM next WHERE j.id = next.id
                RETURNING {", ".join("j." + c.strip() for c in _JOB_COLUMNS.split(","))}""",
            {"now": now, "by_id": job_id is not None, "id": job_id,
             "lease_until": now + lease},
        )

    def succeed(self, job_id: str, now: datetime) -> Job | None:
        return self._one(
            f"""UPDATE {SCHEMA}.jobs SET state = 'succeeded', lease_until = NULL,
                last_error = NULL, updated_at = %s WHERE id = %s AND state = 'running'
                RETURNING {_JOB_COLUMNS}""",
            (now, job_id),
        )

    def fail(
        self, job_id: str, error: str, now: datetime, retry_at: datetime | None
    ) -> Job | None:
        return self._one(
            f"""UPDATE {SCHEMA}.jobs SET lease_until = NULL, last_error = %(error)s,
                updated_at = %(now)s,
                state = CASE WHEN %(final)s OR attempts >= max_attempts
                             THEN 'failed' ELSE 'queued' END,
                run_after = COALESCE(%(retry_at)s, run_after)
                WHERE id = %(id)s AND state = 'running'
                RETURNING {_JOB_COLUMNS}""",
            {"error": error, "now": now, "final": retry_at is None, "retry_at": retry_at,
             "id": job_id},
        )

    def expired_exhausted(self, now: datetime) -> list[Job]:
        return self._all(
            f"""SELECT {_JOB_COLUMNS} FROM {SCHEMA}.jobs WHERE state = 'running'
                AND lease_until <= %s AND attempts >= max_attempts ORDER BY created_at""",
            (now,),
        )

    def mark_failed(self, job_id: str, error: str, now: datetime) -> Job | None:
        return self._one(
            f"""UPDATE {SCHEMA}.jobs SET state = 'failed', lease_until = NULL,
                last_error = %s, updated_at = %s
                WHERE id = %s AND state IN ('queued', 'running')
                RETURNING {_JOB_COLUMNS}""",
            (error, now, job_id),
        )

    def cancel_for_session(self, session_id: str, now: datetime) -> list[Job]:
        return self._all(
            f"""UPDATE {SCHEMA}.jobs SET state = 'failed', lease_until = NULL,
                last_error = %s, updated_at = %s
                WHERE capture_session_id = %s AND state IN ('queued', 'running')
                RETURNING {_JOB_COLUMNS}""",
            (CANCELLED, now, session_id),
        )

    def get(self, job_id: str) -> Job:
        job = self._one(f"SELECT {_JOB_COLUMNS} FROM {SCHEMA}.jobs WHERE id = %s", (job_id,))
        if job is None:
            raise KeyError(f"job {job_id} not found")
        return job

    def latest(self, session_id: str, stage: str) -> Job | None:
        return self._one(
            f"""SELECT {_JOB_COLUMNS} FROM {SCHEMA}.jobs
                WHERE capture_session_id = %s AND stage = %s
                ORDER BY updated_at DESC, created_at DESC LIMIT 1""",
            (session_id, stage),
        )

    def _one(self, sql: str, params: Any) -> Job | None:
        with self._db.connection() as conn:
            row = conn.execute(sql, params).fetchone()
        return None if row is None else _job(row)

    def _all(self, sql: str, params: Any) -> list[Job]:
        with self._db.connection() as conn:
            rows = conn.execute(sql, params).fetchall()
        return [_job(r) for r in rows]


def _job(r: DictRow) -> Job:
    return Job(
        id=r["id"], capture_session_id=r["capture_session_id"], stage=r["stage"],
        input_hash=r["input_hash"], payload=dict(r["payload"]), state=JobState(r["state"]),
        attempts=r["attempts"], max_attempts=r["max_attempts"], run_after=r["run_after"],
        lease_until=r["lease_until"], last_error=r["last_error"],
        created_at=r["created_at"], updated_at=r["updated_at"],
    )
