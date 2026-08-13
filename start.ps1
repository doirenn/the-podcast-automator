$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

$nodeDir = "C:\Program Files\nodejs"
if (Test-Path "$nodeDir\node.exe") {
  $env:Path = "$nodeDir;" + $env:Path
}

# Refresh machine/user PATH (picks up FFmpeg after winget install)
$env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" +
  [System.Environment]::GetEnvironmentVariable("Path", "User") + ";" +
  $env:Path

Write-Host "Node:" (node -v)
Write-Host "npm:" (npm -v)

try {
  $ff = ffmpeg -version 2>&1 | Select-Object -First 1
  Write-Host "FFmpeg: $ff"
} catch {
  Write-Host "WARNING: ffmpeg not found in PATH. Install with: winget install Gyan.FFmpeg"
}

if (-not (Test-Path ".\.env")) {
  Copy-Item ".\.env.example" ".\.env"
  Write-Host "Created .env from .env.example — add your GEMINI_API_KEY before generating assets."
}

$envText = Get-Content ".\.env" -Raw
if ($envText -match "GEMINI_API_KEY=\s*$" -or $envText -notmatch "GEMINI_API_KEY=.+") {
  Write-Host "Mode: LOCAL (no Gemini key) — frame + background without API"
} else {
  Write-Host "Mode: GEMINI key detected (unless AI_PROVIDER=local)"
}

if (-not (Test-Path ".\node_modules")) {
  Write-Host "Installing dependencies..."
  npm install
}

Write-Host "Starting The Podcast Automator on http://localhost:3000"
npm run dev
