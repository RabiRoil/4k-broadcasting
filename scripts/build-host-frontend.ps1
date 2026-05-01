$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$hostRoot = Join-Path $repoRoot "apps\host"
$tsc = Join-Path $repoRoot "node_modules\.bin\tsc.cmd"
$vite = Join-Path $repoRoot "node_modules\.bin\vite.cmd"

if (-not (Test-Path $tsc)) {
  throw "TypeScript was not found. Run npm install from the repository root."
}

if (-not (Test-Path $vite)) {
  throw "Vite was not found. Run npm install from the repository root."
}

Push-Location $hostRoot
try {
  & $tsc -b
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  & $vite build
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
  Pop-Location
}
