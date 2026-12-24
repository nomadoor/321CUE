//! The scripts under one root folder. The app has no notion of a work: people group scripts
//! in ordinary folders, and the sidebar shows those folders as a tree.

use crate::engine::write_atomic;
use anyhow::{Result, bail};
use serde::Serialize;
use std::path::{Path, PathBuf};

const MAX_DEPTH: usize = 6;
const MAX_FILES: usize = 5000;

fn skip_dir(name: &str) -> bool {
    name.starts_with('.') || name.ends_with(".takes") || name.ends_with(".media") || name == "node_modules" || name == "target"
}

/// Every script (.txt) under `root`, as paths relative to it with `/`, sorted.
/// The script opened last under a root, kept in the root so it is opened again at the next start.
pub const LAST: &str = ".321cue-last";

/// The script opened last, if it is still there (and still under the root).
pub fn last(root: &Path) -> Option<PathBuf> {
    let rel = std::fs::read_to_string(root.join(LAST)).ok()?;
    resolve(root, &rel).ok().filter(|p| p.is_file())
}

/// Kept as the script opened last; nothing is said if it cannot be written.
pub fn set_last(root: &Path, script: &Path) {
    if let Some(r) = rel(root, script) {
        let _ = write_atomic(&root.join(LAST), r.as_bytes());
    }
}

/// When a file was last changed, in milliseconds.
pub fn changed(p: &Path) -> Option<u64> {
    let t = std::fs::metadata(p).ok()?.modified().ok()?;
    Some(t.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis() as u64)
}

pub fn list(root: &Path) -> Vec<String> {
    let mut out = Vec::new();
    walk(root, root, 0, &mut out);
    out.sort();
    out
}

fn walk(root: &Path, dir: &Path, depth: usize, out: &mut Vec<String>) {
    if depth > MAX_DEPTH || out.len() >= MAX_FILES {
        return;
    }
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for f in rd.flatten() {
        let Ok(name) = f.file_name().into_string() else { continue };
        let Ok(ft) = f.file_type() else { continue };
        let p = f.path();
        if ft.is_dir() {
            if !skip_dir(&name) {
                walk(root, &p, depth + 1, out);
            }
        } else if ft.is_file()
            && name.ends_with(".txt")
            && let Some(rel) = rel(root, &p)
        {
            out.push(rel);
        }
        if out.len() >= MAX_FILES {
            return;
        }
    }
}

/// Every folder under `root` (not the root itself), as paths relative to it with `/`, sorted.
/// Empty ones too, so a folder just made is shown before anything is put in it.
pub fn dirs(root: &Path) -> Vec<String> {
    fn go(root: &Path, dir: &Path, depth: usize, out: &mut Vec<String>) {
        if depth > MAX_DEPTH || out.len() >= MAX_FILES {
            return;
        }
        let Ok(rd) = std::fs::read_dir(dir) else { return };
        for f in rd.flatten() {
            let Ok(name) = f.file_name().into_string() else { continue };
            if !f.file_type().is_ok_and(|t| t.is_dir()) || skip_dir(&name) || name.ends_with(".export") {
                continue;
            }
            let p = f.path();
            if let Some(r) = rel(root, &p) {
                out.push(r);
            }
            go(root, &p, depth + 1, out);
        }
    }
    let mut out = Vec::new();
    go(root, root, 0, &mut out);
    out.sort();
    out
}

/// A folder path from the page, relative to `root` ("" is the root). Refuses anything that would leave it.
pub fn resolve_dir(root: &Path, rel: &str) -> Result<PathBuf> {
    let rel = rel.trim().trim_matches('/');
    let mut p = root.to_path_buf();
    if rel.is_empty() {
        return Ok(p);
    }
    for part in rel.split('/') {
        if !valid_file_name(part) || part.ends_with(".export") {
            bail!("この名前は使えません（/ や : などの記号は使えません）");
        }
        p.push(part);
    }
    Ok(p)
}

/// The order the sidebar shows things in, per folder ("" the root): names as the hand left them.
/// Kept in a file in the root, so every browser shows the same order. Names not in it come after.
const ORDER: &str = ".321cue-order.json";
pub type Order = std::collections::BTreeMap<String, Vec<String>>;
pub fn order(root: &Path) -> Order {
    std::fs::read_to_string(root.join(ORDER)).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}
pub fn set_order(root: &Path, dir: &str, names: Vec<String>) -> Result<()> {
    let mut o = order(root);
    o.insert(dir.trim_matches('/').to_string(), names);
    write_atomic(&root.join(ORDER), serde_json::to_string_pretty(&o)?.as_bytes())?;
    Ok(())
}

/// Where scripts and folders taken out of the sidebar are kept, to be put back.
pub fn trash_dir(root: &Path) -> PathBuf {
    root.join(".321cue-trash")
}
/// A script renamed in `dir`: its place in the order is kept.
pub fn order_renamed(root: &Path, dir: &str, from: &str, to: &str) {
    let mut o = order(root);
    if let Some(v) = o.get_mut(dir) {
        for n in v.iter_mut() {
            if n == from {
                *n = to.to_string();
            }
        }
        let _ = write_atomic(&root.join(ORDER), serde_json::to_string_pretty(&o).unwrap_or_default().as_bytes());
    }
}
/// A folder renamed: the orders kept for it and for the folders in it follow.
pub fn order_moved_dir(root: &Path, from: &str, to: &str) {
    let o = order(root);
    let n: Order = o
        .into_iter()
        .map(|(k, v)| {
            let k = if k == from { to.to_string() } else if let Some(rest) = k.strip_prefix(&format!("{from}/")) { format!("{to}/{rest}") } else { k };
            (k, v)
        })
        .collect();
    let _ = write_atomic(&root.join(ORDER), serde_json::to_string_pretty(&n).unwrap_or_default().as_bytes());
}

