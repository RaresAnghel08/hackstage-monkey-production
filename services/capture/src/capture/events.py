"""Outbox (ADR-0003). In-memory for now; the Postgres outbox writes in the same transaction."""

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


@dataclass
class Outbox:
    events: list[Event] = field(default_factory=list)

    def emit(self, type_: str, payload: dict[str, Any], now: datetime | None = None) -> Event:
        at = (now or datetime.now(UTC)).astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
        event = Event(event_id=uuid.uuid4().hex, type=type_, occurred_at=at, payload=payload)
        self.events.append(event)
        return event

    def of_type(self, type_: str) -> list[Event]:
        return [e for e in self.events if e.type == type_]
