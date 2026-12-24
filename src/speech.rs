//! speech.cpp, fetched and run by 321CUE itself: the voice software that needs no Python.
//!
//! One release of speech.cpp is fetched once into the app's data folder, and its models with
//! `speech pull`. A model is served by `speech worker`, a child process spoken to in JSON Lines
//! on stdin and stdout (its docs/worker.md), so no port is opened. The worker holds one model;
//! another model is another worker. A persona's reference voice is added to the worker by
//! `add_voice` the first time a line of it is made, named by its content.
//!
//! Under WSL the Windows build is run, since a Linux build there sees no GPU.

use crate::backend::{GenError, Inputs, ModelInfo, Request, irodori_params, wav_bytes};
use anyhow::{Context, Result, bail};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::sync::mpsc;

/// The release 321CUE is written against, and the worker protocol of it. What is downloaded is
/// checked against the hashes below before it is unpacked: change them together.
pub const VERSION: &str = "0.20.0";
const PROTOCOL: u64 = 4;

/// The models offered, by speech.cpp's names, which are also their labels: a model here is
/// another voice software's than Irodori-TTS-Server's of the same weights (other audio for a
/// seed), so it must not share their takes. The first is the default.
pub struct Model {
    pub name: &'static str,
    /// Sampled in a few fixed steps with the guidance in its weights.
    few: bool,
    /// Takes a voice described in words.
    caption: bool,
}

pub const MODELS: [Model; 4] = [
    Model { name: "irodori-tts-v5", few: false, caption: true },
    Model { name: "irodori-tts-v5-pdd4", few: true, caption: true },
    Model { name: "irodori-tts-v5-mf", few: true, caption: false },
    Model { name: "irodori-tts-v5-pdd2", few: true, caption: true },
];

/// The steps a voice is sampled in unless the persona says: a take is made in about half the
/// time of the model's own 40, with its silences as quiet.
const STEPS: f64 = 10.0;

fn model(label: &str) -> Option<&'static Model> {
    MODELS.iter().find(|m| m.name == label)
}

fn loaded(m: &Model) -> String {
    format!("{} 読み込み済み", m.name)
}

pub fn info(m: &Model) -> ModelInfo {
    // irodori_params tells few-step models by these marks in a checkpoint's name.
    let mut params = irodori_params(if m.few { "x-pdd-" } else { "x" });
    if let Some(p) = params.iter_mut().find(|p| p.key == "num_steps") {
        p.default = STEPS;
    }
    ModelInfo { inputs: Inputs { reference: true, voice_caption: m.caption, ..Default::default() }, params }
}

