# Voice Agent Platform

A self-hosted, reusable AI voice-agent foundation.

## MVP scope

- **Web client:** Next.js browser microphone and WebRTC caller-to-caller proof of concept.
- **Mobile client:** Expo/React Native Android/iOS call client with session entry, WebRTC, transcript and business workflow.
- **Signaling:** Node.js, TypeScript and WebSocket room signaling (offer/answer/ICE relay).
- **AI service:** Python FastAPI health endpoint and Ollama chat adapter.
- **Infrastructure:** PostgreSQL, Redis, Ollama and coturn via Docker Compose.
- **Business layer:** provider interface for future domain workflows (Gym adapter stub included).

> This is an initial scaffold, not a production-ready voice agent. The live browser media is not yet bridged into the AI service. Authentication, real-time audio-to-AI, VAD/STT/TTS, Tamil model evaluation, observability and deployment hardening remain follow-up work.

## Prerequisites

- Docker Desktop + Docker Compose
- Node.js 22+, npm 10+
- Python 3.11+

## Start infrastructure

```bash
cp .env.example .env
docker compose up -d postgres redis ollama coturn
docker exec -it voice-agent-ollama ollama pull qwen2.5:3b
```

## Run signaling

```bash
cd services/signaling
npm install
npm run dev
```

WebSocket endpoint: `ws://localhost:8080`. Supported messages: `join`, `offer`, `answer`, `ice-candidate`, `leave`, `ping`.

Run the repeatable signaling integration checks:

```bash
npm test
```

## Run AI service

```bash
cd services/ai
python -m venv .venv
# Windows PowerShell: .venv\\Scripts\\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Health: `http://localhost:8000/health`. Chat endpoint: `POST http://localhost:8000/v1/chat`.

The AI service also accepts browser PCM audio at `ws://localhost:8000/v1/audio/ws/<session-id>`.
It performs RMS VAD, faster-whisper transcription, Ollama response generation, and Piper synthesis.
The browser sends the active microphone stream to this endpoint and plays the returned WAV response.

## Run web client

```bash
cd apps/web
npm install
npm run dev
```

Open `http://localhost:3000` in two browser windows/devices and join the same room. Use headphones. The demo uses a public STUN server; configure authenticated coturn credentials before production use.

## Run mobile client

```bash
cd apps/mobile
npm install
npx expo prebuild
npx expo run:android
```

For iOS, run `npx expo run:ios` on macOS. Expo Go does not include `react-native-webrtc`; use a development build.

See [apps/mobile/README.md](apps/mobile/README.md) and [docs/sprint-4-mobile-guide.md](docs/sprint-4-mobile-guide.md).

## Production/release operations

See [docs/sprint-5-release-guide.md](docs/sprint-5-release-guide.md) for environment deployment, migration, backup/restore, authorization, rate limiting, metrics, performance and release-candidate checks.

For a visual, step-by-step project stack and run guide, open [the project guide](docs/project-guide.html).

## Architecture

```text
Browser A / Browser B
  | WebRTC media (caller-to-caller demo)
  | WebSocket signaling
  v
Node.js Signaling Server ---- Redis (future room/session scaling)
  |
  +---- AI Service (FastAPI) ---- Ollama (local LLM)
  |         |-- VAD / STT adapters (planned)
  |         |-- TTS adapter (planned)
  |         +-- Business Adapter API
  |                    +-- PostgreSQL (planned persistence)
  |
  +---- coturn (TURN relay)
```

## Developer ownership

- **Nithesh:** signaling, web client, data model, business API and integration.
- **Aravind:** audio pipeline, VAD, STT, LLM, TTS and AI orchestration.
- **Both:** integration tests, performance, security review and deployment.

## Security before public deployment

- Add authentication and authorize room membership.
- Use HTTPS/WSS and TURN REST credentials; never expose static TURN passwords.
- Add rate limits, payload validation, CORS allowlists and structured audit logs.
- Obtain consent before processing sensitive audio/transcripts with external services.
- Configure backups, monitoring, retention and deletion policies.
