param(
  [switch]$SkipDevice
)

docker compose config --quiet
if ($LASTEXITCODE -ne 0) { throw "Compose validation failed." }

Push-Location services/signaling
npm test
if ($LASTEXITCODE -ne 0) { throw "Signaling tests failed." }
Pop-Location

Push-Location services/ai
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
if ($LASTEXITCODE -ne 0) { throw "AI tests failed." }
Pop-Location

Push-Location apps/web
npm run build
if ($LASTEXITCODE -ne 0) { throw "Web build failed." }
Pop-Location

Push-Location apps/mobile
npm run validate
if ($LASTEXITCODE -ne 0) { throw "Mobile validation failed." }
Pop-Location

Write-Host "Release candidate checks passed."
