"""Repository interfaces and transactions (ADR-0003, ADR capture-0005).

The service talks to these protocols only. Two implementations exist:

- in memory (`InMemoryDatabase`, `InMemorySessionRepository`, `InMemoryPackageStore`,
  `Outbox`) for unit tests and the CLI;
- Postgres (`capture.postgres`) for the running service.

`Database.transaction()` opens an ambient transaction: every repository call made inside
the `with` block, on the same thread, joins it, so a state change and the outbox event that
announces it commit together or not at all. Nested blocks become savepoints.
"""

from collections.abc import Iterator
from contextlib import AbstractContextManager, contextmanager
from datetime import datetime
from typing import Any, Protocol

from capture.events import Event
from capture.package import PackageStore
from capture.session import CaptureSession

__all__ = ["Database", "EventOutbox", "InMemoryDatabase", "PackageStore", "SessionRepository"]


class Database(Protocol):
    def transaction(self) -> AbstractContextManager[None]: ...
    def close(self) -> None: ...


class SessionRepository(Protocol):
    def add(self, session: CaptureSession) -> None: ...
    def get(self, session_id: str, *, for_update: bool = False) -> CaptureSession: ...
    def save(self, session: CaptureSession) -> None: ...
    def for_asset(self, asset_id: str) -> list[CaptureSession]: ...
    def not_purged(self) -> list[CaptureSession]: ...


class EventOutbox(Protocol):
    def emit(
        self, type_: str, payload: dict[str, Any], now: datetime | None = None
    ) -> Event: ...
    def of_type(self, type_: str) -> list[Event]: ...
    def after(self, seq: int, limit: int) -> list[Event]: ...
    def stream_id(self) -> str: ...


class InMemoryDatabase:
    """No transactions: the in-memory repositories apply every change immediately."""

    @contextmanager
    def _noop(self) -> Iterator[None]:
        yield

    def transaction(self) -> AbstractContextManager[None]:
        return self._noop()

    def close(self) -> None:
        pass
