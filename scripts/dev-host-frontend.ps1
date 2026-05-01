$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$hostRoot = Join-Path $repoRoot "apps\host"
$vite = Join-Path $repoRoot "node_modules\.bin\vite.cmd"

if (-not (Test-Path $vite)) {
  throw "Vite was not found. Run npm install from the repository root."
}

Push-Location $hostRoot
try {
  & $vite --host 0.0.0.0 --port 5174
} finally {
  Pop-Location
}
