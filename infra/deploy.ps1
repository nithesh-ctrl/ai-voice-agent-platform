param(
  [ValidateSet("dev", "staging", "production")][string]$Environment = "dev"
)

$envFile = ".env.$Environment"
if (-not (Test-Path $envFile)) { throw "Missing environment file: $envFile" }
Copy-Item $envFile .env -Force
docker compose build --pull web signaling ai
docker compose up -d postgres redis ollama web signaling ai coturn
docker compose ps
