param(
  [ValidateSet("dev", "build", "check")]
  [string]$Mode = "dev"
)

$ErrorActionPreference = "Stop"
$originalPath = $env:Path

$vswhere = Join-Path ${env:ProgramFiles(x86)} "Microsoft Visual Studio\Installer\vswhere.exe"
if (-not (Test-Path $vswhere)) {
  throw "Visual Studio Build Tools were not found. Install Microsoft.VisualStudio.2022.BuildTools with the C++ workload."
}

$installPath = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if (-not $installPath) {
  throw "The Visual Studio C++ toolchain was not found. Install the VC Tools workload."
}

$devShell = Join-Path $installPath "Common7\Tools\Launch-VsDevShell.ps1"
& $devShell -Arch amd64 -SkipAutomaticLocation

$repoRoot = Split-Path -Parent $PSScriptRoot
$hostRoot = Join-Path $repoRoot "apps\host"
$tauri = Join-Path $repoRoot "node_modules\.bin\tauri.cmd"
if (-not (Test-Path $tauri)) {
  throw "The local Tauri CLI was not found. Run npm install from the repository root."
}

$env:Path = (Join-Path $repoRoot "node_modules\.bin") + ";" + (Join-Path $hostRoot "node_modules\.bin") + ";" + $env:Path

try {
  switch ($Mode) {
    "dev" {
      Push-Location $hostRoot
      try { & $tauri dev } finally { Pop-Location }
    }
    "build" {
      Push-Location $hostRoot
      try { & $tauri build } finally { Pop-Location }
    }
    "check" { cargo check --manifest-path (Join-Path $hostRoot "src-tauri\Cargo.toml") }
  }
} finally {
  $env:Path = $originalPath
}
