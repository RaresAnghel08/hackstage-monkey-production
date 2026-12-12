<#
.SYNOPSIS
  Starts the full local pipeline for a self-test with your own face:
  capture service (dev UI, demo consent mode) on 127.0.0.1:8100 and the generation server
  on 127.0.0.1:8200. Open http://localhost:8100/dev/ when it is up.

.PARAMETER Provider
  mock (default): no credentials, the "generated" image is your front reference.
  higgsfield-soul2: real generation; set $env:HF_KEY = "KEY_ID:KEY_SECRET" first.

  All local data (frames, references, drafts) is deleted when the servers stop.
#>
param([ValidateSet("mock", "higgsfield-soul2")][string]$Provider = "mock")
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

if ($Provider -eq "higgsfield-soul2" -and -not ($env:HF_KEY -or $env:HF_CREDENTIALS)) {
  throw "Set `$env:HF_KEY = 'KEY_ID:KEY_SECRET' before using higgsfield-soul2."
}
$model = Join-Path $root "services/capture/models/face_landmarker.task"
if (-not (Test-Path $model)) {
  throw "MediaPipe model missing. Run: services\capture\.venv\Scripts\python -m capture.cli fetch-model"
}

$env:CAPTURE_INTERNAL_TOKEN = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24))
$env:DEMO_CONSENT_MODE = "true"
$env:CAPTURE_DEV_UI = "true"
$env:CAPTURE_STORAGE_ROOT = Join-Path $root "services/capture/.capture-data"
$env:GENERATION_PROVIDER = $Provider
$env:GENERATION_DRAFTS_DIR = Join-Path $root "packages/generation/.drafts"
$env:CAPTURE_URL = "http://127.0.0.1:8100"
$env:GENERATION_URL = "http://localhost:8200"

$gen = Start-Process -FilePath "cmd.exe" -ArgumentList "/c", "pnpm", "dev" `
  -WorkingDirectory (Join-Path $root "packages/generation") -NoNewWindow -PassThru
try {
  Write-Host "Open http://localhost:8100/dev/ (generation: $Provider)"
  Push-Location (Join-Path $root "services/capture")
  & .\.venv\Scripts\uvicorn.exe capture.app:create_default_app --factory --host 127.0.0.1 --port 8100
} finally {
  Pop-Location
  taskkill /PID $gen.Id /T /F 2>$null | Out-Null
  Remove-Item -Recurse -Force $env:GENERATION_DRAFTS_DIR -ErrorAction SilentlyContinue
}
