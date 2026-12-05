# Static file server for testing the web preview version (web/) like GitHub Pages does.
# Serves the repository root read-only:  http://localhost:<Port>/web/
# Usage: powershell -ExecutionPolicy Bypass -File dev-tools\serve-static.ps1 [-Port 8130]
# Then run UI tests against it:  dev-tools\run-ui-test.ps1 -Port 8130 -Harness harness-web.html
param([int]$Port = 8130)
$root = Split-Path $PSScriptRoot -Parent
$mime = @{ ".html" = "text/html; charset=utf-8"; ".js" = "text/javascript; charset=utf-8"; ".mjs" = "text/javascript; charset=utf-8";
  ".css" = "text/css; charset=utf-8"; ".json" = "application/json"; ".wasm" = "application/wasm"; ".stl" = "application/octet-stream";
  ".png" = "image/png"; ".svg" = "image/svg+xml"; ".txt" = "text/plain; charset=utf-8"; ".md" = "text/plain; charset=utf-8" }
$l = New-Object System.Net.HttpListener
$l.Prefixes.Add("http://localhost:$Port/")
$l.Start()
Write-Host "static server: http://localhost:$Port/web/  (root $root)"
while ($l.IsListening) {
  $c = $l.GetContext()
  try {
    $rel = [Uri]::UnescapeDataString($c.Request.Url.AbsolutePath).TrimStart("/")
    if ($rel -eq "" -or $rel.EndsWith("/")) { $rel += "index.html" }
    $full = [IO.Path]::GetFullPath((Join-Path $root $rel))
    if (-not $full.StartsWith($root, [StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path $full -PathType Leaf)) {
      $c.Response.StatusCode = 404; $b = [Text.Encoding]::UTF8.GetBytes("not found")
    } else {
      $ext = [IO.Path]::GetExtension($full).ToLower()
      $c.Response.ContentType = $(if ($mime.ContainsKey($ext)) { $mime[$ext] } else { "application/octet-stream" })
      $c.Response.Headers.Add("Cache-Control", "no-store")
      $b = [IO.File]::ReadAllBytes($full)
    }
    $c.Response.OutputStream.Write($b, 0, $b.Length)
  } catch { } finally { $c.Response.Close() }
}
