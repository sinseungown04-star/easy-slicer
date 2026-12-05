# Easy Slicer - local server (localhost only).
# Serves the web UI and runs the OrcaSlicer engine (AGPL-3.0, unmodified, separate program) via its CLI.
$ErrorActionPreference = "Stop"
$base     = [IO.Path]::GetFullPath($PSScriptRoot)
$appDir   = Join-Path $base "app"
$jobsDir  = Join-Path $base "jobs"
$profiles = Join-Path $base "profiles"
$engine   = Join-Path $base "engine\orca-slicer.exe"
New-Item -ItemType Directory -Force $jobsDir | Out-Null

# ---------- portable self-check (folder copied to another PC / unzipped from a download) ----------
# 1) files from a downloaded zip carry the "downloaded from internet" mark -> Windows may block the engine
try { Get-ChildItem (Join-Path $base "engine"), $appDir, $profiles -File -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue } catch {}
# 2) engine missing or incomplete (big folder not copied) -> download the official build once
# open the UI as its own app window (Edge/Chrome --app: no tabs/address bar); fall back to the default browser
function Open-App([string]$u) {
  if ($env:EASY_SLICER_NO_BROWSER) { return }
  $cands = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
             "$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
             "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe")
  $b = $cands | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
  try { if ($b) { Start-Process $b -ArgumentList "--app=$u", "--window-size=1400,900"; return } } catch {}
  Start-Process $u
}
function Test-Engine { (Test-Path $engine) -and (Test-Path (Join-Path $base "engine\OrcaSlicer.dll")) }
if (-not (Test-Engine)) {
  Write-Host "Slicing engine not found in: $(Join-Path $base 'engine')"
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $base "tools\get-engine.ps1")
  if (-not (Test-Engine)) { Write-Host "Starting without the engine - the app will show what to do." -ForegroundColor Yellow }
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$utf8 = New-Object Text.UTF8Encoding $false

# ---------- simple option -> engine setting mapping ----------
$QUALITY  = @{ fast = "process_fast.json"; normal = "process_normal.json"; fine = "process_fine.json" }
$FILAMENT = @{ PLA = "filament_PLA.json"; PLA_Matte = "filament_PLA_Matte.json"; PETG = "filament_PETG.json" }
$STRENGTH = @{
  low  = @{ wall_loops = "2"; sparse_infill_density = "10%" }
  mid  = @{ wall_loops = "3"; sparse_infill_density = "15%" }
  high = @{ wall_loops = "4"; sparse_infill_density = "30%" }
}
$SUPPORT  = @{
  none  = @{ enable_support = "0" }
  auto  = @{ enable_support = "1"; support_type = "tree(auto)"; support_on_build_plate_only = "0" }
  plate = @{ enable_support = "1"; support_type = "tree(auto)"; support_on_build_plate_only = "1" }
}
$PLATE    = @{ textured = "Textured PEI Plate"; smooth = "High Temp Plate"; cool = "Cool Plate" }
$ADHESION = @{ auto = "auto_brim"; brim = "outer_only"; none = "no_brim" }
# raft = layers printed under the model so it sticks better (value = number of raft layers)
$RAFT     = @{ "0" = @{ raft_layers = "0" }; "3" = @{ raft_layers = "3" }; "5" = @{ raft_layers = "5" } }
# detailed settings (UI "sang-se seol-jeong"): engine keys the browser may override, applied after the simple options.
# process keys go into process.json, filament keys into a per-job copy of the filament profile.
$ADV_P = @('layer_height','initial_layer_print_height','seam_position','ironing_type','fuzzy_skin','elefant_foot_compensation',
  'xy_hole_compensation','xy_contour_compensation','wall_loops','top_shell_layers','bottom_shell_layers','top_surface_pattern',
  'bottom_surface_pattern','wall_generator','wall_infill_order','detect_thin_wall','only_one_wall_top','sparse_infill_density',
  'sparse_infill_pattern','infill_direction','outer_wall_speed','inner_wall_speed','sparse_infill_speed','internal_solid_infill_speed',
  'top_surface_speed','initial_layer_speed','travel_speed','bridge_speed','support_speed','default_acceleration','enable_overhang_speed',
  'enable_support','support_type','support_threshold_angle','support_on_build_plate_only','support_top_z_distance',
  'support_object_xy_distance','support_interface_top_layers','brim_type','brim_width','brim_object_gap','skirt_loops',
  'skirt_distance','raft_layers','spiral_mode','enable_arc_fitting')
