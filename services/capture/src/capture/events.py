"""Outbox (ADR-0003). In-memory for unit tests and the CLI; `capture.postgres` for the service.

Events carry a `seq` that grows with every emit. Consumers read them in order through the
pull feed (`GET /events?after=<seq>`) and dedupe on `event_id` (architecture.md §7.2).
`stream_id` names one sequence: when it changes (a fresh in-memory process, a recreated
database), `seq` restarted and a consumer must read again from 0.
"""

import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any


@dataclass(frozen=True)
class Event:
    event_id: str
    type: str
    occurred_at: str
    payload: dict[str, Any]
    seq: int = 0


@dataclass
class Outbox:
    events: list[Event] = field(default_factory=list)
    _stream: str = field(default_factory=lambda: f"mem:{uuid.uuid4().hex}")

    def emit(self, type_: str, payload: dict[str, Any], now: datetime | None = None) -> Event:
        at = (now or datetime.now(UTC)).astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
        event = Event(event_id=uuid.uuid4().hex, type=type_, occurred_at=at, payload=payload,
                      seq=len(self.events) + 1)
        self.events.append(event)
        return event

    def of_type(self, type_: str) -> list[Event]:
        return [e for e in self.events if e.type == type_]

    def after(self, seq: int, limit: int) -> list[Event]:
        """Events with a sequence number above `seq`, oldest first, at most `limit`."""
        return [e for e in self.events if e.seq > seq][:limit]

    def stream_id(self) -> str:
        return self._stream
