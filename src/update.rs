//! A newer 321CUE: found on GitHub, and put where this one is. Only for the one people download,
//! the Windows program and the Mac's app; built from the source, it is brought up by its source.

use anyhow::{Context, Result, bail};
use std::{
    path::{Path, PathBuf},
    sync::atomic::{AtomicU8, Ordering},
    time::Duration,
};

/// The file of a release that is for this computer, and what in it takes the place of `own()`.
const FILE: Option<(&str, &str)> = if cfg!(windows) {
    Some(("321CUE-windows.zip", "321CUE/321cue.exe"))
} else if cfg!(target_os = "macos") {
    Some(("321CUE-mac.zip", "321CUE.app"))
} else {
    None
};
const NOW: &str = env!("CARGO_PKG_VERSION");

#[derive(Default)]
pub struct Update {
    /// How far the download has got.
    pub percent: AtomicU8,
    /// One at a time. True once the new one is in place.
    placed: tokio::sync::Mutex<bool>,
}

/// What is replaced: the program itself, or on a Mac the whole app it is in.
fn own() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    if cfg!(target_os = "macos") { exe.ancestors().find(|p| p.extension().is_some_and(|e| e == "app")).map(PathBuf::from) } else { Some(exe) }
}
/// Where the new one is unpacked and the old one left: beside it, so on the same disk, where a move is one step.
fn beside(own: &Path) -> PathBuf {
    own.with_file_name(".321cue-update")
}

/// The same, made anew: empty, but for a program that is still running.
fn room(own: &Path) -> std::io::Result<PathBuf> {
    let part = beside(own);
    // Neither the new one nor the old one could be put back in its place: the old one is all there is.
    own.metadata()?;
    let _ = std::fs::remove_dir_all(&part);
    std::fs::create_dir_all(&part)?;
    Ok(part)
}

pub fn can() -> bool {
    FILE.is_some() && own().is_some()
}

const RELEASES: &str = "https://github.com/nomadoor/321CUE/releases";
fn web() -> reqwest::Result<reqwest::Client> {
    reqwest::Client::builder().user_agent(concat!("321CUE/", env!("CARGO_PKG_VERSION"))).connect_timeout(Duration::from_secs(15)).read_timeout(Duration::from_secs(30)).build()
}
/// A whole file, telling how far it has got in percent.
pub async fn fetch(url: &str, far: impl Fn(u64)) -> Result<Vec<u8>> {
    let mut resp = web()?.get(url).send().await?.error_for_status()?;
    let total = resp.content_length().unwrap_or(0);
    let mut all = Vec::new();
    while let Some(c) = resp.chunk().await? {
        all.extend_from_slice(&c);
        if total > 0 {
            far((all.len() as u64 * 100 / total).min(100));
        }
    }
    Ok(all)
}

fn numbers(v: &str) -> Option<[u32; 3]> {
    v.split('.').map(|n| n.parse().ok()).collect::<Option<Vec<u32>>>()?.try_into().ok()
}
/// The version of a release, by the address of its page.
fn version_at(page: &str) -> Option<[u32; 3]> {
    numbers(page.rsplit_once("/releases/tag/v")?.1)
}
/// The version that is newer than this one, if there is one: where the page of the latest release leads.
/// Not by GitHub's API, which answers only 60 times an hour to all who share an address.
pub async fn ask() -> Result<Option<String>> {
    let page = web()?.head(format!("{RELEASES}/latest")).send().await?.error_for_status()?;
    let latest = version_at(page.url().as_str()).with_context(|| format!("no version in {}", page.url()))?;
    Ok((Some(latest) > numbers(NOW)).then(|| latest.map(|n| n.to_string()).join(".")))
}

