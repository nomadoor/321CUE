@echo off
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" -Exe "%~dp0321cue.exe"
if errorlevel 1 (pause & exit /b 1)
start "" "%LOCALAPPDATA%\Programs\321CUE\321cue.exe"
