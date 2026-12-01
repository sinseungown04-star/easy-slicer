# Downloads the slicing engine (OrcaSlicer v2.5.3 Windows x64 portable, AGPL-3.0, unmodified)
# from the official GitHub release and unpacks it into <app folder>\engine.
# Used automatically by server.ps1 when engine\orca-slicer.exe is missing
# (e.g. the folder was copied to another PC without the big engine folder).
# The x64 build also runs on Windows-on-ARM laptops (emulation).
# Keep this file ASCII-only (Windows PowerShell 5.1).
param([string]$Target = (Join-Path (Split-Path $PSScriptRoot -Parent) "engine"))
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$url  = "https://github.com/OrcaSlicer/OrcaSlicer/releases/download/v2.5.3/OrcaSlicer_Windows_V2.5.3_x64_portable.zip"
$size = 202093883
$work = Join-Path ([IO.Path]::GetTempPath()) ("easy-slicer-engine-" + [guid]::NewGuid().ToString("N").Substring(0, 8))
$zip  = Join-Path $work "engine.zip"
New-Item -ItemType Directory -Force $work | Out-Null

try {
  Write-Host ""
  Write-Host "[Easy Slicer] Downloading the slicing engine (about 200 MB, first time only)..."
  Write-Host "  $url"
  $curl = Join-Path $env:SystemRoot "System32\curl.exe"
  if (Test-Path $curl) {
    & $curl -L --fail --retry 3 --progress-bar -o $zip $url
    if ($LASTEXITCODE -ne 0) { throw "download failed (curl exit $LASTEXITCODE)" }
  } else {
    (New-Object Net.WebClient).DownloadFile($url, $zip)
  }
  $got = (Get-Item $zip).Length
  if ($got -ne $size) { throw "download incomplete ($got of $size bytes)" }

  Write-Host "[Easy Slicer] Unpacking..."
  $unz = Join-Path $work "unz"
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [IO.Compression.ZipFile]::ExtractToDirectory($zip, $unz)
  $exe = Get-ChildItem $unz -Recurse -Filter "orca-slicer.exe" | Select-Object -First 1
  if (-not $exe) { throw "orca-slicer.exe not found in the download" }

  New-Item -ItemType Directory -Force $Target | Out-Null
  Get-ChildItem $exe.Directory.FullName -Force | ForEach-Object {
    $dest = Join-Path $Target $_.Name
    if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }
    Move-Item $_.FullName $dest
  }
  Get-ChildItem $Target -Recurse -File | Unblock-File -ErrorAction SilentlyContinue
  if (-not (Test-Path (Join-Path $Target "orca-slicer.exe"))) { throw "engine install failed" }
  Write-Host "[Easy Slicer] Engine ready: $Target"
  exit 0
} catch {
  Write-Host ""
  Write-Host "[Easy Slicer] Could not get the engine: $_" -ForegroundColor Red
  Write-Host "  Check the internet connection and run start.bat again."
  Write-Host "  Or copy the 'engine' folder from the other computer into this folder."
  exit 1
} finally {
  Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
}
