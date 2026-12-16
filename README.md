# AI Voice Agent Platform

A self-hosted foundation for a real-time AI voice agent platform.

## Repository status

This repository contains the initial application scaffold. Review the service READMEs and `.env.example` before running locally.

## Structure

- `apps/web` — web application
- `services/signaling` — real-time signaling service
- `services/ai` — AI/business logic service
- `infra` — infrastructure notes
- `docker-compose.yml` — local service orchestration

## Getting started

1. Copy `.env.example` to `.env` and configure the required values.
2. Review each service's README/package requirements.
3. Start the stack with Docker Compose once the required environment values are configured.

> This is an initial scaffold, not a production-ready deployment. Configure secrets, authentication, observability, scaling, and provider integrations before production use.
