# Creates "Easy Slicer" shortcuts (desktop + Start menu) that start this copy of the app.
# The app then opens in its own window (see Open-App in server.ps1).
$root = Split-Path $PSScriptRoot -Parent
$places = @([Environment]::GetFolderPath("Desktop"), (Join-Path ([Environment]::GetFolderPath("Programs")) ""))
$ws = New-Object -ComObject WScript.Shell
foreach ($dir in $places) {
  $lnk = $ws.CreateShortcut((Join-Path $dir "Easy Slicer.lnk"))
  $lnk.TargetPath = Join-Path $root "start.bat"
  $lnk.WorkingDirectory = $root
  $lnk.WindowStyle = 7          # server window starts minimized
  $lnk.IconLocation = "$env:SystemRoot\System32\shell32.dll,12"
  $lnk.Description = "Easy Slicer (Bambu Lab A1)"
  $lnk.Save()
}
Write-Host "Shortcuts created (desktop + Start menu): Easy Slicer -> $root"