$ADV_F = @('nozzle_temperature','nozzle_temperature_initial_layer','fan_min_speed','fan_max_speed','close_fan_the_first_x_layers',
  'overhang_fan_speed','slow_down_layer_time','filament_flow_ratio','filament_max_volumetric_speed','filament_retraction_length',
  'filament_retraction_speed','filament_z_hop')
# one UI field -> bed temperature for every plate type (first layer + other layers)
$BED_KEYS = @('textured_plate_temp','textured_plate_temp_initial_layer','hot_plate_temp','hot_plate_temp_initial_layer',
  'cool_plate_temp','cool_plate_temp_initial_layer')
# set a profile value, keeping the shape the profile uses (some values are lists, one entry per extruder)
function Set-Prop($obj, [string]$k, [string]$v) {
  $old = $obj.$k
  if ($old -is [array]) { $val = @($old | ForEach-Object { $v }) } else { $val = $v }
  $obj | Add-Member -Force NoteProperty $k $val
}
$MIME = @{
  ".html" = "text/html; charset=utf-8"; ".js" = "text/javascript; charset=utf-8"; ".css" = "text/css; charset=utf-8"
  ".json" = "application/json"; ".wasm" = "application/wasm"; ".png" = "image/png"; ".svg" = "image/svg+xml"
  ".3mf" = "application/octet-stream"; ".gcode" = "text/plain"
}

function Send-Bytes($res, [byte[]]$bytes, [string]$type, [int]$code = 200) {
  $res.StatusCode = $code; $res.ContentType = $type
  $res.Headers.Add("Cache-Control", "no-store")
  $res.ContentLength64 = $bytes.Length
  $res.OutputStream.Write($bytes, 0, $bytes.Length)
}
function Send-Json($res, $obj, [int]$code = 200) {
  Send-Bytes $res $utf8.GetBytes(($obj | ConvertTo-Json -Depth 5 -Compress)) "application/json; charset=utf-8" $code
}
function Get-Query($req) {
  $q = @{}
  $s = $req.Url.Query.TrimStart("?")
  if ($s) { foreach ($pair in $s.Split("&")) { $kv = $pair.Split("=", 2); if ($kv.Length -eq 2) { $q[$kv[0]] = [Uri]::UnescapeDataString($kv[1].Replace("+", " ")) } } }
  return $q
}
function Send-File($res, [string]$root, [string]$rel, [string]$downloadName) {
  $path = [IO.Path]::GetFullPath((Join-Path $root $rel))
  if (-not $path.StartsWith($root + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path $path -PathType Leaf)) {
    Send-Bytes $res $utf8.GetBytes("Not found") "text/plain" 404; return
  }
  $ext = [IO.Path]::GetExtension($path).ToLower()
  $type = if ($MIME.ContainsKey($ext)) { $MIME[$ext] } else { "application/octet-stream" }
  if ($downloadName) { $res.Headers.Add("Content-Disposition", "attachment; filename*=UTF-8''" + [Uri]::EscapeDataString($downloadName)) }
  Send-Bytes $res ([IO.File]::ReadAllBytes($path)) $type
}

