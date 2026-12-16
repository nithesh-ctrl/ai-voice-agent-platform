from __future__ import annotations
import os
import httpx
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

app = FastAPI(title="Voice Agent AI Service", version="0.1.0")
OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434").rstrip("/")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen2.5:3b")

class ChatRequest(BaseModel):
    text: str = Field(min_length=1, max_length=8000)
    system_prompt: str = Field(default="You are a concise, helpful voice assistant. Reply in the user's language.", max_length=4000)

class ChatResponse(BaseModel):
    response: str
    model: str

@app.get("/health")
async def health():
    return {"status": "ok", "service": "ai", "llm": "ollama", "model": OLLAMA_MODEL}

@app.post("/v1/chat", response_model=ChatResponse)
async def chat(request: ChatRequest):
    payload = {
        "model": OLLAMA_MODEL,
        "stream": False,
        "messages": [
            {"role": "system", "content": request.system_prompt},
            {"role": "user", "content": request.text},
        ],
    }
    try:
        async with httpx.AsyncClient(timeout=90) as client:
            result = await client.post(f"{OLLAMA_URL}/api/chat", json=payload)
            result.raise_for_status()
            data = result.json()
        return ChatResponse(response=data["message"]["content"], model=OLLAMA_MODEL)
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"Ollama request failed: {exc.__class__.__name__}") from exc
    except (KeyError, ValueError) as exc:
        raise HTTPException(status_code=502, detail="Unexpected Ollama response") from exc