/// The builds of the release: their names, the program in them, the SHA-256 of their zips.
const WINDOWS: Build = ("windows-x64-vulkan", "speech.exe", "cf375bfb105aa46ec982c041cd03826d7ff8aff98e31d2cc5cb103bafa3f30c2");
const MAC: Build = ("macos-arm64-metal", "speech", "51a42cc2b0ad5e084de9f82d9d382af9b777bfeb4f7f058c7fcbc1607940be3a");
const LINUX: Build = ("linux-x64-vulkan", "speech", "5f674b2d7ea2303a75f85f28255b30738c66922c9538e5f45c7eb2ad93265389");
type Build = (&'static str, &'static str, &'static str);

/// Which build to run here, and whether it is the Windows one run from WSL.
fn build() -> Option<(Build, bool)> {
    if cfg!(target_os = "windows") {
        Some((WINDOWS, false))
    } else if cfg!(all(target_os = "macos", target_arch = "aarch64")) {
        Some((MAC, false))
    } else if cfg!(all(target_os = "linux", target_arch = "x86_64")) {
        Some(if wsl() { (WINDOWS, true) } else { (LINUX, false) })
    } else {
        None
    }
}

fn wsl() -> bool {
    std::fs::read_to_string("/proc/version").is_ok_and(|v| v.to_lowercase().contains("microsoft"))
}

/// A path as the program sees it: under WSL, the Windows path.
fn native(path: &Path, wsl: bool) -> String {
    if wsl {
        if let Ok(o) = std::process::Command::new("wslpath").arg("-w").arg(path).output() {
            if o.status.success() {
                return String::from_utf8_lossy(&o.stdout).trim().to_string();
            }
        }
    }
    path.to_string_lossy().into_owned()
}

pub struct Speech {
    data: PathBuf,
    /// What it is doing, for the status line, while no worker is up.
    status: std::sync::Mutex<String>,
    /// One change of model at a time.
    lock: tokio::sync::Mutex<()>,
    worker: std::sync::Mutex<Option<Arc<Worker>>>,
}

/// Replaced in the settings (Irodori connected or let go), its worker ends with it.
impl Drop for Speech {
    fn drop(&mut self) {
        if let Some(w) = self.worker.lock().unwrap().take() {
            w.stop();
        }
    }
}

impl Speech {
    pub fn new(data: &Path) -> Self {
        Speech {
            data: data.to_path_buf(),
            status: std::sync::Mutex::new("音声モデルはまだ読み込まれていません".into()),
            lock: tokio::sync::Mutex::new(()),
            worker: std::sync::Mutex::new(None),
        }
    }

    pub fn supported() -> bool {
        build().is_some()
    }

    fn say(&self, s: impl Into<String>) {
        *self.status.lock().unwrap() = s.into();
    }

    fn log(&self) -> PathBuf {
        self.data.join("speech.log")
    }

    /// The worker that is up, if any.
    pub fn current(&self) -> Option<Arc<Worker>> {
        self.worker.lock().unwrap().clone().filter(|w| w.alive.load(Ordering::SeqCst))
    }

    /// Whether a model is being fetched or loaded.
    pub fn preparing(&self) -> bool {
        self.lock.try_lock().is_err()
    }

    pub fn status(&self) -> String {
        let s = self.status.lock().unwrap().clone();
        // A worker that ended by itself leaves this behind.
        match &*self.worker.lock().unwrap() {
            Some(w) if s == loaded(w.model) && !w.alive.load(Ordering::SeqCst) => "音声モデルは読み込まれていません".into(),
            _ => s,
        }
    }

    /// The program, fetched first if it is not here.
    async fn program(&self) -> Result<(PathBuf, bool)> {
        let ((build, exe, want), wsl) = build().context("この OS に対応した speech.cpp はありません")?;
        let dir = self.data.join("engines").join(format!("speech-{VERSION}-{build}"));
        let path = dir.join(exe);
        if path.exists() {
            return Ok((path, wsl));
        }
        self.say("音声エンジンをダウンロードしています（初回のみ）");
        let url = format!("https://github.com/nyosegawa/speech.cpp/releases/download/v{VERSION}/speech-{VERSION}-{build}.zip");
        let zip = crate::update::fetch(&url, |p| self.say(format!("音声エンジンをダウンロードしています（初回のみ）　{p}%")))
            .await
            .map_err(|e| anyhow::anyhow!("音声エンジンをダウンロードできませんでした。インターネットの接続を確認してください（{e:#}）"))?;
        let got = hex(&Sha256::digest(&zip));
        if got != want {
            bail!("ダウンロードした speech.cpp が壊れています（SHA-256 が一致しません）");
        }
        // Unpacked beside, then moved in whole, so a half-unpacked folder is never taken for one.
        let part = dir.with_extension("part");
        let _ = std::fs::remove_dir_all(&part);
        std::fs::create_dir_all(&part)?;
        zip::ZipArchive::new(std::io::Cursor::new(zip))?.extract(&part)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(part.join(exe), std::fs::Permissions::from_mode(0o755));
        }
        std::fs::rename(&part, &dir)?;
        Ok((path, wsl))
    }

    /// Fetches a model unless it is here, saying how far it has got.
    async fn pull(&self, exe: &Path, name: &str) -> Result<()> {
        let mut child = crate::desktop::quiet(&mut tokio::process::Command::new(exe))
            .args(["pull", name])
            .env("SPEECH_NO_UPDATE_CHECK", "1")
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::piped())
            .kill_on_drop(true)
            .spawn()
            .context("speech.cpp を実行できません")?;
        let mut lines = BufReader::new(child.stderr.take().unwrap()).lines();
        let mut last = String::new();
        while let Some(l) = lines.next_line().await? {
            if let Some(p) = pulled(&l) {
                self.say(format!("音声モデルをダウンロードしています（初回のみ）　{p}"));
            }
            if !l.trim().is_empty() {
                last = l;
            }
        }
        let status = child.wait().await?;
        if !status.success() {
            bail!("音声モデルをダウンロードできませんでした。インターネットの接続と、ディスクの空き容量を確認してください（{}）", last.trim());
        }
        Ok(())
    }

    /// Make the worker serve `label`, fetching what it needs first.
    pub async fn switch(&self, label: &str) -> Result<()> {
        let _one = self.lock.lock().await;
        let m = model(label).with_context(|| format!("speech.cpp に {label} はありません"))?;
        if self.current().is_some_and(|w| w.model.name == m.name) {
            return Ok(());
        }
        self.say("音声エンジンを準備しています");
        let r = async {
            let (exe, wsl) = self.program().await?;
            self.pull(&exe, m.name).await?;
            if let Some(old) = self.worker.lock().unwrap().take() {
                old.stop();
            }
            self.say("音声モデルを読み込んでいます");
            let w = Worker::start(&exe, wsl, m, &self.log()).await?;
            *self.worker.lock().unwrap() = Some(w);
            self.say(loaded(m));
            Ok(())
        }
        .await;
        if let Err(e) = &r {
            self.say(format!("{e:#}"));
        }
        r
    }
}