function Invoke-Slice($req, $res) {
  if (-not (Test-Engine)) { Send-Json $res @{ ok = $false; error = "no_engine" } 500; return }
  $q = Get-Query $req
  $ext = "$($q.ext)".ToLower()
  if (-not $q.raft) { $q.raft = "0" }
  if (-not ($RAFT.Keys -contains $q.raft)) { Send-Json $res @{ ok = $false; error = "bad option: raft" } 400; return }
  foreach ($check in @(@("ext", @("stl","3mf","obj")), @("quality", $QUALITY.Keys), @("filament", $FILAMENT.Keys),
                       @("strength", $STRENGTH.Keys), @("support", $SUPPORT.Keys), @("plate", $PLATE.Keys), @("adhesion", $ADHESION.Keys))) {
    if (-not ($check[1] -contains $q[$check[0]])) { Send-Json $res @{ ok = $false; error = "bad option: $($check[0])" } 400; return }
  }
  # detailed settings: {"key":"value",...}; only whitelisted keys and plain values (numbers, %, words)
  $adv = @{}
  if ($q.adv) {
    try { $parsed = $q.adv | ConvertFrom-Json } catch { Send-Json $res @{ ok = $false; error = "bad option: adv" } 400; return }
    foreach ($pr in $parsed.PSObject.Properties) {
      $k = $pr.Name; $v = "$($pr.Value)"
      if (-not (($ADV_P -contains $k) -or ($ADV_F -contains $k) -or $k -eq 'bed_temperature')) { Send-Json $res @{ ok = $false; error = "bad option: $k" } 400; return }
      if ($v -notmatch '^[A-Za-z0-9_ .%()/\-]{1,40}$') { Send-Json $res @{ ok = $false; error = "bad value: $k" } 400; return }
      $adv[$k] = $v
    }
  }
  $hangul = "" + [char]0xAC00 + "-" + [char]0xD7A3
  $name = ("$($q.name)" -replace ("[^\w\-" + $hangul + "]"), "_")
  if (-not $name) { $name = "model" }
  if ($name.Length -gt 60) { $name = $name.Substring(0, 60) }

  $id  = (Get-Date -Format "yyyyMMdd-HHmmss") + "-" + ([guid]::NewGuid().ToString("N").Substring(0, 6))
  $dir = Join-Path $jobsDir $id
  New-Item -ItemType Directory -Force $dir | Out-Null
  # auto-preview creates a job on every settings change: keep only the newest 30
  Get-ChildItem $jobsDir -Directory | Where-Object { $_.Name -match '^\d{8}-\d{6}-' } | Sort-Object Name -Descending |
    Select-Object -Skip 30 | ForEach-Object { Remove-Item $_.FullName -Recurse -Force -ErrorAction SilentlyContinue }
  $model = Join-Path $dir "model.$ext"
  $fs = [IO.File]::Create($model); try { $req.InputStream.CopyTo($fs) } finally { $fs.Close() }
  if ((Get-Item $model).Length -lt 84) { Send-Json $res @{ ok = $false; error = "empty model" } 400; return }

  # process preset + simple-option overrides
  $proc = Get-Content (Join-Path $profiles $QUALITY[$q.quality]) -Raw -Encoding UTF8 | ConvertFrom-Json
  $over = @{ curr_bed_type = $PLATE[$q.plate]; brim_type = $ADHESION[$q.adhesion] }
  foreach ($h in @($STRENGTH[$q.strength], $SUPPORT[$q.support], $RAFT[$q.raft])) { foreach ($k in $h.Keys) { $over[$k] = $h[$k] } }
  foreach ($k in $over.Keys) { $proc | Add-Member -Force NoteProperty $k $over[$k] }
  foreach ($k in $adv.Keys) { if ($ADV_P -contains $k) { Set-Prop $proc $k $adv[$k] } }
  $procFile = Join-Path $dir "process.json"
  [IO.File]::WriteAllText($procFile, ($proc | ConvertTo-Json -Depth 20), $utf8)
  # filament profile: the shared preset, or a per-job copy when detailed filament settings are changed
  $filFile = Join-Path $profiles $FILAMENT[$q.filament]
  $filKeys = @($adv.Keys | Where-Object { ($ADV_F -contains $_) -or $_ -eq 'bed_temperature' })
  if ($filKeys.Count) {
    $fil = Get-Content $filFile -Raw -Encoding UTF8 | ConvertFrom-Json
    foreach ($k in $filKeys) {
      if ($k -eq 'bed_temperature') { foreach ($bk in $BED_KEYS) { Set-Prop $fil $bk $adv[$k] } } else { Set-Prop $fil $k $adv[$k] }
    }
    $filFile = Join-Path $dir "filament.json"
    [IO.File]::WriteAllText($filFile, ($fil | ConvertTo-Json -Depth 20), $utf8)
  }

  $outName = "$name.gcode.3mf"
  $cliArgs = @(
    "--load-settings", "`"$(Join-Path $profiles 'machine_A1.json');$procFile`"",
    "--load-filaments", "`"$filFile`"",
    "--arrange", "0", "--orient", "0", "--slice", "0",   # keep the position the user placed on the bed
    "--outputdir", "`"$dir`"", "--export-3mf", "`"$outName`"", "`"$model`""
  ) -join " "
  try {
    $p = Start-Process $engine -ArgumentList $cliArgs -NoNewWindow -PassThru `
          -RedirectStandardOutput (Join-Path $dir "engine-out.txt") -RedirectStandardError (Join-Path $dir "engine-err.txt")
  } catch {   # e.g. blocked by antivirus / SmartScreen
    Send-Json $res @{ ok = $false; error = "engine_blocked"; detail = "$_" } 500; return
  }
  $null = $p.Handle   # keep the process handle so ExitCode is readable after exit
  if (-not $p.WaitForExit(300000)) { try { $p.Kill() } catch {}; Send-Json $res @{ ok = $false; error = "timeout" } 500; return }
  $p.WaitForExit()

  $gcode = Join-Path $dir "plate_1.gcode"
  $out3mf = Join-Path $dir $outName
  if ($p.ExitCode -ne 0 -or -not (Test-Path $out3mf) -or -not (Test-Path $gcode)) {
    $err = (Get-Content (Join-Path $dir "engine-err.txt"), (Join-Path $dir "engine-out.txt") -ErrorAction SilentlyContinue | Select-Object -Last 15) -join "`n"
    Send-Json $res @{ ok = $false; error = "engine failed (exit $($p.ExitCode))"; detail = $err } 500; return
  }

  # read summary from G-code header
  $info = @{}
  $reader = New-Object IO.StreamReader($gcode)
  try {
    while ($null -ne ($line = $reader.ReadLine())) {
      if ($line -match "total estimated time: (.+)$") { $info.time = $Matches[1].Trim() }
      elseif ($line -match "^; filament used \[g\] = ([\d\.]+)") { $info.grams = [double]$Matches[1] }
      elseif ($line -match "^; total layer number: (\d+)") { $info.layers = [int]$Matches[1] }
      elseif ($line -match "^; layer_height = ([\d\.]+)") { $info.layerHeight = $Matches[1] }
      if ($info.Count -ge 4) { break }
    }
  } finally { $reader.Dispose() }   # release the file so old jobs can be cleaned up
  # plate thumbnail
  $thumb = $null
  try {
    $zip = [IO.Compression.ZipFile]::OpenRead($out3mf)
    $entry = $zip.Entries | Where-Object { $_.FullName -eq "Metadata/plate_1.png" } | Select-Object -First 1
    if ($entry) { [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, (Join-Path $dir "preview.png"), $true); $thumb = "/jobs/$id/preview.png" }
    $zip.Dispose()
  } catch {}

  Send-Json $res @{
    ok = $true; id = $id; time = $info.time; grams = $info.grams; layers = $info.layers; layerHeight = $info.layerHeight
    preview = $thumb; gcode = "/jobs/$id/plate_1.gcode"; download ="/jobs/$id/$([Uri]::EscapeDataString($outName))"; fileName = $outName
  }
}

