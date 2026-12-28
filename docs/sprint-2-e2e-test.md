# Sprint 2 End-to-End Test Guide

## What this test proves

The test harness verifies that one session can complete ten consecutive voice turns without mixing another session's audio. It also verifies silence/no-speech cleanup and session restart cleanup.

## Run the automated harness

```powershell
cd D:\Project\ai-voice-agent-platform\services\ai
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

The test reports VAD, session isolation, ten-turn continuity, and cleanup behavior.

## Run the live browser demo

1. Start Ollama and pull `qwen2.5:3b`.
2. Start the AI service:

```powershell
cd D:\Project\ai-voice-agent-platform\services\ai
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

3. Start the signaling server and web app.
4. Open two browser windows and join the same room.
5. Speak ten consecutive turns in the sender browser.
6. Confirm the receiver sees the transcript and hears the AI response.
7. Check `http://localhost:8000/v1/sessions/<session-id>/metrics` for turn count and latency.

## Resilience scenarios

- **Silence:** no transcript request is created.
- **No speech:** the service returns `no-speech`.
- **Model unavailable:** the WebSocket returns `pipeline-error`.
- **Service restart:** the browser reconnects through a new WebSocket session.
- **Session cleanup:** leaving closes the browser capture and the server removes the session.

## Known limitations

- Piper requires a configured `PIPER_MODEL` and executable.
- The browser sends PCM to the AI service; the current WebRTC call does not forward remote peer audio to the AI service.
- Full 10-turn browser audio testing and target-machine latency measurement must be recorded during manual acceptance.
