param([int]$Port = 9334, [string]$Out)
$targets = Invoke-RestMethod "http://localhost:$Port/json" -UseBasicParsing
$page = $targets | Where-Object { $_.type -eq "page" -and $_.url -like "*harness*" } | Select-Object -First 1
$ws = New-Object System.Net.WebSockets.ClientWebSocket
$ws.Options.KeepAliveInterval = [TimeSpan]::FromSeconds(30)
$ws.ConnectAsync([Uri]$page.webSocketDebuggerUrl, [Threading.CancellationToken]::None).Wait()
$msg = '{"id":1,"method":"Page.captureScreenshot","params":{"format":"png"}}'
$bytes = [Text.Encoding]::UTF8.GetBytes($msg)
$ws.SendAsync((New-Object ArraySegment[byte] (,$bytes)), "Text", $true, [Threading.CancellationToken]::None).Wait()
$ms = New-Object IO.MemoryStream; $buf = New-Object byte[] 65536
do {
  $seg = New-Object ArraySegment[byte] (,$buf)
  $r = $ws.ReceiveAsync($seg, [Threading.CancellationToken]::None).Result
  $ms.Write($buf, 0, $r.Count)
} while (-not $r.EndOfMessage)
$json = [Text.Encoding]::UTF8.GetString($ms.ToArray()) | ConvertFrom-Json
[IO.File]::WriteAllBytes($Out, [Convert]::FromBase64String($json.result.data))
"saved $Out"
