$l = New-Object System.Net.HttpListener; $l.Prefixes.Add("http://localhost:8199/"); $l.Start()
$out = Join-Path $PSScriptRoot "harness-log.txt"; Set-Content $out "" -Encoding UTF8
$deadline = (Get-Date).AddSeconds(150)
while ((Get-Date) -lt $deadline) {
  $t = $l.GetContextAsync(); while (-not $t.Wait(1000)) { if ((Get-Date) -gt $deadline) { break } }
  if (-not $t.IsCompleted) { break }
  $c = $t.Result; $sr = New-Object IO.StreamReader($c.Request.InputStream, [Text.Encoding]::UTF8)
  Add-Content $out $sr.ReadToEnd() -Encoding UTF8; $c.Response.StatusCode = 204; $c.Response.Close()
}
$l.Stop()
