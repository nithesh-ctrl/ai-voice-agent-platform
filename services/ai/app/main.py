from __future__ import annotations
import time
import asyncio
from collections import defaultdict, deque
from secrets import compare_digest
from uuid import uuid4

import httpx
from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .config import Settings
from .pipeline import VoicePipeline
from .business import AgentConfig, AgentConfigStore, AdapterRegistry, BusinessError, BusinessService, GymAdapter
from .audit import AuditLog
from .performance import Benchmark
from .voice_control import VoiceControl
from .pilot import PilotOperations
from .streaming import ollama_stream, chunk_text

app = FastAPI(title="Voice Agent AI Service", version="0.1.0")
settings = Settings.from_env()
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Authorization", "Content-Type", "X-Correlation-ID"],
)
pipeline = VoicePipeline(settings)
registry = AdapterRegistry()
registry.register("gym", GymAdapter())
config_store = AgentConfigStore()
business = BusinessService(registry, config_store)
audit_log = AuditLog()
benchmark = Benchmark()
voice_control = VoiceControl()
pilot_operations = PilotOperations()
request_windows: dict[str, deque[float]] = defaultdict(deque)
metrics: deque[dict[str, object]] = deque(maxlen=settings.metrics_retention)
request_semaphore = asyncio.Semaphore(settings.max_concurrency)


def authorize(request: Request) -> None:
    if not settings.api_key:
        return
    supplied = request.headers.get("authorization", "")
    if not compare_digest(supplied, f"Bearer {settings.api_key}"):
        raise HTTPException(status_code=401, detail={"code": "UNAUTHORIZED", "message": "Authorization is required."})


@app.middleware("http")
async def operational_middleware(request: Request, call_next):
    started = time.perf_counter()
    correlation_id = request.headers.get("x-correlation-id") or uuid4().hex
    key = request.client.host if request.client else "unknown"
    now = time.perf_counter()
    window = request_windows[key]
    while window and now - window[0] > settings.request_rate_window:
        window.popleft()
    if len(window) >= settings.request_rate_limit:
        raise HTTPException(status_code=429, detail={"code": "RATE_LIMITED", "message": "Too many requests."})
    window.append(now)
    try:
        async with request_semaphore:
            response = await call_next(request)
    except Exception:
        raise
    latency_ms = (time.perf_counter() - started) * 1000
    metrics.append({
        "correlationId": correlation_id,
        "method": request.method,
        "path": request.url.path,
        "status": response.status_code,
        "latencyMs": round(latency_ms, 2),
    })
    response.headers["X-Correlation-ID"] = correlation_id
    return response

if settings.mobile_agent_id:
    config_store.add(AgentConfig(
        settings.mobile_agent_id,
        settings.mobile_business_id,
        "Mobile voice agent",
        settings.mobile_enabled_actions,
        settings.mobile_api_url,
        settings.mobile_api_token,
        settings.mobile_tenant_id,
    ))

class ChatRequest(BaseModel):
    text: str = Field(min_length=1, max_length=8000)
    system_prompt: str = Field(default="You are a concise, helpful voice assistant. Reply in the user's language.", max_length=4000)

class ChatResponse(BaseModel):
    response: str
    model: str

class AgentConfigRequest(BaseModel):
    agent_id: str = Field(min_length=1)
    business_id: str = Field(min_length=1)
    system_prompt: str = Field(min_length=1)
    enabled_actions: list[str] = Field(min_length=1)
    api_base_url: str = Field(min_length=1)
    api_token: str = Field(min_length=1)
    tenant_id: str = Field(min_length=1)

class ActionRequest(BaseModel):
    agent_id: str
    action: str
    entities: dict[str, object] = Field(default_factory=dict)
    confirmed: bool = False

class SessionEntryRequest(BaseModel):
    token: str = Field(min_length=1)
    room_id: str = Field(min_length=1, max_length=100)

@app.get("/health")
async def health():
    ollama_status = "unavailable"
    try:
        async with httpx.AsyncClient(timeout=2) as client:
            result = await client.get(f"{settings.ollama_url}/api/tags")
            ollama_status = "ready" if result.is_success else "unavailable"
    except httpx.HTTPError:
        pass
    whisper_status = "available"
    try:
        from faster_whisper import WhisperModel  # noqa: F401
    except ImportError:
        whisper_status = "not-installed"
    piper_status = "configured" if settings.piper_model else "not-configured"
    ready = ollama_status == "ready" and whisper_status == "available" and piper_status == "configured"
    return {
        "status": "ready" if ready else "degraded",
        "service": "ai",
        "llm": "ollama",
        "model": settings.ollama_model,
        "whisper": settings.whisper_model,
        "vadThreshold": settings.vad_threshold,
        "ollama": ollama_status,
        "whisper": whisper_status,
        "piper": piper_status,
        "activeSessions": len(pipeline.sessions),
        "concurrencyLimit": settings.max_concurrency,
        "rateLimit": settings.request_rate_limit,
    }

