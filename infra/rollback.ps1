param(
  [Parameter(Mandatory = $true)][string]$ImageTag
)

docker compose pull
docker compose up -d --force-recreate --remove-orphans
Write-Host "Rollback target $ImageTag requires the environment image tag to be set in .env before rerunning."
