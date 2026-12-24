# 321cue.exe をこのユーザーのフォルダに置き、スタートメニューに 321CUE を足す。管理者の権限は要らない。
param(
    [Parameter(Mandatory)] [string]$Exe,
    [string]$To = "$env:LOCALAPPDATA\Programs\321CUE",
    [string]$Menu = [Environment]::GetFolderPath('Programs')
)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $To | Out-Null
try { Copy-Item -LiteralPath $Exe "$To\321cue.exe" }
catch { Write-Host "321CUE を入れられません。321CUE を開いていたら、閉じてからもう一度試してください。`n$_"; exit 1 }
Copy-Item -LiteralPath "$PSScriptRoot\321cue.ico" "$To\321cue.ico"
$s = (New-Object -ComObject WScript.Shell).CreateShortcut("$Menu\321CUE.lnk")
$s.TargetPath = "$To\321cue.exe"
$s.WorkingDirectory = $To
$s.IconLocation = "$To\321cue.ico"
$s.Save()
Write-Host "スタートメニューに 321CUE を足した"
