from __future__ import annotations

import asyncio
import json
from typing import AsyncIterator

import httpx


async def ollama_stream(url: str, model: str, prompt: str, timeout: float) -> AsyncIterator[str]:
    payload = {
        "model": model,
        "stream": True,
        "messages": [{"role": "user", "content": prompt}],
    }
    async with httpx.AsyncClient(timeout=timeout) as client:
        async with client.stream("POST", f"{url}/api/chat", json=payload) as response:
            response.raise_for_status()
            async for line in response.aiter_lines():
                if not line:
                    continue
                data = json.loads(line)
                token = data.get("message", {}).get("content", "")
                if token:
                    yield token


async def chunk_text(text: str, max_chars: int = 180) -> list[str]:
    chunks: list[str] = []
    current = ""
    for sentence in text.replace("\n", " ").split("."):
        sentence = sentence.strip()
        if not sentence:
            continue
        if len(current) + len(sentence) + 2 <= max_chars:
            current = f"{current}. {sentence}".strip(". ")
        else:
            if current:
                chunks.append(current + ".")
            current = sentence
    if current:
        chunks.append(current + ".")
    return chunks or [text]