# ---------- already running? then just open the browser ----------
# (set EASY_SLICER_FORCE_NEW=1 to start a second server anyway, e.g. for testing)
if (-not $env:EASY_SLICER_FORCE_NEW) { foreach ($port in 8100..8120) {
  try {
    $r = Invoke-WebRequest "http://localhost:$port/" -UseBasicParsing -TimeoutSec 1
    if ($r.Content -match "Easy Slicer") {
      Write-Host "Easy Slicer is already running at http://localhost:$port/ - opening it."
      Open-App "http://localhost:$port/"
      exit 0
    }
  } catch {}
} }

# ---------- start listener ----------
$listener = $null
foreach ($port in 8100..8120) {
  $l = New-Object System.Net.HttpListener
  $l.Prefixes.Add("http://localhost:$port/")
  try { $l.Start(); $listener = $l; break } catch { $l.Close() }
}
if (-not $listener) { Write-Host "No free port 8100-8120."; Read-Host "Press Enter"; exit 1 }
$url = $listener.Prefixes | Select-Object -First 1
Write-Host "Easy Slicer running at $url  (close this window to stop)"
Open-App $url

while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $req = $ctx.Request; $res = $ctx.Response
  try {
    $path = [Uri]::UnescapeDataString($req.Url.AbsolutePath)
    if ($path -eq "/api/slice" -and $req.HttpMethod -eq "POST") { Invoke-Slice $req $res }
    elseif ($path -eq "/api/status") { Send-Json $res @{ ok = $true; engine = [bool](Test-Engine) } }
    elseif ($path -match '^/profiles/[A-Za-z0-9_]+\.json$') { Send-File $res $profiles $path.Substring(10) $null }   # read-only, for showing preset values
    elseif ($path.StartsWith("/jobs/")) {
      $rel = $path.Substring(6)
      $dl = if ($rel -like "*.gcode.3mf") { Split-Path $rel -Leaf } else { $null }
      Send-File $res $jobsDir $rel $dl
    }
    else {
      $rel = $path.TrimStart("/"); if ($rel -eq "") { $rel = "index.html" }
      Send-File $res $appDir $rel $null
    }
  } catch {
    Write-Host "Error: $_"
    try { Send-Json $res @{ ok = $false; error = "$_" } 500 } catch {}
  } finally { try { $res.Close() } catch {} }
}
