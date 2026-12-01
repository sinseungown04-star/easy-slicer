@echo off
rem Creates the "Easy Slicer" icon on this computer's desktop (run once on a new computer)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\make-shortcut.ps1"
pause
