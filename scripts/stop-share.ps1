$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $repoRoot "artifacts\share"
$pidFile = Join-Path $logDir "processes.json"

if (-not (Test-Path $pidFile)) {
  Write-Host "No share process file found. Nothing to stop."
  exit 0
}

$processes = Get-Content $pidFile -Raw | ConvertFrom-Json
foreach ($processInfo in $processes) {
  $process = Get-Process -Id $processInfo.id -ErrorAction SilentlyContinue
  if ($process) {
    Write-Host "Stopping $($processInfo.name) ($($processInfo.id))"
    Stop-Process -Id $processInfo.id -Force -ErrorAction SilentlyContinue
  }
}

Remove-Item -Force -ErrorAction SilentlyContinue $pidFile
Write-Host "Sharing processes stopped."
