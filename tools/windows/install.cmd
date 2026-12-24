@echo off
if not exist "%~dp0setup\install.ps1" goto unpack
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup\install.ps1" -Exe "%~dp0321cue.exe"
if not "%errorlevel%"=="0" (pause & exit /b 1)
start "" /D "%LOCALAPPDATA%\Programs\321CUE" "%LOCALAPPDATA%\Programs\321CUE\321cue.exe"
exit /b 0
:unpack
chcp 65001 >nul
echo 先に zip を右クリックして「すべて展開」し、展開したフォルダの install.cmd を開いてください。
echo Extract the zip first: right-click it, choose "Extract All", then open install.cmd in the extracted folder.
pause
exit /b 1
