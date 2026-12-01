# Builds flattened Bambu Lab A1 presets for the OrcaSlicer CLI.
# Source: OrcaSlicer (AGPL-3.0) public profile JSON at the same version as the bundled engine.
param([string]$Tag = "v2.5.3")
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$raw = "https://raw.githubusercontent.com/SoftFever/OrcaSlicer/$Tag/resources/profiles"
$out = Join-Path (Split-Path $PSScriptRoot) "profiles"
New-Item -ItemType Directory -Force $out | Out-Null

$index = Invoke-RestMethod "$raw/BBL.json" -UseBasicParsing
$paths = @{}
foreach ($list in "machine_model_list","machine_list","process_list","filament_list") {
  foreach ($e in $index.$list) { $paths[$e.name] = $e.sub_path }
}

$cache = @{}
function Get-Preset([string]$name) {
  if ($cache.ContainsKey($name)) { return $cache[$name] }
  if (-not $paths.ContainsKey($name)) { throw "Preset not found: $name" }
  $rel = (($paths[$name] -split "/") | % { [Uri]::EscapeDataString($_) }) -join "/"
  $url = "$raw/BBL/$rel"
  $obj = Invoke-RestMethod $url -UseBasicParsing
  $cache[$name] = $obj
  return $obj
}

function Resolve-Preset([string]$name) {
  $obj = Get-Preset $name
  $merged = [ordered]@{}
  if ($obj.inherits) {
    $parent = Resolve-Preset $obj.inherits
    foreach ($k in $parent.Keys) { $merged[$k] = $parent[$k] }
  }
  foreach ($p in $obj.PSObject.Properties) { $merged[$p.Name] = $p.Value }
  return $merged
}

function Save-Preset([string]$name, [string]$file) {
  $m = Resolve-Preset $name
  $m["inherits"] = ""
  $m["name"] = $name
  $m["from"] = "system"
  $json = $m | ConvertTo-Json -Depth 20
  [IO.File]::WriteAllText((Join-Path $out $file), $json, (New-Object Text.UTF8Encoding $false))
  Write-Host "saved $file  ($($m.Count) keys)"
}

Save-Preset "Bambu Lab A1 0.4 nozzle"     "machine_A1.json"
Save-Preset "0.28mm Extra Draft @BBL A1"  "process_fast.json"
Save-Preset "0.20mm Standard @BBL A1"     "process_normal.json"
Save-Preset "0.12mm Fine @BBL A1"         "process_fine.json"
Save-Preset "Bambu PLA Basic @BBL A1"     "filament_PLA.json"
Save-Preset "Bambu PLA Matte @BBL A1"     "filament_PLA_Matte.json"
Save-Preset "Bambu PETG HF @BBL A1"       "filament_PETG.json"
