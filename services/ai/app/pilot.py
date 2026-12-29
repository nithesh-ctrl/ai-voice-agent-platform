from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any
from uuid import uuid4


@dataclass
class PilotTenant:
    tenant_id: str
    name: str
    agent_id: str
    business_id: str
    enabled_actions: tuple[str, ...]
    created_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


class PilotOperations:
    def __init__(self) -> None:
        self.tenants: dict[str, PilotTenant] = {}
        self.feedback: list[dict[str, Any]] = []
        self.incidents: list[dict[str, Any]] = []

    def onboard(self, tenant_id: str, name: str, agent_id: str, business_id: str, actions: tuple[str, ...]) -> dict[str, Any]:
        tenant = PilotTenant(tenant_id, name, agent_id, business_id, actions)
        self.tenants[tenant_id] = tenant
        return {"ok": True, "tenantId": tenant_id, "agentId": agent_id, "createdAt": tenant.created_at}

    def add_feedback(self, tenant_id: str, rating: int, notes: str, conversation_id: str = "") -> dict[str, Any]:
        item = {
            "feedbackId": uuid4().hex,
            "tenantId": tenant_id,
            "conversationId": conversation_id,
            "rating": max(1, min(5, rating)),
            "notes": notes[:2000],
            "createdAt": datetime.now(timezone.utc).isoformat(),
        }
        self.feedback.append(item)
        return item

    def dashboard(self) -> dict[str, Any]:
        ratings = [float(item["rating"]) for item in self.feedback]
        return {
            "pilotTenants": len(self.tenants),
            "feedbackCount": len(self.feedback),
            "averageRating": round(sum(ratings) / len(ratings), 2) if ratings else 0,
            "openIncidents": len([item for item in self.incidents if item["status"] == "open"]),
            "tenants": [tenant.__dict__ for tenant in self.tenants.values()],
        }

    def incident(self, severity: str, summary: str) -> dict[str, Any]:
        item = {
            "incidentId": uuid4().hex,
            "severity": severity,
            "summary": summary[:2000],
            "status": "open",
            "createdAt": datetime.now(timezone.utc).isoformat(),
        }
        self.incidents.append(item)
        return item
