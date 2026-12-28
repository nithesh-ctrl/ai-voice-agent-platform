param(
  [Parameter(Mandatory = $true)][string]$BackupFile
)

if (-not (Test-Path $BackupFile)) { throw "Backup file not found: $BackupFile" }
Get-Content $BackupFile | docker compose exec -T postgres psql -U "$env:POSTGRES_USER" -d "$env:POSTGRES_DB"
if ($LASTEXITCODE -ne 0) { throw "PostgreSQL restore failed." }
Write-Host "Restore completed from $BackupFile"
