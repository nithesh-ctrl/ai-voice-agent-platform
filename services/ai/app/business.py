from abc import ABC, abstractmethod
from typing import Any

class BusinessAdapter(ABC):
    """Business-specific actions plug into the shared voice-agent pipeline."""

    @abstractmethod
    async def execute(self, intent: str, entities: dict[str, Any]) -> dict[str, Any]:
        raise NotImplementedError

class GymAdapter(BusinessAdapter):
    async def execute(self, intent: str, entities: dict[str, Any]) -> dict[str, Any]:
        # Replace this safe stub with calls to the gym's authenticated booking API.
        allowed = {"class_availability", "book_class", "cancel_class", "studio_hours"}
        if intent not in allowed:
            return {"ok": False, "message": "I cannot perform that gym action yet."}
        return {"ok": False, "message": "Gym booking API is not configured.", "intent": intent}
