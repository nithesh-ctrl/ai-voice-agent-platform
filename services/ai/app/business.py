from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime, timezone
from hashlib import sha256
from typing import Any
from uuid import uuid4

import httpx


class BusinessError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass(frozen=True)
class ActionSchema:
    name: str
    description: str
    required: tuple[str, ...]
    optional: tuple[str, ...] = ()
    write: bool = False


@dataclass(frozen=True)
class AgentConfig:
    agent_id: str
    business_id: str
    system_prompt: str
    enabled_actions: tuple[str, ...]
    api_base_url: str
    api_token: str
    tenant_id: str


@dataclass(frozen=True)
class ActionResult:
    ok: bool
    action: str
    message: str
    data: dict[str, Any] | None = None
    correlation_id: str = ""

    def to_dict(self) -> dict[str, Any]:
        return {
            "ok": self.ok,
            "action": self.action,
            "message": self.message,
            "data": self.data,
            "correlationId": self.correlation_id,
        }


class BusinessAdapter(ABC):
    @property
    @abstractmethod
    def schemas(self) -> tuple[ActionSchema, ...]:
        raise NotImplementedError

    @abstractmethod
    async def execute(self, action: str, entities: dict[str, Any], config: AgentConfig) -> ActionResult:
        raise NotImplementedError


class ApiClient:
    def __init__(self, base_url: str, token: str, timeout: float = 5.0) -> None:
        self.base_url = base_url.rstrip("/")
        self.token = token
        self.timeout = timeout

    async def request(self, method: str, path: str, json: dict[str, Any] | None = None) -> dict[str, Any]:
        correlation_id = uuid4().hex
        headers = {"Authorization": f"Bearer {self.token}", "X-Correlation-ID": correlation_id}
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response = await client.request(method, f"{self.base_url}{path}", json=json, headers=headers)
                response.raise_for_status()
                data = response.json()
        except httpx.TimeoutException as exc:
            raise BusinessError("BACKEND_TIMEOUT", "The business service timed out.") from exc
        except httpx.HTTPStatusError as exc:
            raise BusinessError("BACKEND_ERROR", "The business service returned an error.") from exc
        except (httpx.RequestError, ValueError) as exc:
            raise BusinessError("BACKEND_UNAVAILABLE", "The business service is unavailable.") from exc
        if not isinstance(data, dict):
            raise BusinessError("INVALID_BACKEND_RESPONSE", "The business service returned an invalid response.")
        data["_correlationId"] = correlation_id
        return data


class GymAdapter(BusinessAdapter):
    @property
    def schemas(self) -> tuple[ActionSchema, ...]:
        return (
            ActionSchema("gym_hours", "Get operating hours", (), (), False),
            ActionSchema("gym_memberships", "Get membership plans", (), (), False),
            ActionSchema("gym_trial_enquiry", "Submit a trial enquiry", ("name", "phone", "preferred_day"), (), True),
        )

    async def execute(self, action: str, entities: dict[str, Any], config: AgentConfig) -> ActionResult:
        schema = next((item for item in self.schemas if item.name == action), None)
        if schema is None:
            raise BusinessError("UNKNOWN_ACTION", "That gym action is not supported.")
        missing = [key for key in schema.required if not str(entities.get(key, "")).strip()]
        if missing:
            raise BusinessError("INVALID_INPUT", f"Missing required fields: {', '.join(missing)}")
        client = ApiClient(config.api_base_url, config.api_token)
        correlation_id = uuid4().hex
        if action == "gym_hours":
            data = await client.request("GET", "/gym/hours")
            return ActionResult(True, action, "Gym hours retrieved.", data, correlation_id)
        if action == "gym_memberships":
            data = await client.request("GET", "/gym/memberships")
            return ActionResult(True, action, "Membership plans retrieved.", data, correlation_id)
        idempotency_key = sha256(
            f"{config.tenant_id}:{entities['phone']}:{entities['preferred_day']}".encode()
        ).hexdigest()
        data = await client.request(
            "POST",
            "/gym/trial-enquiries",
            {"name": entities["name"], "phone": entities["phone"], "preferred_day": entities["preferred_day"], "idempotencyKey": idempotency_key},
        )
        return ActionResult(True, action, "Trial enquiry submitted.", data, correlation_id)


class AdapterRegistry:
    def __init__(self) -> None:
        self._adapters: dict[str, BusinessAdapter] = {}

    def register(self, name: str, adapter: BusinessAdapter) -> None:
        self._adapters[name] = adapter

    def get(self, name: str) -> BusinessAdapter:
        adapter = self._adapters.get(name)
        if adapter is None:
            raise BusinessError("UNKNOWN_ADAPTER", "The configured business adapter is unavailable.")
        return adapter


class AgentConfigStore:
    def __init__(self) -> None:
        self._configs: dict[str, AgentConfig] = {}

    def add(self, config: AgentConfig) -> None:
        if not config.agent_id or not config.business_id or not config.api_base_url:
            raise BusinessError("INVALID_CONFIG", "Agent configuration is incomplete.")
        if not config.enabled_actions:
            raise BusinessError("INVALID_CONFIG", "Agent must enable at least one action.")
        self._configs[config.agent_id] = config

    def get(self, agent_id: str) -> AgentConfig:
        config = self._configs.get(agent_id)
        if config is None:
            raise BusinessError("UNKNOWN_AGENT", "The requested agent configuration does not exist.")
        return config


class BusinessService:
    def __init__(self, registry: AdapterRegistry, configs: AgentConfigStore) -> None:
        self.registry = registry
        self.configs = configs

    async def execute(self, agent_id: str, action: str, entities: dict[str, Any]) -> ActionResult:
        config = self.configs.get(agent_id)
        if action not in config.enabled_actions:
            raise BusinessError("ACTION_DISABLED", "This action is not enabled for the agent.")
        adapter = self.registry.get(config.business_id)
        return await adapter.execute(action, entities, config)


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()
