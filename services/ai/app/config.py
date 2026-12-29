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
    mobile_session_token: str
    mobile_agent_id: str
    mobile_business_id: str
    mobile_api_url: str
    mobile_api_token: str
    mobile_tenant_id: str
    mobile_enabled_actions: tuple[str, ...]
    api_key: str
    cors_origins: tuple[str, ...]
    request_rate_limit: int
    request_rate_window: int
    max_concurrency: int
    metrics_retention: int
    stt_chunk_seconds: float
    llm_stream: bool
    tts_chunk_chars: int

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
            mobile_session_token=os.getenv("MOBILE_SESSION_TOKEN", "change_me_local_only"),
            mobile_agent_id=os.getenv("MOBILE_AGENT_ID", "mobile-agent"),
            mobile_business_id=os.getenv("MOBILE_BUSINESS_ID", "gym"),
            mobile_api_url=os.getenv("MOBILE_API_URL", "http://localhost:9000"),
            mobile_api_token=os.getenv("MOBILE_API_TOKEN", "change_me_local_only"),
            mobile_tenant_id=os.getenv("MOBILE_TENANT_ID", "demo"),
            mobile_enabled_actions=tuple(
                action.strip()
                for action in os.getenv(
                    "MOBILE_ENABLED_ACTIONS",
                    "gym_hours,gym_memberships,gym_trial_enquiry",
                ).split(",")
                if action.strip()
            ),
            api_key=os.getenv("AI_API_KEY", ""),
            cors_origins=tuple(
                origin.strip()
                for origin in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")
                if origin.strip()
            ),
            request_rate_limit=int(os.getenv("REQUEST_RATE_LIMIT", "60")),
            request_rate_window=int(os.getenv("REQUEST_RATE_WINDOW", "60")),
            max_concurrency=int(os.getenv("MAX_CONCURRENT_REQUESTS", "20")),
            metrics_retention=int(os.getenv("METRICS_RETENTION", "1000")),
            stt_chunk_seconds=float(os.getenv("STT_CHUNK_SECONDS", "1.5")),
            llm_stream=os.getenv("LLM_STREAM", "true").lower() == "true",
            tts_chunk_chars=int(os.getenv("TTS_CHUNK_CHARS", "180")),
        )
