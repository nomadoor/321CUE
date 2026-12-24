# Puts the file people download together: python3 tools/windows/zip.py → target/321CUE-windows.zip
# Built before it with: RUSTFLAGS="--remap-path-prefix=$HOME=" cargo zigbuild --release --locked --target x86_64-pc-windows-gnu
import os, zipfile
exe = "target/x86_64-pc-windows-gnu/release/321cue.exe"
if os.path.expanduser("~").encode() in open(exe, "rb").read():
    raise SystemExit("The name of this computer's user is in the program: build it with the line above.")
with zipfile.ZipFile("target/321CUE-windows.zip", "w", zipfile.ZIP_DEFLATED) as z:
    for path in (exe, "tools/windows/install.cmd", "tools/windows/はじめに.txt", "tools/windows/Read me.txt", "LICENSE", "THIRD_PARTY.txt"):
        name = path.split("/")[-1]
        z.write(path, "321CUE/" + (name if "." in name else name + ".txt"))
    # Out of sight: Windows hides what comes after the dot, and there would be two of "install" and of "321cue".
    for name in ("install.ps1", "321cue.ico"):
        z.write("tools/windows/" + name, "321CUE/setup/" + name)
