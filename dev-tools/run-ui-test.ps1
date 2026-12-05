# Headless UI test for Easy Slicer (no Chrome extension needed).
# Usage:  powershell -ExecutionPolicy Bypass -File dev-tools\run-ui-test.ps1 [-Harness harness-basic.html] [-Port 8100]
# - Copies the harness page + cube.stl into jobs\_test (served by the app server)
# - Runs headless Edge, collects log lines the page POSTs to http://localhost:8199
# - Saves a screenshot (dev-tools\last-test.png) and cleans up jobs\_test and the Edge profile
param([string]$Harness = "harness-basic.html", [int]$Port = 8100, [int]$TimeoutSec = 150, [int]$CdpPort = 9399)
$ErrorActionPreference = "Stop"
$dev = $PSScriptRoot
$root = Split-Path $dev -Parent
$test = Join-Path $root "jobs\_test"
New-Item -ItemType Directory -Force $test | Out-Null
Copy-Item (Join-Path $dev $Harness) (Join-Path $test "harness.html") -Force
Copy-Item (Join-Path $dev "cube.stl") (Join-Path $test "cube.stl") -Force

$log = Join-Path $dev "harness-log.txt"
Set-Content $log "" -Encoding UTF8
$sink = Start-Process powershell -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$dev\logsink.ps1`"" -PassThru -WindowStyle Hidden
Start-Sleep 2

$edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
$prof = Join-Path $env:TEMP "easy-slicer-edge-test"
$e = Start-Process $edge -PassThru -ArgumentList "--headless=new --user-data-dir=`"$prof`" --no-first-run --disable-sync --use-angle=swiftshader --enable-unsafe-swiftshader --window-size=1400,880 --remote-debugging-port=$CdpPort http://localhost:$Port/jobs/_test/harness.html"
$dragsDone = 0
for ($i = 0; $i -lt $TimeoutSec; $i++) {
  Start-Sleep 1
  $t = Get-Content $log -Raw -Encoding UTF8
  # a harness can log "DRAG x1 y1 x2 y2" (several times, one after another) to request real mouse drags
  $drags = [regex]::Matches("$t", "DRAG (\d+) (\d+) (\d+) (\d+)")
  for ($k = $dragsDone; $k -lt $drags.Count; $k++) {
    $g = $drags[$k].Groups
    & "$dev\cdpdrag.ps1" -Port $CdpPort -X1 $g[1].Value -Y1 $g[2].Value -X2 $g[3].Value -Y2 $g[4].Value | Out-Null
  }
  $dragsDone = $drags.Count
  if ($t -match "DONE") { break }
}
Get-Content $log -Encoding UTF8
try { & "$dev\shot.ps1" -Port $CdpPort -Out (Join-Path $dev "last-test.png") } catch { Write-Host "screenshot failed: $_" }

Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -match "easy-slicer-edge-test" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
try { Stop-Process -Id $sink.Id -Force -ErrorAction Stop } catch {}
Start-Sleep 2
Remove-Item $prof -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item $test -Recurse -Force -ErrorAction SilentlyContinue   # only the test folder - never the user's jobs
