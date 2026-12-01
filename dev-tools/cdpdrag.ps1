param([int]$Port, [double]$X1, [double]$Y1, [double]$X2, [double]$Y2)
$targets = Invoke-RestMethod "http://localhost:$Port/json" -UseBasicParsing
$page = $targets | Where-Object { $_.type -eq "page" -and $_.url -like "*harness*" } | Select-Object -First 1
$ws = New-Object System.Net.WebSockets.ClientWebSocket
$ws.ConnectAsync([Uri]$page.webSocketDebuggerUrl, [Threading.CancellationToken]::None).Wait()
$script:id = 0
function Send-Cdp($method, $params) {
  $script:id++
  $msg = @{ id = $script:id; method = $method; params = $params } | ConvertTo-Json -Compress -Depth 5
  $b = [Text.Encoding]::UTF8.GetBytes($msg)
  $ws.SendAsync((New-Object ArraySegment[byte] (,$b)), "Text", $true, [Threading.CancellationToken]::None).Wait()
  $buf = New-Object byte[] 65536
  do { $r = $ws.ReceiveAsync((New-Object ArraySegment[byte] (,$buf)), [Threading.CancellationToken]::None).Result } while (-not $r.EndOfMessage)
}
Send-Cdp "Input.dispatchMouseEvent" @{ type = "mouseMoved"; x = $X1; y = $Y1 }
Start-Sleep -Milliseconds 150
Send-Cdp "Input.dispatchMouseEvent" @{ type = "mousePressed"; x = $X1; y = $Y1; button = "left"; clickCount = 1 }
for ($i = 1; $i -le 10; $i++) {
  $x = $X1 + ($X2 - $X1) * $i / 10; $y = $Y1 + ($Y2 - $Y1) * $i / 10
  Send-Cdp "Input.dispatchMouseEvent" @{ type = "mouseMoved"; x = $x; y = $y; button = "left"; buttons = 1 }
  Start-Sleep -Milliseconds 30
}
Send-Cdp "Input.dispatchMouseEvent" @{ type = "mouseReleased"; x = $X2; y = $Y2; button = "left"; clickCount = 1 }
"dragged"
