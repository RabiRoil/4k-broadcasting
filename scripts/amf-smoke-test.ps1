param(
  [int]$DurationSeconds = 5,
  [string]$Output = "artifacts/amf-smoke-test.mp4",
  [string]$Bitrate = "35000k"
)

$ErrorActionPreference = "Stop"

if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) {
  throw "ffmpeg is required on PATH."
}

$outputDirectory = Split-Path -Parent $Output
if ($outputDirectory) {
  New-Item -ItemType Directory -Force -Path $outputDirectory | Out-Null
}

ffmpeg `
  -hide_banner `
  -y `
  -f lavfi `
  -i "testsrc2=size=3840x2160:rate=60" `
  -t $DurationSeconds `
  -c:v h264_amf `
  -usage lowlatency `
  -quality speed `
  -rc cbr `
  -b:v $Bitrate `
  -maxrate $Bitrate `
  -bufsize $Bitrate `
  -g 60 `
  -bf 0 `
  -pix_fmt yuv420p `
  $Output

Write-Host "Wrote $Output"
