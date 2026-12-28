from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any
from uuid import uuid4


@dataclass(frozen=True)
class AuditEvent:
    event_id: str
    session_id: str
    action: str
    status: str
    latency_ms: float
    correlation_id: str
    timestamp: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "eventId": self.event_id,
            "sessionId": self.session_id,
            "action": self.action,
            "status": self.status,
            "latencyMs": self.latency_ms,
            "correlationId": self.correlation_id,
            "timestamp": self.timestamp,
        }


class AuditLog:
    def __init__(self, retention_limit: int = 1000) -> None:
        self.retention_limit = retention_limit
        self.events: list[AuditEvent] = []

    def record(self, session_id: str, action: str, status: str, latency_ms: float, correlation_id: str = "") -> AuditEvent:
        event = AuditEvent(
            event_id=uuid4().hex,
            session_id=session_id,
            action=action,
            status=status,
            latency_ms=latency_ms,
            correlation_id=correlation_id,
            timestamp=datetime.now(timezone.utc).isoformat(),
        )
        self.events.append(event)
        if len(self.events) > self.retention_limit:
            self.events = self.events[-self.retention_limit:]
        return event

    def for_session(self, session_id: str) -> list[dict[str, Any]]:
        return [event.to_dict() for event in self.events if event.session_id == session_id]
