# 321cue.exe をこのユーザーのフォルダに置き、スタートメニューに 321CUE を足す。管理者の権限は要らない。
param(
    [Parameter(Mandatory)] [string]$Exe,
    [string]$To = "$env:LOCALAPPDATA\Programs\321CUE",
    [string]$Menu = [Environment]::GetFolderPath('Programs')
)
$ErrorActionPreference = 'Stop'
$ja = (Get-UICulture).Name -like 'ja*'
New-Item -ItemType Directory -Force $To | Out-Null
try { Copy-Item -LiteralPath $Exe "$To\321cue.exe" }
catch {
    Write-Host $(if ($ja) { "321CUE を入れられません。321CUE を開いていたら、閉じてからもう一度試してください。" } else { "321CUE could not be installed. If 321CUE is open, close it and try again." }) "`n$_"
    exit 1
}
Copy-Item -LiteralPath "$PSScriptRoot\321cue.ico" "$To\321cue.ico"
try {
    $s = (New-Object -ComObject WScript.Shell).CreateShortcut("$Menu\321CUE.lnk")
    $s.TargetPath = "$To\321cue.exe"
    $s.WorkingDirectory = $To
    $s.IconLocation = "$To\321cue.ico"
    $s.Save()
} catch {
    # WScript.Shell は、Windows の言語にない文字がフォルダの名前にあると作れない。別の所で作って移し、宛先はあとから入れる。
    $s = (New-Object -ComObject WScript.Shell).CreateShortcut("$env:PUBLIC\321CUE.lnk")
    $s.TargetPath = "$env:SystemRoot\explorer.exe"
    $s.Save()
    Move-Item -Force -LiteralPath "$env:PUBLIC\321CUE.lnk" "$Menu\321CUE.lnk"
    $s = (New-Object -ComObject Shell.Application).Namespace($Menu).ParseName('321CUE.lnk').GetLink
    $s.Path = "$To\321cue.exe"
    $s.WorkingDirectory = $To
    $s.SetIconLocation("$To\321cue.ico", 0)
    $s.Save()
}
Write-Host $(if ($ja) { "スタートメニューに 321CUE を追加しました" } else { "321CUE is now in the Start menu" })
