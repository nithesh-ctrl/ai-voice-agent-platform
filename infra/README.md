# Infrastructure notes

For local development, `docker-compose.yml` runs PostgreSQL, Redis, Ollama and coturn.

Before exposing coturn publicly, configure TLS, firewall rules, authenticated short-lived TURN credentials and the correct external/public IP mapping. Do not deploy the sample static username/password from `.env.example`.
