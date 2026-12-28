# Sprint 3 Business Integration Guide

## Adapter contract

Every adapter implements `schemas` and `execute`. The registry isolates adapters from the core call, STT, LLM, and TTS pipeline.

## Configure an agent

```powershell
curl.exe -X POST http://localhost:8000/v1/business/config `
  -H "Content-Type: application/json" `
  -d '{\"agent_id\":\"gym-demo\",\"business_id\":\"gym\",\"system_prompt\":\"Gym assistant\",\"enabled_actions\":[\"gym_hours\",\"gym_memberships\",\"gym_trial_enquiry\"],\"api_base_url\":\"http://localhost:9000\",\"api_token\":\"local-secret\",\"tenant_id\":\"demo\"}'
```

## Execute a read action

```powershell
curl.exe -X POST http://localhost:8000/v1/business/action `
  -H "Content-Type: application/json" `
  -d '{\"agent_id\":\"gym-demo\",\"action\":\"gym_hours\",\"entities\":{},\"confirmed\":false}'
```

## Execute the confirmed write workflow

The write workflow requires `name`, `phone`, `preferred_day`, and `confirmed=true`.

```powershell
curl.exe -X POST http://localhost:8000/v1/business/action `
  -H "Content-Type: application/json" `
  -d '{\"agent_id\":\"gym-demo\",\"action\":\"gym_trial_enquiry\",\"entities\":{\"name\":\"Sample\",\"phone\":\"123\",\"preferred_day\":\"Monday\"},\"confirmed\":true}'
```

## Safety and observability

- The API token is sent only to the configured business API.
- Correlation IDs are generated per request.
- Logs exclude sensitive request payloads.
- Write actions require explicit confirmation.
- Idempotency keys prevent duplicate trial enquiries.
- Unknown actions, disabled actions, invalid input, timeout, unavailable API, and invalid response return safe error codes.

## Add another adapter

1. Create a `BusinessAdapter` implementation.
2. Define `ActionSchema` entries.
3. Register it with `AdapterRegistry`.
4. Add a contract test.
5. Configure a new agent with enabled actions.

## Run the automated acceptance tests

```powershell
cd D:\Project\ai-voice-agent-platform\services\ai
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

The tests cover session isolation, enabled-action restrictions, safe unknown actions, missing input, audit redaction, and adapter extensibility.
