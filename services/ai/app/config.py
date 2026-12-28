from dataclasses import dataclass
import os


@dataclass(frozen=True)
class Settings:
    ollama_url: str
    ollama_model: str
    ollama_timeout: float
    whisper_model: str
    whisper_device: str
    whisper_language: str
    vad_threshold: float
    vad_silence_ms: int
    piper_bin: str
    piper_model: str
    sample_rate: int

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(
            ollama_url=os.getenv("OLLAMA_URL", "http://localhost:11434").rstrip("/"),
            ollama_model=os.getenv("OLLAMA_MODEL", "qwen2.5:3b"),
            ollama_timeout=float(os.getenv("OLLAMA_TIMEOUT", "90")),
            whisper_model=os.getenv("WHISPER_MODEL", "base"),
            whisper_device=os.getenv("WHISPER_DEVICE", "cpu"),
            whisper_language=os.getenv("WHISPER_LANGUAGE", "en"),
            vad_threshold=float(os.getenv("VAD_THRESHOLD", "0.035")),
            vad_silence_ms=int(os.getenv("VAD_SILENCE_MS", "700")),
            piper_bin=os.getenv("PIPER_BIN", "piper"),
            piper_model=os.getenv("PIPER_MODEL", ""),
            sample_rate=int(os.getenv("AUDIO_SAMPLE_RATE", "16000")),
        )
