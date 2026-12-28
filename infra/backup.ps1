param(
  [string]$Output = "backup-$((Get-Date).ToString('yyyyMMdd-HHmmss')).sql"
)

docker compose exec -T postgres pg_dump -U "$env:POSTGRES_USER" -d "$env:POSTGRES_DB" --clean --if-exists > $Output
if ($LASTEXITCODE -ne 0) { throw "PostgreSQL backup failed." }
Write-Host "Backup written to $Output"