/// `path` relative to `root` with `/`, if it is inside.
pub fn rel(root: &Path, path: &Path) -> Option<String> {
    let r = path.strip_prefix(root).ok()?;
    let parts: Vec<String> = r.components().map(|c| c.as_os_str().to_string_lossy().into_owned()).collect();
    (!parts.is_empty()).then(|| parts.join("/"))
}

/// A name a script or a folder may have. Unlike a persona's, a space is fine: a persona's name is
/// written after @ in the script, a file's never is. Ends in space or dot are refused (Windows drops them).
pub fn valid_file_name(name: &str) -> bool {
    !name.trim().is_empty()
        && name == name.trim_end_matches([' ', '.', '\u{3000}'])
        && name.chars().count() <= 80
        && !name.chars().any(|c| c.is_control() || matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|'))
        // Nor one the sidebar passes over: it could not be opened, or named back.
        && !skip_dir(name)
}

/// A script path from the page, relative to `root`. Refuses anything that would leave it.
pub fn resolve(root: &Path, rel: &str) -> Result<PathBuf> {
    let mut rel = rel.trim().trim_matches('/').to_string();
    if !rel.ends_with(".txt") {
        rel.push_str(".txt");
    }
    let parts: Vec<&str> = rel.split('/').collect();
    let mut p = root.to_path_buf();
    for (i, part) in parts.iter().enumerate() {
        let name = if i + 1 == parts.len() { part.trim_end_matches(".txt") } else { part };
        if !valid_file_name(name) {
            bail!("この名前は使えません（/ や : などの記号は使えません）");
        }
        p.push(part);
    }
    Ok(p)
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Hit {
    pub path: String,
    /// Line number in the file (0-based); None when only the name matched.
    pub line: Option<usize>,
    pub text: String,
}

/// Scripts whose name or lines contain `q` (case ignored), names first.
pub fn search(root: &Path, q: &str, limit: usize) -> Vec<Hit> {
    let q = q.trim().to_lowercase();
    if q.is_empty() {
        return Vec::new();
    }
    let files = list(root);
    let mut hits: Vec<Hit> = files
        .iter()
        .filter(|f| f.to_lowercase().contains(&q))
        .map(|f| Hit { path: f.clone(), line: None, text: String::new() })
        .take(limit)
        .collect();
    for f in &files {
        if hits.len() >= limit {
            break;
        }
        let Ok(text) = std::fs::read_to_string(root.join(f)) else { continue };
        for (i, l) in text.lines().enumerate() {
            if l.to_lowercase().contains(&q) {
                hits.push(Hit { path: f.clone(), line: Some(i), text: l.chars().take(120).collect() });
                if hits.len() >= limit {
                    break;
                }
            }
        }
    }
    hits
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lists_folders_but_not_takes_and_refuses_leaving_the_root() {
        let root = std::env::temp_dir().join(format!("cue321-lib-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("カフェ/第1話.takes/abc")).unwrap();
        std::fs::write(root.join("カフェ/第1話.txt"), "# 店\n@あいこ いらっしゃいませ\n").unwrap();
        std::fs::write(root.join("カフェ/第1話.takes/abc/x.txt"), "").unwrap();
        std::fs::write(root.join("メモ.txt"), "@みけ やあ\n").unwrap();
        std::fs::create_dir_all(root.join("メモ.media")).unwrap();
        assert_eq!(dirs(&root), vec!["カフェ".to_string()]);
        assert_eq!(list(&root), vec!["カフェ/第1話.txt".to_string(), "メモ.txt".to_string()]);
        assert_eq!(resolve(&root, "カフェ/第2話").unwrap(), root.join("カフェ/第2話.txt"));
        assert!(resolve(&root, "../外").is_err());
        assert!(resolve(&root, "カフェ/../../外.txt").is_err());
        assert!(resolve(&root, "a.takes/x").is_err());
        assert_eq!(resolve(&root, "第2話 長い").unwrap(), root.join("第2話 長い.txt"));
        assert!(resolve(&root, "a:b").is_err());
        assert_eq!(resolve_dir(&root, "").unwrap(), root);
        assert_eq!(resolve_dir(&root, "カフェ/新しい").unwrap(), root.join("カフェ/新しい"));
        assert!(resolve_dir(&root, "../外").is_err());
        assert!(resolve_dir(&root, "a.takes").is_err());
        let h = search(&root, "いらっしゃ", 10);
        assert_eq!(h, vec![Hit { path: "カフェ/第1話.txt".into(), line: Some(1), text: "@あいこ いらっしゃいませ".into() }]);
        assert_eq!(search(&root, "メモ", 10)[0].line, None);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn last_is_kept_and_checked() {
        let d = std::env::temp_dir().join(format!("cue-last-{}", std::process::id()));
        std::fs::create_dir_all(d.join("章")).unwrap();
        std::fs::write(d.join("章/b.txt"), "").unwrap();
        assert_eq!(last(&d), None);
        set_last(&d, &d.join("章/b.txt"));
        assert_eq!(last(&d), Some(d.join("章/b.txt")));
        std::fs::write(d.join(LAST), "../外.txt").unwrap();
        assert_eq!(last(&d), None);
        std::fs::write(d.join(LAST), r"\\server\share\a.txt").unwrap();
        assert_eq!(last(&d), None);
        std::fs::write(d.join(LAST), "章/消えた.txt").unwrap();
        assert_eq!(last(&d), None);
        let _ = std::fs::remove_dir_all(&d);
    }
}
