//! What being started from the Start menu, or as a Mac's app, needs. On Linux 321CUE is started from a terminal.

/// The terminal it was started from, taken as its own output. False when there is none.
#[cfg(windows)]
pub fn attach() -> bool {
    const PARENT: u32 = u32::MAX;
    unsafe { AttachConsole(PARENT) != 0 }
}
/// On a Mac: false when it is the app (321CUE.app) and was not started from a terminal.
#[cfg(not(windows))]
pub fn attach() -> bool {
    use std::io::IsTerminal;
    let app = cfg!(target_os = "macos") && std::env::current_exe().is_ok_and(|p| p.to_string_lossy().contains(".app/Contents/MacOS/"));
    !app || std::io::stdin().is_terminal() || std::io::stdout().is_terminal() || std::io::stderr().is_terminal()
}

/// Opens the page in the browser the user has chosen.
pub fn browse(url: &str) -> std::io::Result<()> {
    std::process::Command::new(if cfg!(target_os = "macos") { "open" } else { "explorer" }).arg(url).spawn().map(drop)
}

/// Lets the 321CUE already running bring its window to the front: Windows gives that only to the one just started.
pub fn let_front() {
    #[cfg(windows)]
    unsafe { AllowSetForegroundWindow(u32::MAX) };
}

/// Why it could not start, in a small window: there is no terminal to say it in.
#[cfg(windows)]
pub fn say(text: &str) {
    let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
    const ICON_ERROR: u32 = 0x10;
    unsafe { MessageBoxW(std::ptr::null_mut(), wide(text).as_ptr(), wide("321CUE").as_ptr(), ICON_ERROR) };
}
#[cfg(not(windows))]
pub fn say(text: &str) {
    eprintln!("{text}");
    #[cfg(target_os = "macos")]
    let _ = osascript(&["on run a", "activate", "display alert \"321CUE\" message (item 1 of a) as critical", "end run"], text.as_ref());
}

/// Runs a few lines of AppleScript, which find `arg` as item 1 of a.
#[cfg(target_os = "macos")]
fn osascript(lines: &[&str], arg: &std::ffi::OsStr) -> std::io::Result<std::process::Output> {
    let mut c = std::process::Command::new("osascript");
    for l in lines {
        c.args(["-e", l]);
    }
    c.arg("--").arg(arg).output()
}

/// The system's window for choosing a folder, opened at `start`; its button says `label`. None when it is closed without choosing.
#[cfg(windows)]
pub fn pick_folder(start: &std::path::Path, label: &str) -> windows::core::Result<Option<std::path::PathBuf>> {
    use windows::Win32::Foundation::ERROR_CANCELLED;
    use windows::Win32::System::Com::*;
    use windows::Win32::UI::Shell::*;
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};
    use windows::core::{HRESULT, HSTRING};
    unsafe {
        CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
        let chosen = (|| {
            let d: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER)?;
            d.SetOptions(d.GetOptions()? | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM)?;
            d.SetOkButtonLabel(&HSTRING::from(label))?;
            // The folder may not be made yet: the nearest one that is there.
            if let Some(at) = start.ancestors().find(|p| p.is_dir()) {
                if let Ok(item) = SHCreateItemFromParsingName::<_, _, IShellItem>(&HSTRING::from(at), None) {
                    d.SetFolder(&item)?;
                }
            }
            // Over 321CUE's own window. shortcut: from a browser it has no owner and may open behind it, when the browser is used on Windows again.
            let front = GetForegroundWindow();
            let mut of = 0;
            GetWindowThreadProcessId(front, Some(&mut of));
            match d.Show((of == std::process::id()).then_some(front)) {
                Err(e) if e.code() == HRESULT::from_win32(ERROR_CANCELLED.0) => return Ok(None),
                shown => shown?,
            }
            let name = d.GetResult()?.GetDisplayName(SIGDN_FILESYSPATH)?;
            let path = std::path::PathBuf::from(name.to_hstring().to_os_string());
            CoTaskMemFree(Some(name.0 as _));
            Ok(Some(path))
        })();
        CoUninitialize();
        chosen
    }
}

/// The folder may not be made yet: the nearest one that is there.
#[cfg(target_os = "macos")]
pub fn nearest(start: &std::path::Path) -> std::path::PathBuf {
    start.ancestors().find_map(|p| p.canonicalize().ok().filter(|p| p.is_dir())).unwrap_or("/".into())
}
#[cfg(target_os = "macos")]
pub fn pick_folder(start: &std::path::Path, _: &str) -> std::io::Result<Option<std::path::PathBuf>> {
    let at = nearest(start);
    let o = osascript(&["on run a", "activate", "POSIX path of (choose folder default location (POSIX file (item 1 of a)))", "end run"], at.as_os_str())?;
    let (out, err) = (String::from_utf8_lossy(&o.stdout), String::from_utf8_lossy(&o.stderr));
    match out.trim_end_matches('\n') {
        // It ends in / as a folder does here; the settings keep it without.
        p if o.status.success() => Ok(Some(if p == "/" { p } else { p.trim_end_matches('/') }.into())),
        // -128: closed without choosing.
        _ if err.contains("(-128)") => Ok(None),
        _ => Err(std::io::Error::other(err.trim().to_string())),
    }
}

/// A child process that shows no console window of its own.
pub fn quiet(c: &mut tokio::process::Command) -> &mut tokio::process::Command {
    #[cfg(windows)]
    c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    c
}

#[cfg(windows)]
#[link(name = "kernel32")]
unsafe extern "system" {
    fn AttachConsole(pid: u32) -> i32;
}
#[cfg(windows)]
#[link(name = "user32")]
unsafe extern "system" {
    fn AllowSetForegroundWindow(pid: u32) -> i32;
    fn MessageBoxW(owner: *mut std::ffi::c_void, text: *const u16, title: *const u16, kind: u32) -> i32;
}
