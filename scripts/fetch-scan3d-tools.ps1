<#
.SYNOPSIS
  One-time setup for the full-head 3D scan (ADR capture-0008), CPU only, free tools:
  COLMAP 4.2.1 (no CUDA, BSD) and OpenMVS v2.4.0 (AGPL-3.0) from their official GitHub
  releases, into services/capture/tools (ignored by git), plus the MediaPipe models.
#>
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$tools = Join-Path $root "services/capture/tools"
$tmp = Join-Path ([IO.Path]::GetTempPath()) ("statueto-tools-" + [Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force $tmp, $tools | Out-Null

$downloads = @(
  @{ Name = "colmap";  Url = "https://github.com/colmap/colmap/releases/download/4.2.1/colmap-x64-windows-nocuda.zip" },
  @{ Name = "openmvs"; Url = "https://github.com/cdcseacave/openMVS/releases/download/v2.4.0/OpenMVS_Windows_x64.zip" }
)
try {
  foreach ($d in $downloads) {
    $dest = Join-Path $tools $d.Name
    if (Test-Path $dest) { Write-Host "$($d.Name): already installed"; continue }
    $zip = Join-Path $tmp "$($d.Name).zip"
    Write-Host "Downloading $($d.Url)"
    Invoke-WebRequest -Uri $d.Url -OutFile $zip -UseBasicParsing
    Expand-Archive -Path $zip -DestinationPath $dest
  }
} finally {
  Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}

Push-Location (Join-Path $root "services/capture")
try { & .\.venv\Scripts\python.exe -m capture.cli fetch-model } finally { Pop-Location }
Write-Host "3D scan tools ready in $tools"