/// One `speech worker`, serving one model.
pub struct Worker {
    pub model: &'static Model,
    wsl: bool,
    stdin: tokio::sync::Mutex<tokio::process::ChildStdin>,
    /// Messages of each request in flight, by id.
    pending: Arc<std::sync::Mutex<HashMap<String, mpsc::UnboundedSender<Value>>>>,
    /// The voices added, by name.
    voices: tokio::sync::Mutex<HashSet<String>>,
    /// The request options the model takes.
    options: HashSet<String>,
    rate: u32,
    alive: Arc<AtomicBool>,
    next: AtomicU64,
    child: std::sync::Mutex<Option<tokio::process::Child>>,
}

impl Worker {
    async fn start(exe: &Path, wsl: bool, m: &'static Model, log: &Path) -> Result<Arc<Self>> {
        let err = std::fs::OpenOptions::new().create(true).append(true).open(log).map(std::process::Stdio::from).unwrap_or_else(|_| std::process::Stdio::null());
        let mut child = crate::desktop::quiet(&mut tokio::process::Command::new(exe))
            .args(["worker", m.name])
            .env("SPEECH_NO_UPDATE_CHECK", "1")
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::piped())
            .stderr(err)
            .kill_on_drop(true)
            .spawn()
            .context("speech.cpp を実行できません")?;
        let stdin = child.stdin.take().unwrap();
        let mut out = BufReader::new(child.stdout.take().unwrap()).lines();
        // The first line: ready, or why it cannot start.
        let first = tokio::time::timeout(std::time::Duration::from_secs(600), out.next_line())
            .await
            .context("speech.cpp の準備が10分たっても終わりません")??
            .with_context(|| format!("speech.cpp が応答せずに終了しました（{}）", log.display()))?;
        let ready: Value = serde_json::from_str(&first).with_context(|| format!("speech.cpp の応答を読み取れません: {first}"))?;
        if ready["type"] != "ready" {
            bail!("speech.cpp が {} を読み込めませんでした: {}", m.name, ready["error"]["message"].as_str().unwrap_or(&first));
        }
        if ready["protocol"].as_u64() != Some(PROTOCOL) {
            bail!("speech.cpp のバージョンが合いません（protocol {}）", ready["protocol"]);
        }
        let info = &ready["model"];
        let options = info["options"].as_array().into_iter().flatten().filter_map(|o| o["name"].as_str().map(String::from)).collect();
        let rate = info["sample_rate"].as_u64().unwrap_or(48_000) as u32;
        let alive = Arc::new(AtomicBool::new(true));
        let pending: Arc<std::sync::Mutex<HashMap<String, mpsc::UnboundedSender<Value>>>> = Default::default();
        {
            let (alive, pending) = (alive.clone(), pending.clone());
            tokio::spawn(async move {
                while let Ok(Some(l)) = out.next_line().await {
                    let Ok(v) = serde_json::from_str::<Value>(&l) else { continue };
                    let Some(id) = v["id"].as_str() else { continue };
                    let done = matches!(v["type"].as_str(), Some("end" | "error" | "cancelled"));
                    let mut p = pending.lock().unwrap();
                    if let Some(tx) = p.get(id) {
                        let _ = tx.send(v.clone());
                    }
                    if done {
                        p.remove(id);
                    }
                }
                // Gone: the requests in flight see their channels close.
                alive.store(false, Ordering::SeqCst);
                pending.lock().unwrap().clear();
            });
        }
        Ok(Arc::new(Worker {
            model: m,
            wsl,
            stdin: tokio::sync::Mutex::new(stdin),
            pending,
            voices: Default::default(),
            options,
            rate,
            alive,
            next: AtomicU64::new(0),
            child: std::sync::Mutex::new(Some(child)),
        }))
    }

    fn stop(&self) {
        self.alive.store(false, Ordering::SeqCst);
        // kill_on_drop: dropping the child ends the process.
        self.child.lock().unwrap().take();
    }

    /// Sends one request and gives the channel of its messages.
    async fn send(&self, mut msg: Value) -> Result<mpsc::UnboundedReceiver<Value>, GenError> {
        let id = format!("r{}", self.next.fetch_add(1, Ordering::SeqCst));
        msg["id"] = json!(id);
        let (tx, rx) = mpsc::unbounded_channel();
        self.pending.lock().unwrap().insert(id, tx);
        let mut line = msg.to_string();
        line.push('\n');
        let mut w = self.stdin.lock().await;
        w.write_all(line.as_bytes()).await.map_err(|e| GenError::BackendDown(e.to_string()))?;
        w.flush().await.map_err(|e| GenError::BackendDown(e.to_string()))?;
        Ok(rx)
    }

    /// Waits for a request's terminal message: `end`, or the error it stands for.
    async fn finish(rx: &mut mpsc::UnboundedReceiver<Value>) -> Result<Value, GenError> {
        loop {
            let v = rx.recv().await.ok_or_else(|| GenError::BackendDown("speech.cpp が停止しました".into()))?;
            if let Some(r) = terminal(v) {
                return r;
            }
        }
    }

    pub async fn generate(&self, req: &Request, seed: u64) -> Result<Vec<u8>, GenError> {
        if !self.alive.load(Ordering::SeqCst) {
            return Err(GenError::BackendDown("speech.cpp が停止しました".into()));
        }
        let voice = match &req.ref_wav {
            Some(path) => {
                // Named by its content, so a replaced file is added again under a new name.
                let name = format!("v{}", req.ref_sha256.as_deref().map(|h| &h[..h.len().min(16)]).unwrap_or("0"));
                let mut voices = self.voices.lock().await;
                if !voices.contains(&name) {
                    let mut rx = self.send(json!({ "type": "add_voice", "name": name, "path": native(Path::new(path), self.wsl) })).await?;
                    match Self::finish(&mut rx).await {
                        // Asked before by a line given up while it was being read.
                        Err(GenError::UnsupportedInput(e) | GenError::GenerationFailed(e)) if e.contains("already a voice") => {}
                        r => drop(r?),
                    }
                    voices.insert(name.clone());
                }
                name
            }
            None => "none".to_string(),
        };
        let mut msg = json!({ "type": "synthesize", "text": req.input, "voice": voice, "seed": seed });
        if !self.model.few {
            msg["steps"] = json!(STEPS as u64);
        }
        if req.ref_wav.is_none() {
            if let Some(c) = &req.voice_caption {
                msg["voice_caption"] = json!(c);
            }
        }
        if let Some(s) = &req.style_caption {
            msg["instructions"] = json!(s);
        }
        if let Some(p) = req.params.as_object() {
            for (k, v) in p {
                // Irodori-TTS-Server's name for the same option.
                let k = if k == "num_steps" { "steps" } else { k.as_str() };
                if self.options.contains(k) {
                    msg[k] = v.clone();
                }
            }
        }
        let mut rx = self.send(msg).await?;
        let mut pcm = Vec::new();
        loop {
            let v = rx.recv().await.ok_or_else(|| GenError::BackendDown("speech.cpp が停止しました".into()))?;
            if v["type"] == "chunk" {
                pcm.extend(base64_decode(v["pcm"].as_str().unwrap_or_default()).map_err(GenError::GenerationFailed)?);
            } else if let Some(r) = terminal(v) {
                r?;
                return Ok(wav_bytes(&pcm, self.rate));
            }
        }
    }
}