/// Held while one is moved out and the other in, and by a program about to end: never between the two.
static MOVING: std::sync::Mutex<()> = std::sync::Mutex::new(());
/// Waits for a move that is going on; none begins while what it returns is kept.
pub fn no_more_moves() -> impl Drop {
    MOVING.lock().unwrap_or_else(|e| e.into_inner())
}
/// A file just written may be held for a moment by what looks for viruses.
fn moved(from: &Path, to: &Path) -> std::io::Result<()> {
    for _ in 0..30 {
        if std::fs::rename(from, to).is_ok() {
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    std::fs::rename(from, to)
}

/// Puts the unpacked `inner` of the zip where `own` is. What is running can be moved, not written over.
fn swap(own: &Path, inner: &str, zip: Vec<u8>) -> Result<()> {
    let part = room(own)?;
    zip::ZipArchive::new(std::io::Cursor::new(zip))?.extract(&part)?;
    if !part.join(inner).exists() {
        bail!("{inner}");
    }
    let (new, old) = (part.join(format!("new{}", std::process::id())), part.join(format!("old{}", std::process::id())));
    // What holds the new one is waited for here, and not while there is none in the place.
    moved(&part.join(inner), &new)?;
    let _moving = no_more_moves();
    moved(own, &old)?;
    if let Err(e) = moved(&new, own) {
        moved(&old, own)?;
        return Err(e.into());
    }
    Ok(())
}

impl Update {
    /// Downloads the newer one and puts it in place. It is in use from the next start.
    pub async fn place(&self) -> Result<()> {
        let mut placed = self.placed.lock().await;
        if *placed {
            return Ok(());
        }
        // A Mac runs an app opened where it was downloaded from a copy that cannot be changed.
        if own().is_some_and(|p| p.to_string_lossy().contains("/AppTranslocation/")) {
            bail!("321CUE を「アプリケーション」に入れて開き直してから、アップデートしてください");
        }
        let (own, (_, inner)) = own().zip(FILE).context("no release for this computer")?;
        let not = |e: anyhow::Error| anyhow::anyhow!("321CUE を入れ替えられませんでした（{e:#}）");
        // Where this person may not write is told before the download, not after it.
        room(&own).map_err(|e| not(e.into()))?;
        self.percent.store(0, Ordering::Relaxed);
        let zip = self.download().await.map_err(|e| anyhow::anyhow!("ダウンロードできませんでした（{e:#}）"))?;
        tokio::task::spawn_blocking(move || swap(&own, inner, zip)).await?.map_err(not)?;
        *placed = true;
        Ok(())
    }

    /// What is broken on its way is found when it is unpacked: a zip has the sum of each of its files.
    async fn download(&self) -> Result<Vec<u8>> {
        let (file, _) = FILE.context("no release for this computer")?;
        let version = ask().await?.context("新しいバージョンがありません")?;
        fetch(&format!("{RELEASES}/download/v{version}/{file}"), |p| self.percent.store(p as u8, Ordering::Relaxed)).await
    }

    /// Clears away the version before this one, once it has ended.
    pub async fn tidy(&self) {
        let Some(own) = own().filter(|_| can()) else { return };
        for _ in 0..20 {
            let placed = self.placed.lock().await;
            if *placed || !beside(&own).exists() || std::fs::remove_dir_all(beside(&own)).is_ok() {
                return;
            }
            drop(placed);
            tokio::time::sleep(Duration::from_secs(1)).await;
        }
    }
}

/// Opens what is in this one's place now, as this one was opened. Called last, when the port is free again.
pub fn open_again() {
    let Some(own) = own() else { return };
    let mut c = if cfg!(target_os = "macos") {
        let mut c = std::process::Command::new("open");
        c.arg("-n").arg(own).arg("--args");
        c
    } else {
        std::process::Command::new(own)
    };
    let _ = c.args(std::env::args_os().skip(1)).spawn();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_version_is_read_from_the_page_of_its_release() {
        let at = |tag: &str| version_at(&format!("https://github.com/a/b/releases/tag/{tag}"));
        assert_eq!(at("v0.1.10"), Some([0, 1, 10]));
        assert!(at("v0.1.10") > numbers("0.1.9") && at("v1.0.0") > numbers("0.9.9") && at("v0.0.10") < numbers("0.1.0"));
        for not in ["0.2.0", "v0.2", "v0.2.0/../x", "v0.2.0-beta", ""] {
            assert_eq!(at(not), None, "{not}");
        }
        assert_eq!(version_at("https://github.com/a/b/releases"), None);
        assert!(numbers(NOW).is_some());
    }

    #[test]
    fn the_new_one_takes_the_place_and_a_bad_zip_changes_nothing() {
        let zip = |name: &str| {
            let mut z = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
            z.start_file(name, zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored).unix_permissions(0o755)).unwrap();
            std::io::Write::write_all(&mut z, b"new").unwrap();
            z.finish().unwrap().into_inner()
        };
        let dir = std::env::temp_dir().join(format!("321cue-update-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let own = dir.join("321cue.exe");
        std::fs::write(&own, "old").unwrap();
        let mut damaged = zip("321CUE/321cue.exe");
        let at = damaged.windows(3).position(|w| w == b"new").unwrap();
        damaged[at] ^= 1;
        for bad in [zip("321CUE/other"), b"not a zip".to_vec(), damaged] {
            assert!(swap(&own, "321CUE/321cue.exe", bad).is_err());
            assert_eq!(std::fs::read_to_string(&own).unwrap(), "old");
        }
        swap(&own, "321CUE/321cue.exe", zip("321CUE/321cue.exe")).unwrap();
        assert_eq!(std::fs::read_to_string(&own).unwrap(), "new");
        assert_eq!(std::fs::read_to_string(beside(&own).join(format!("old{}", std::process::id()))).unwrap(), "old");
        #[cfg(unix)]
        assert_eq!(std::os::unix::fs::PermissionsExt::mode(&own.metadata().unwrap().permissions()) & 0o777, 0o755);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
