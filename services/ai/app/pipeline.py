from __future__ import annotations
from dataclasses import dataclass
import asyncio
import base64
import tempfile
import time
from typing import Any

import httpx
import numpy as np

from .config import Settings
from .performance import StageTimer


@dataclass
class Session:
    session_id: str
    pcm: bytearray
    messages: list[dict[str, str]]
    speech_started: bool = False
    speech_frames: int = 0
    silence_frames: int = 0
    turn_count: int = 0
    latency_samples_ms: list[float] | None = None

    def __post_init__(self) -> None:
        self.latency_samples_ms = []


class VoicePipeline:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.sessions: dict[str, Session] = {}
        self._whisper: Any = None

    def get_session(self, session_id: str) -> Session:
        session = self.sessions.get(session_id)
        if session is None:
            session = Session(session_id=session_id, pcm=bytearray(), messages=[])
            self.sessions[session_id] = session
        return session

    def close_session(self, session_id: str) -> None:
        self.sessions.pop(session_id, None)

    def get_metrics(self, session_id: str) -> dict[str, Any]:
        session = self.sessions.get(session_id)
        if session is None:
            return {"sessionId": session_id, "turnCount": 0, "averageLatencyMs": 0}
        samples = session.latency_samples_ms or []
        return {
            "sessionId": session_id,
            "turnCount": session.turn_count,
            "averageLatencyMs": round(sum(samples) / len(samples), 1) if samples else 0,
            "maxLatencyMs": round(max(samples), 1) if samples else 0,
        }

    def _is_speech(self, pcm: bytes) -> bool:
        if not pcm:
            return False
        samples = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768.0
        rms = float(np.sqrt(np.mean(samples * samples))) if samples.size else 0.0
        return rms >= self.settings.vad_threshold

    def append_pcm(self, session_id: str, pcm: bytes) -> bool:
        session = self.get_session(session_id)
        session.pcm.extend(pcm)
        speech = self._is_speech(pcm)
        if speech:
            session.speech_started = True
            session.speech_frames += 1
            session.silence_frames = 0
        elif session.speech_started:
            session.silence_frames += 1
        frame_ms = len(pcm) / (self.settings.sample_rate * 2) * 1000
        return session.speech_started and session.silence_frames * frame_ms >= self.settings.vad_silence_ms

    def take_speech(self, session_id: str) -> bytes:
        session = self.get_session(session_id)
        pcm = bytes(session.pcm)
        session.pcm.clear()
        session.speech_started = False
        session.speech_frames = 0
        session.silence_frames = 0
        return pcm

    async def transcribe(self, pcm: bytes) -> str:
        if not pcm:
            return ""
        try:
            from faster_whisper import WhisperModel
            if self._whisper is None:
                self._whisper = WhisperModel(
                    self.settings.whisper_model,
                    device=self.settings.whisper_device,
                    compute_type="int8",
                )
            samples = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768.0
            segments, _ = await asyncio.to_thread(
                self._whisper.transcribe,
                samples,
                language=self.settings.whisper_language,
                vad_filter=False,
            )
            return " ".join(segment.text.strip() for segment in segments).strip()
        except ImportError as exc:
            raise RuntimeError("faster-whisper is not installed") from exc

    async def generate(self, session_id: str, text: str) -> str:
        session = self.get_session(session_id)
        session.messages.append({"role": "user", "content": text})
        payload = {
            "model": self.settings.ollama_model,
            "stream": False,
            "messages": [
                {"role": "system", "content": "You are a concise, helpful voice assistant. Reply in the user's language."},
                *session.messages[-12:],
            ],
        }
        async with httpx.AsyncClient(timeout=self.settings.ollama_timeout) as client:
            result = await client.post(f"{self.settings.ollama_url}/api/chat", json=payload)
            result.raise_for_status()
            response = result.json()["message"]["content"].strip()
        session.messages.append({"role": "assistant", "content": response})
        return response

    async def synthesize(self, text: str) -> bytes:
        if not text:
            return b""
        if not self.settings.piper_model:
            raise RuntimeError("PIPER_MODEL is not configured")
        with tempfile.TemporaryDirectory() as directory:
            output = f"{directory}/response.wav"
            command = [
                self.settings.piper_bin,
                "--model",
                self.settings.piper_model,
                "--output_file",
                output,
            ]
            process = await asyncio.create_subprocess_exec(
                *command,
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            _, stderr = await process.communicate(text.encode("utf-8"))
            if process.returncode != 0:
                raise RuntimeError(stderr.decode("utf-8", errors="replace") or "Piper synthesis failed")
            with open(output, "rb") as wav:
                return wav.read()

    async def process(self, session_id: str, pcm: bytes) -> dict[str, Any] | None:
        timer = StageTimer.start()
        ended = self.append_pcm(session_id, pcm)
        if not ended:
            return None
        speech = self.take_speech(session_id)
        started = time.perf_counter()
        transcript = await self.transcribe(speech)
        timer.mark("stt")
        if not transcript:
            return {"type": "no-speech", "sessionId": session_id}
        response = await self.generate(session_id, transcript)
        timer.mark("llm")
        audio = await self.synthesize(response)
        timer.mark("tts")
        latency_ms = round((time.perf_counter() - started) * 1000, 1)
        session = self.get_session(session_id)
        session.turn_count += 1
        session.latency_samples_ms.append(latency_ms)
        return {
            "type": "ai-response",
            "sessionId": session_id,
            "transcript": transcript,
            "response": response,
            "audioBase64": base64.b64encode(audio).decode("ascii"),
            "audioFormat": "audio/wav",
            "latencyMs": latency_ms,
            "turnCount": session.turn_count,
            "timing": timer.result(),
        }