/// A request's last message as its outcome; None for one that is not its last.
fn terminal(v: Value) -> Option<Result<Value, GenError>> {
    match v["type"].as_str()? {
        "end" => Some(Ok(v)),
        "error" => {
            let e = &v["error"];
            let said = format!("{}{}", e["message"].as_str().unwrap_or("?"), e["option"].as_str().map(|o| format!("（{o}）")).unwrap_or_default());
            Some(Err(match e["code"].as_str() {
                Some("unsupported" | "out_of_range" | "invalid_argument") => GenError::UnsupportedInput(said),
                _ => GenError::GenerationFailed(said),
            }))
        }
        "cancelled" => Some(Err(GenError::GenerationFailed("キャンセルされました".into()))),
        _ => None,
    }
}

/// How far a download has got, of a line `speech pull` prints: "  87 MB of 842 MB, 10%, 5.2 MB/s".
/// The first of them comes after a tenth, so the line before it tells that it has begun.
fn pulled(line: &str) -> Option<String> {
    if line.starts_with("Fetching ") {
        return Some(format!("0 MB / {}　0%", line.split_once(" (")?.1.split_once(')')?.0));
    }
    let mut parts = line.trim().split(", ");
    let size = parts.next()?.replace(" of ", " / ");
    Some(format!("{size}　{}", parts.find(|p| p.ends_with('%'))?))
}

