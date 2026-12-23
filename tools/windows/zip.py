# Puts the file people download together: python3 tools/windows/zip.py → target/321CUE-windows.zip
import zipfile
exe = "target/x86_64-pc-windows-gnu/release/321cue.exe"
with zipfile.ZipFile("target/321CUE-windows.zip", "w", zipfile.ZIP_DEFLATED) as z:
    for path in (exe, "tools/windows/321cue.ico", "tools/windows/install.cmd", "tools/windows/install.ps1", "tools/windows/はじめに.txt", "LICENSE", "THIRD_PARTY.txt"):
        name = path.split("/")[-1]
        z.write(path, "321CUE/" + (name if "." in name else name + ".txt"))
