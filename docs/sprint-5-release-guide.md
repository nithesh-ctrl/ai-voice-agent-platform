# Sprint 5 Release and Operations Guide

## Environments

Use one environment file per target:

- `.env.dev`
- `.env.staging`
- `.env.production`

The deployment script copies the selected file to `.env`, builds the web, signaling and AI images, and starts the stack.

```powershell
.\infra\deploy.ps1 -Environment dev
```

## Database migrations and recovery

Versioned SQL migrations live in `infra/migrations`. Apply the initial migration:

```powershell
Get-Content infra\migrations\001_initial.sql | docker compose exec -T postgres psql -U voiceagent -d voiceagent
```

Create a backup:

```powershell
.\infra\backup.ps1
```

Restore a backup:

```powershell
.\infra\restore.ps1 -BackupFile .\backup-YYYYMMDD-HHmmss.sql
```

Redis is configured with append-only persistence. Session and cache data are disposable; PostgreSQL contains durable configuration/audit records.

## Authentication and tenant isolation

Set `AI_API_KEY` to require bearer authorization on chat, business configuration and business action endpoints. Keep `MOBILE_SESSION_TOKEN` separate from the API key.

Every business action is resolved through the agent configuration and tenant-scoped enabled-action list. Unauthorized and cross-tenant requests fail with explicit error codes.

## Rate limits and concurrency

Configure:

- `REQUEST_RATE_LIMIT`
- `REQUEST_RATE_WINDOW`
- `MAX_CONCURRENT_REQUESTS`
- `SIGNALING_RATE_LIMIT`
- `SIGNALING_RATE_WINDOW_MS`

Over-limit requests return `429` or `RATE_LIMITED`. AI and business dependencies use timeouts and safe error responses.

## Observability

- `GET /health` reports dependency and readiness status.
- `GET /metrics` exposes correlation IDs, route, status and latency.
- `GET /v1/business/audit/{session_id}` exposes redacted action audit events.
- `X-Correlation-ID` is returned for HTTP requests.

Sensitive audio, transcripts and tokens are not included in the metrics/audit payload.

## Performance baseline

Run:

```powershell
cd services\ai
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

The benchmark test records VAD processing time. The live acceptance guide records end-to-end STT, LLM, TTS and playback latency under the agreed concurrency target.

## Release candidate

Run:

```powershell
.\infra\release-check.ps1
```

The script validates Compose, runs signaling tests, AI tests, web build and mobile validation. Open defects are triaged before release.

## Rollback

Set the previous image tag in the environment file, then rerun deployment. Restore PostgreSQL with `infra\restore.ps1` when the schema/data changed.

## Known limitations

- This repository is a local/release-candidate foundation, not a managed production hosting platform.
- Production HTTPS/WSS, TURN REST credentials, secret-manager integration and external identity-provider selection remain deployment decisions.
