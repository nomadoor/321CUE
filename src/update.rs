//! A newer 321CUE: found on GitHub, and put where this one is. Only for the one people download,
//! the Windows program and the Mac's app; built from the source, it is brought up by its source.

use crate::speech::hex;
use anyhow::{Context, Result, bail};
use sha2::{Digest, Sha256};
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

#[derive(Debug, PartialEq)]
struct Newer {
    version: String,
    sha256: String,
}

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

pub fn can() -> bool {
    FILE.is_some() && own().is_some()
}

async fn get(url: &str) -> Result<reqwest::Response> {
    let web = reqwest::Client::builder().user_agent(concat!("321CUE/", env!("CARGO_PKG_VERSION"))).connect_timeout(Duration::from_secs(15)).read_timeout(Duration::from_secs(30)).build()?;
    Ok(web.get(url).send().await?.error_for_status()?)
}

fn numbers(v: &str) -> Option<[u32; 3]> {
    v.split('.').map(|n| n.parse().ok()).collect::<Option<Vec<u32>>>()?.try_into().ok()
}
/// GitHub's word on its latest release, when that is newer than `now` and has `file`.
fn newer_in(release: &serde_json::Value, now: &str, file: &str) -> Option<Newer> {
    let v = numbers(release["tag_name"].as_str()?.strip_prefix('v')?)?;
    if v <= numbers(now)? {
        return None;
    }
    let asset = release["assets"].as_array()?.iter().find(|a| a["name"] == file)?;
    Some(Newer { version: v.map(|n| n.to_string()).join("."), sha256: asset["digest"].as_str()?.strip_prefix("sha256:")?.into() })
}
async fn newer() -> Result<Option<Newer>> {
    let (file, _) = FILE.context("no release for this computer")?;
    let release = get("https://api.github.com/repos/nomadoor/321CUE/releases/latest").await?.json().await?;
    Ok(newer_in(&release, NOW, file))
}
/// The version that is newer than this one, if there is one.
pub async fn ask() -> Result<Option<String>> {
    Ok(newer().await?.map(|n| n.version))
}

/// Puts the unpacked `inner` of the zip where `own` is. What is running can be moved, not written over.
fn swap(own: &Path, inner: &str, zip: Vec<u8>) -> Result<()> {
    let part = beside(own);
    let _ = std::fs::remove_dir_all(&part);
    std::fs::create_dir(&part)?;
    zip::ZipArchive::new(std::io::Cursor::new(zip))?.extract(&part)?;
    let (new, old) = (part.join(inner), part.join("old"));
    if !new.exists() {
        bail!("{inner}");
    }
    std::fs::rename(own, &old)?;
    if let Err(e) = std::fs::rename(&new, own) {
        std::fs::rename(&old, own)?;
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
        self.percent.store(0, Ordering::Relaxed);
        let zip = self.download().await.map_err(|e| anyhow::anyhow!("ダウンロードできませんでした（{e:#}）"))?;
        let (own, (_, inner)) = own().zip(FILE).context("no release for this computer")?;
        tokio::task::spawn_blocking(move || swap(&own, inner, zip)).await?.map_err(|e| anyhow::anyhow!("321CUE を入れ替えられませんでした（{e:#}）"))?;
        *placed = true;
        Ok(())
    }

    async fn download(&self) -> Result<Vec<u8>> {
        let (file, _) = FILE.context("no release for this computer")?;
        let n = newer().await?.context("no newer version")?;
        let mut resp = get(&format!("https://github.com/nomadoor/321CUE/releases/download/v{}/{file}", n.version)).await?;
        let total = resp.content_length().unwrap_or(0);
        let mut zip = Vec::new();
        while let Some(c) = resp.chunk().await? {
            zip.extend_from_slice(&c);
            if total > 0 {
                self.percent.store((zip.len() as u64 * 100 / total).min(100) as u8, Ordering::Relaxed);
            }
        }
        if hex(&Sha256::digest(&zip)) != n.sha256 {
            bail!("SHA-256 が一致しません");
        }
        Ok(zip)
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
    fn only_a_higher_number_with_the_file_is_newer() {
        let of = |tag: &str, name: &str| serde_json::json!({ "tag_name": tag, "assets": [{ "name": name, "digest": "sha256:ab" }] });
        let ask = |tag: &str| newer_in(&of(tag, "a.zip"), "0.1.9", "a.zip").map(|n| n.version);
        assert_eq!(ask("v0.1.10").as_deref(), Some("0.1.10"));
        assert_eq!(ask("v1.0.0").as_deref(), Some("1.0.0"));
        for old in ["v0.1.9", "v0.1.8", "v0.0.10", "0.2.0", "v0.2", "v0.2.0/../x", "v0.2.0-beta"] {
            assert_eq!(ask(old), None, "{old}");
        }
        // Published before this computer's file is there.
        assert_eq!(newer_in(&of("v0.2.0", "b.zip"), "0.1.9", "a.zip"), None);
    }

    #[test]
    fn the_new_one_takes_the_place_and_a_bad_zip_changes_nothing() {
        let zip = |name: &str| {
            let mut z = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
            z.start_file(name, zip::write::SimpleFileOptions::default().unix_permissions(0o755)).unwrap();
            std::io::Write::write_all(&mut z, b"new").unwrap();
            z.finish().unwrap().into_inner()
        };
        let dir = std::env::temp_dir().join(format!("321cue-update-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let own = dir.join("321cue.exe");
        std::fs::write(&own, "old").unwrap();
        for bad in [zip("321CUE/other"), b"not a zip".to_vec()] {
            assert!(swap(&own, "321CUE/321cue.exe", bad).is_err());
            assert_eq!(std::fs::read_to_string(&own).unwrap(), "old");
        }
        swap(&own, "321CUE/321cue.exe", zip("321CUE/321cue.exe")).unwrap();
        assert_eq!(std::fs::read_to_string(&own).unwrap(), "new");
        assert_eq!(std::fs::read_to_string(beside(&own).join("old")).unwrap(), "old");
        #[cfg(unix)]
        assert_eq!(std::os::unix::fs::PermissionsExt::mode(&own.metadata().unwrap().permissions()) & 0o777, 0o755);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
