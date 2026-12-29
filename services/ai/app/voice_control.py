from __future__ import annotations

from dataclasses import dataclass, field
from time import perf_counter
from typing import Any


@dataclass
class VoiceSession:
    session_id: str
    active_tts: bool = False
    interrupted_at: float | None = None
    retry_count: int = 0
    conversation: list[dict[str, str]] = field(default_factory=list)

    def barge_in(self) -> dict[str, Any]:
        self.interrupted_at = perf_counter()
        self.active_tts = False
        return {"type": "barge-in", "sessionId": self.session_id, "cancelTts": True}

    def retry(self) -> bool:
        if self.retry_count >= 3:
            return False
        self.retry_count += 1
        return True

    def reset_retry(self) -> None:
        self.retry_count = 0


class VoiceControl:
    def __init__(self) -> None:
        self.sessions: dict[str, VoiceSession] = {}

    def get(self, session_id: str) -> VoiceSession:
        session = self.sessions.get(session_id)
        if session is None:
            session = VoiceSession(session_id)
            self.sessions[session_id] = session
        return session

    def close(self, session_id: str) -> None:
        self.sessions.pop(session_id, None)
