param(
  [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $repoRoot "artifacts\share"
$pidFile = Join-Path $logDir "processes.json"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$startedProcesses = @()

function Refresh-Path {
  $env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")
}

function Test-Port([int]$Port) {
  $client = New-Object Net.Sockets.TcpClient
  try {
    $result = $client.BeginConnect("127.0.0.1", $Port, $null, $null)
    if (-not $result.AsyncWaitHandle.WaitOne(250)) { return $false }
    $client.EndConnect($result)
    return $true
  } catch {
    return $false
  } finally {
    $client.Close()
  }
}

function Start-ManagedProcess([string]$Name, [string]$Command, [string]$Arguments) {
  $stdout = Join-Path $logDir "$Name.out.log"
  $stderr = Join-Path $logDir "$Name.err.log"
  Remove-Item -Force -ErrorAction SilentlyContinue $stdout, $stderr
  $process = Start-Process -FilePath $Command -ArgumentList $Arguments -WorkingDirectory $repoRoot -RedirectStandardOutput $stdout -RedirectStandardError $stderr -WindowStyle Minimized -PassThru
  $script:startedProcesses += [pscustomobject]@{ name = $Name; id = $process.Id }
}

function Wait-ForPort([int]$Port, [string]$Name) {
  for ($attempt = 0; $attempt -lt 80; $attempt++) {
    if (Test-Port $Port) { return }
    Start-Sleep -Milliseconds 250
  }
  throw "$Name did not open port $Port. Check logs in $logDir."
}

function Wait-ForTunnelUrl([string]$Name) {
  $stdout = Join-Path $logDir "$Name.out.log"
  $stderr = Join-Path $logDir "$Name.err.log"
  for ($attempt = 0; $attempt -lt 120; $attempt++) {
    $content = ""
    if (Test-Path $stdout) { $content += Get-Content $stdout -Raw -ErrorAction SilentlyContinue }
    if (Test-Path $stderr) { $content += Get-Content $stderr -Raw -ErrorAction SilentlyContinue }
    $match = [regex]::Match($content, "https://[-a-z0-9]+\.trycloudflare\.com")
    if ($match.Success) { return $match.Value }
    Start-Sleep -Milliseconds 500
  }
  throw "Cloudflare tunnel for $Name did not produce a public URL. Check logs in $logDir."
}

Refresh-Path

if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
  throw "npm was not found on PATH. Install Node.js 20 or newer."
}

if (-not (Get-Command cloudflared -ErrorAction SilentlyContinue)) {
  throw "cloudflared was not found. Install it with: winget install --id Cloudflare.cloudflared -e"
}

if (-not (Test-Path (Join-Path $repoRoot "node_modules"))) {
  npm install
}

if (-not (Test-Port 8787)) {
  Start-ManagedProcess "signal" "powershell" "-NoProfile -ExecutionPolicy Bypass -Command npm run dev:signal"
}

if (-not (Test-Port 5173)) {
  Start-ManagedProcess "viewer" "powershell" "-NoProfile -ExecutionPolicy Bypass -Command npm run dev:viewer"
}

if (-not (Test-Port 5174)) {
  Start-ManagedProcess "host" "powershell" "-NoProfile -ExecutionPolicy Bypass -Command npm run dev:host"
}

Wait-ForPort 8787 "Signalling server"
Wait-ForPort 5173 "Viewer app"
Wait-ForPort 5174 "Host app"

Start-ManagedProcess "viewer-tunnel" "cloudflared" "tunnel --url http://localhost:5173 --no-autoupdate"
Start-ManagedProcess "signal-tunnel" "cloudflared" "tunnel --url http://localhost:8787 --no-autoupdate"

$viewerPublicUrl = Wait-ForTunnelUrl "viewer-tunnel"
$signalPublicHttpUrl = Wait-ForTunnelUrl "signal-tunnel"
$signalPublicWsUrl = $signalPublicHttpUrl -replace "^https://", "wss://"

$hostUrl = "http://localhost:5174/?signalUrl=ws%3A%2F%2Flocalhost%3A8787&publicSignalUrl=$([uri]::EscapeDataString($signalPublicWsUrl))&viewerUrl=$([uri]::EscapeDataString($viewerPublicUrl))"

Write-Host ""
Write-Host "4K Broadcast is ready."
Write-Host ""
Write-Host "1. The host page will open on this PC."
Write-Host "2. Click Room."
Write-Host "3. Copy the generated link and send it to your friend."
Write-Host "4. Click Start and choose the screen/window to share."
Write-Host ""
Write-Host "Public viewer URL: $viewerPublicUrl"
Write-Host "Public signalling URL: $signalPublicWsUrl"
Write-Host "Host page: $hostUrl"
Write-Host "Logs: $logDir"
Write-Host ""
$startedProcesses | ConvertTo-Json | Set-Content -Path $pidFile -Encoding UTF8
Write-Host "Keep this window open while streaming. Stop sharing with: .\scripts\stop-share.ps1"

if (-not $NoBrowser) {
  Start-Process $hostUrl
}