@app.post("/v1/chat", response_model=ChatResponse)
async def chat(request: ChatRequest, http_request: Request):
    authorize(http_request)
    payload = {
        "model": settings.ollama_model,
        "stream": False,
        "messages": [
            {"role": "system", "content": request.system_prompt},
            {"role": "user", "content": request.text},
        ],
    }
    try:
        async with httpx.AsyncClient(timeout=settings.ollama_timeout) as client:
            result = await client.post(f"{settings.ollama_url}/api/chat", json=payload)
            result.raise_for_status()
            data = result.json()
        return ChatResponse(response=data["message"]["content"], model=settings.ollama_model)
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"Ollama request failed: {exc.__class__.__name__}") from exc
    except (KeyError, ValueError) as exc:
        raise HTTPException(status_code=502, detail="Unexpected Ollama response") from exc

@app.websocket("/v1/audio/ws/{session_id}")
async def audio_websocket(websocket: WebSocket, session_id: str):
    await websocket.accept()
    try:
        while True:
            pcm = await websocket.receive_bytes()
            try:
                result = await pipeline.process(session_id, pcm)
                if result:
                    await websocket.send_json(result)
            except (RuntimeError, httpx.HTTPError, KeyError, ValueError) as exc:
                await websocket.send_json({
                    "type": "pipeline-error",
                    "sessionId": session_id,
                    "error": str(exc),
                })
    except WebSocketDisconnect:
        pipeline.close_session(session_id)

@app.delete("/v1/sessions/{session_id}")
async def close_session(session_id: str):
    pipeline.close_session(session_id)
    return {"closed": True, "sessionId": session_id}

@app.get("/v1/sessions/{session_id}/metrics")
async def session_metrics(session_id: str):
    return pipeline.get_metrics(session_id)

@app.post("/v1/session/entry")
async def session_entry(request: SessionEntryRequest):
    if not settings.mobile_session_token or not compare_digest(request.token, settings.mobile_session_token):
        raise HTTPException(status_code=401, detail={"code": "INVALID_SESSION", "message": "Session credentials were rejected."})
    config = config_store.get(settings.mobile_agent_id)
    return {
        "ok": True,
        "agentId": config.agent_id,
        "businessId": config.business_id,
        "roomId": request.room_id.strip(),
    }

@app.post("/v1/business/config")
async def configure_agent(request: AgentConfigRequest, http_request: Request):
    authorize(http_request)
    try:
        config_store.add(AgentConfig(
            request.agent_id,
            request.business_id,
            request.system_prompt,
            tuple(request.enabled_actions),
            request.api_base_url,
            request.api_token,
            request.tenant_id,
        ))
        return {"ok": True, "agentId": request.agent_id}
    except BusinessError as exc:
        raise HTTPException(status_code=400, detail={"code": exc.code, "message": exc.message}) from exc

@app.post("/v1/business/action")
async def execute_business_action(request: ActionRequest, http_request: Request):
    authorize(http_request)
    started = time.perf_counter()
    correlation_id = uuid4().hex
    try:
        if request.action.endswith("trial_enquiry") and not request.confirmed:
            raise BusinessError("CONFIRMATION_REQUIRED", "The caller must confirm the details before submission.")
        result = await business.execute(request.agent_id, request.action, request.entities)
        audit_log.record(request.agent_id, request.action, "success", (time.perf_counter() - started) * 1000, correlation_id)
        return result.to_dict()
    except BusinessError as exc:
        audit_log.record(request.agent_id, request.action, "error", (time.perf_counter() - started) * 1000, correlation_id)
        raise HTTPException(status_code=400, detail={"code": exc.code, "message": exc.message}) from exc

@app.get("/v1/business/audit/{session_id}")
async def business_audit(session_id: str):
    return {"sessionId": session_id, "events": audit_log.for_session(session_id)}

@app.get("/metrics")
async def service_metrics():
    return {"count": len(metrics), "requests": list(metrics)}

@app.get("/v1/chat/stream")
async def chat_stream(prompt: str):
    async def generator():
        async for token in ollama_stream(settings.ollama_url, settings.ollama_model, prompt, settings.ollama_timeout):
            yield f"data: {token}\n\n"
    return StreamingResponse(generator(), media_type="text/event-stream")

@app.post("/v1/tts/chunks")
async def tts_chunks(text: str):
    chunks = await chunk_text(text, settings.tts_chunk_chars)
    return {"chunks": chunks, "count": len(chunks), "chunkChars": settings.tts_chunk_chars}

@app.post("/v1/voice/barge-in")
async def barge_in(session_id: str):
    return voice_control.get(session_id).barge_in()

@app.post("/v1/voice/retry")
async def voice_retry(session_id: str):
    session = voice_control.get(session_id)
    if not session.retry():
        raise HTTPException(status_code=429, detail={"code": "RETRY_EXHAUSTED", "message": "Safe retry limit reached."})
    return {"ok": True, "retryCount": session.retry_count}

@app.post("/v1/pilot/onboard")
async def pilot_onboard(tenant_id: str, name: str, agent_id: str, business_id: str, actions: str):
    return pilot_operations.onboard(tenant_id, name, agent_id, business_id, tuple(action.strip() for action in actions.split(",") if action.strip()))

@app.post("/v1/pilot/feedback")
async def pilot_feedback(tenant_id: str, rating: int, notes: str, conversation_id: str = ""):
    return pilot_operations.add_feedback(tenant_id, rating, notes, conversation_id)

@app.get("/v1/pilot/dashboard")
async def pilot_dashboard():
    return pilot_operations.dashboard()

@app.post("/v1/pilot/incident")
async def pilot_incident(severity: str, summary: str):
    return pilot_operations.incident(severity, summary)