pub fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

/// Standard base64, as the worker sends PCM.
fn base64_decode(s: &str) -> Result<Vec<u8>, String> {
    let val = |c: u8| match c {
        b'A'..=b'Z' => Some(c - b'A'),
        b'a'..=b'z' => Some(c - b'a' + 26),
        b'0'..=b'9' => Some(c - b'0' + 52),
        b'+' => Some(62),
        b'/' => Some(63),
        _ => None,
    };
    let mut out = Vec::with_capacity(s.len() * 3 / 4);
    let (mut acc, mut bits) = (0u32, 0);
    for &c in s.as_bytes() {
        if c == b'=' {
            break;
        }
        acc = (acc << 6) | val(c).ok_or("speech.cpp の音声を読み取れません")? as u32;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn how_far_a_download_has_got() {
        assert_eq!(pulled("  87 MB of 842 MB, 10%, 5.2 MB/s").unwrap(), "87 MB / 842 MB　10%");
        assert_eq!(pulled("Fetching irodori-tts-v5, Irodori-TTS-1.3B-v5-Q8_0.gguf (1.66 GB), from https://x into C:\\x").unwrap(), "0 MB / 1.66 GB　0%");
        assert_eq!(pulled("Fetched irodori-tts-v5 in 10 s and checked its SHA-256"), None);
    }

    #[test]
    fn base64_of_pcm() {
        assert_eq!(base64_decode("AAECAwQ=").unwrap(), [0, 1, 2, 3, 4]);
        assert_eq!(base64_decode("//8=").unwrap(), [255, 255]);
        assert!(base64_decode("a$").is_err());
    }

    #[test]
    fn few_step_models_offer_speed_alone() {
        let keys = |l: &str| info(model(l).unwrap()).params.iter().map(|p| p.key).collect::<Vec<_>>();
        assert_eq!(keys("irodori-tts-v5-pdd4"), ["speed"]);
        assert!(info(model("irodori-tts-v5").unwrap()).params.iter().any(|p| p.key == "num_steps" && p.default == STEPS));
        assert!(!info(model("irodori-tts-v5-mf").unwrap()).inputs.voice_caption);
    }
}
