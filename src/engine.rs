//! The working state of one open script: text, takes on disk, adoptions, and the
//! generation queue. The files are the truth; this keeps them in step.

use crate::acting::{Acting, Want};
use crate::backend::{self, Backend, GenError, Health, Request};
use crate::persona::{Personas, plain_file};
use crate::script::{self, Kind};
use crate::sidecar::{self, Entry, Sidecar};
use anyhow::{Context, Result};
use serde::Serialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::SystemTime;
use tokio::sync::{Notify, broadcast};

pub struct Config {
    pub script: PathBuf,
    pub personas: Arc<Personas>,
    pub takes_per_line: u32,
    pub workers: usize,
    /// Make takes as lines are written (on), or only for lines asked for (off).
    /// Shared by every script opened in this run.
    pub auto: Arc<AtomicBool>,
    /// The voice software in use is set to wait for "生成" (one paid by use): manual, whatever
    /// `auto` says.
    pub always_manual: bool,
    /// Turns acting words into what the backend reads.
    pub acting: Arc<Acting>,
    /// Tells the pages that something changed. One for the whole run, so a page goes on hearing
    /// when the open script is opened again.
    pub changed: broadcast::Sender<()>,
}

#[derive(Clone)]
struct Job {
    key: String,
    seed: u64,
    req: Request,
    /// Whose voice it is, to mark the persona when the model refuses it.
    speaker: Option<String>,
    /// The line's place in the script, kept up by reconcile: the line nearest the cursor goes first.
    pos: usize,
    /// The line has no take yet: its first goes before the rest of every line.
    first: bool,
}

#[derive(Default)]
struct Inner {
    text: String,
    /// The texts given out or sent in lately, by version: what a change was made to, for `save_text`.
    known: VecDeque<(String, String)>,
    sidecar: Vec<Entry>,
    /// The reference video, as the sidecar keeps it, and its length as the page measured it.
    video: Option<String>,
    video_seconds: Option<f64>,
    sounds: Vec<sidecar::Sound>,
    lanes: std::collections::BTreeMap<String, sidecar::Lane>,
    queue: VecDeque<Job>,
    running: HashSet<(String, u64)>,
    wanted: HashSet<String>,
    /// Keys asked for by hand; in manual mode only these are made.
    asked: HashSet<String>,
    errors: HashMap<String, String>,
    /// Takes the server refused or broke on, by key: their seeds and the last reason. They are
    /// not sent again by themselves; asking for the line again (its "!" cell) clears them.
    take_failures: HashMap<String, (HashSet<u64>, GenError)>,
    /// Personas whose voice the model refused, and why: marked on the persona until it changes.
    refused: HashMap<String, String>,
    /// The line the cursor is on (its place in the script), told by the page.
    focus: Option<usize>,
    /// A way to stop each take being made, for when its line changes meanwhile.
    cancel: HashMap<(String, u64), Arc<Notify>>,
    health: Option<Health>,
    /// A worker is changing the server's model; nothing is sent meanwhile.
    switching: bool,
    /// Models whose server could not be started, and why. Their lines wait until asked again.
    failed: HashMap<String, String>,
    /// Whether words outside the palette could be turned at the last check.
    acting: Option<crate::embed::Status>,
    ref_hash_cache: HashMap<PathBuf, (SystemTime, String)>,
    /// The script as another program left it at the last look, until it is the same twice.
    seen: Option<String>,
    /// How often the engine went down while making a take.
    downs: HashMap<(String, u64), u32>,
}

pub struct Engine {
    cfg: Config,
    pub backend: Arc<Backend>,
    pub personas: Arc<Personas>,
    inner: Mutex<Inner>,
    work: Notify,
    pub changed: broadcast::Sender<()>,
    /// Set when another script is opened: the loops of this one end.
    closed: AtomicBool,
    /// Held while a take is written.
    writing: Mutex<()>,
    /// Something outside the queue (persona candidates) needs the model the server holds now.
    holds: std::sync::atomic::AtomicUsize,
}

#[derive(Serialize)]
pub struct TakeView {
    pub id: String,
    pub url: String,
    pub seconds: Option<f64>,
}

#[derive(Serialize)]
pub struct LineView {
    #[serde(flatten)]
    pub line: script::Line,
    /// Index among dialogue lines; the sidecar is in this order.
    pub dialogue: Option<usize>,
    pub key: Option<String>,
    pub takes: Vec<Option<TakeView>>,
    pub generating: usize,
    pub adopted: Option<String>,
    /// The adopted take was made under conditions that no longer hold.
    pub stale: bool,
    /// Takes made under conditions that no longer hold that the line keeps (the adopted one,
    /// and the one adopted before), to be heard and chosen again.
    pub old_takes: Vec<TakeView>,
    pub error: Option<String>,
    /// Takes that failed and wait to be asked for again, and what kind of failure it was.
    pub failed: usize,
    pub failure: Option<GenError>,
    /// Its model could not be fetched or loaded: asked for again (`generate`), that is tried again.
    pub again: bool,
    /// What is sent to the backend for this line: the words with the acting turned into tags.
    pub sent: Option<String>,
    /// For dialogue with its own acting: the tag it turns into, the base of the line.
    pub base: Option<crate::acting::Choice>,
    /// For dialogue: seconds from the end of the line above to its start.
    pub gap: Option<f64>,
    /// For dialogue: the second it is pinned at.
    pub at: Option<f64>,
}

#[derive(Serialize)]
pub struct StateView {
    pub path: String,
    pub version: String,
    pub text: String,
    pub lines: Vec<LineView>,
    pub queued: usize,
    pub running: usize,
    pub health: Option<Health>,
    pub takes_per_line: u32,
    pub personas: Vec<PersonaItem>,
    /// Dialogue lines that still need takes, and lines being generated now.
    pub lines_waiting: usize,
    pub lines_generating: usize,
    pub auto: bool,
    /// The voice software in use always waits for "生成".
    pub always_manual: bool,
    /// The system has a window of its own to choose a folder in (`desktop::pick_folder`).
    pub can_pick: bool,
    /// The acting words in the script and what each turns into: `{"acting": {"笑いながら": {...}}, "sound": {...}}`.
    pub acting: Value,
    /// Whether words outside the palette can be turned (the embedding model is loaded).
    pub acting_status: crate::embed::Status,
    /// The reference video's path relative to the script's folder, when it is there.
    pub video: Option<String>,
    /// Every dialogue line's entry, the sounds and the lanes.
    pub timeline: sidecar::Timeline,
}

#[derive(Serialize)]
pub struct PersonaItem {
    pub name: String,
    pub has_voice: bool,
    pub voice_url: Option<String>,
    pub image_url: Option<String>,
    pub color: Option<u8>,
    pub voice_caption: String,
    /// How fast it usually speaks: a line's own speed is times this.
    pub speed: Option<f64>,
    /// The model refused this persona's voice: why, until the persona changes.
    pub refused: Option<String>,
    /// When it was last changed, in milliseconds.
    pub changed: Option<u64>,
}

/// The text a backend reads for a dialogue line: the line's own acting becomes a tag at
/// the head, a range becomes a tag before its words (and the base comes back after it), a
/// point becomes a tag where it stands. Words that cannot be turned yet stop the line.
pub fn compose(acting: &Acting, line: &script::Line) -> Result<String, String> {
    use script::Seg;
    let segs = script::segments(&line.body);
    let says = !script::plain_words(&line.body).is_empty();
    if !says {
        return Err(String::new());
    }
    let base = match &line.acting {
        Some(d) => Some(acting.convert(d, Want::Acting)?),
        None => None,
    };
    let mut s = String::new();
    if let Some(b) = &base {
        s += &b.open();
    }
    for seg in &segs {
        match seg {
            Seg::Text(_) | Seg::Reading { .. } => s += &seg.spoken(),
            Seg::Point(p) if p.is_empty() => {}
            Seg::Point(p) => s += &acting.convert(p, Want::Sound)?.open(),
            Seg::Range { acting: words, .. } => {
                let c = acting.convert(words, Want::Acting)?;
                // Inside a line said one way, the words are said both ways: one tag with both,
                // as the model reads descriptions joined by commas.
                match base.as_ref().filter(|b| !b.scoped && !c.scoped) {
                    Some(b) => s += &format!("[{}, {}]", b.open().trim_matches(['[', ']']), c.open().trim_matches(['[', ']'])),
                    None => s += &c.open(),
                }
                s += &seg.spoken();
                if c.scoped {
                    s += &c.close();
                } else if let Some(b) = base.as_ref().filter(|b| !b.scoped) {
                    s += &b.open();
                }
            }
        }
    }
    if let Some(b) = &base {
        s += &b.close();
    }
    Ok(s.trim().to_string())
}

/// The model a line of this persona is made with, and why it cannot be made now, if so.
///
/// The model is the persona's, by the name the backend shows. One with none is given the default
/// as soon as it is known (`Personas::fill_models`), so what is connected later never changes a
/// voice; only the fake voice leaves it out. The name goes into the line's key, so changing one persona's
/// model makes only its lines old. Irodori-TTS-Server holds one model, fixed when it starts:
/// when 321CUE has commands to start it, a line of another offered model is made after the
/// server is started again with it; without them, the line keeps its key and its takes but
/// waits until the server is started with that model by hand.
pub fn model_for(health: Option<&Health>, failed: &HashMap<String, String>, persona: &str, chosen: Option<&str>) -> Result<(String, Option<String>), String> {
    let Some(h) = health else { return Err(DOWN.into()) };
    let loaded = h.loaded.as_deref().filter(|_| h.ok);
    let default = default_model(h);
    // With more than one software, one not answering is waited for: a persona with no model is
    // the first software's, and one whose model another software also has is not passed to it.
    let down = |m: &str| h.groups.iter().any(|(_, ms, ok)| !ok && ms.iter().any(|x| x == m));
    // Its model known from before, the line keeps its key and takes while it waits.
    if let (None, Some((_, ms, false))) = (chosen, h.groups.first()) {
        return ms.first().map(|m| (m.clone(), Some(DOWN.into()))).ok_or_else(|| DOWN.into());
    }
    let Some(m) = chosen.or(default) else { return Err(DOWN.into()) };
    let of_down = down(m);
    let why = if of_down {
        Some(format!("「{persona}」のモデル {m} の外部サーバーが動いていないため、声を生成できません"))
    } else if h.switchable {
        if !h.models.iter().any(|x| x == m) {
            Some(format!("「{persona}」のモデル {m} が見つかりません。外部サーバーのモデルの場合は、設定で接続してください"))
        } else {
            failed.get(m).cloned()
        }
    } else {
        match loaded {
            Some(l) if l == m => None,
            None => Some(DOWN.into()),
            Some(l) => Some(format!(
                "「{persona}」のモデル {m} は、外部サーバーに読み込まれていません（現在は {l}）。Irodori-TTS-Server では、起動時に指定したモデルしか使えません。{m} を指定して起動し直してください。設定に起動コマンドを書くと、321CUE がモデルを切り替えます"
            )),
        }
    };
    Ok((m.to_string(), why))
}

const DOWN: &str = "音声エンジンが動いていないため、声を生成できません";

/// The model of a persona that has none: the first offered, or the one held by a server that
/// holds only one.
fn default_model(h: &Health) -> Option<&str> {
    if h.switchable { h.models.first().map(String::as_str) } else { h.loaded.as_deref().filter(|_| h.ok) }
}

/// In `<台本>.takes/`: the script as an agent last left it.
const AGENT_FILE: &str = "agent.txt";

fn remember(known: &mut VecDeque<(String, String)>, version: &str, text: &str) {
    if known.iter().any(|(v, _)| v == version) {
        return;
    }
    // shortcut: a page left more than 100 changes behind has its next one refused, raise it if that is seen.
    if known.len() >= 100 {
        known.pop_front();
    }
    known.push_back((version.to_string(), text.to_string()));
}

#[derive(Serialize)]
pub struct Saved {
    pub version: String,
    /// The script now, when others' changes are in it too.
    pub merged: Option<String>,
    /// Lines that gave way: the agent's when the agent saved, or those the person's save went over.
    pub lost: Vec<String>,
}

pub fn version_of(text: &str) -> String {
    hex(&Sha256::digest(text.as_bytes()))[..16].to_string()
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn seed_for(key: &str, k: u32) -> u64 {
    let h = Sha256::digest(format!("{key}/{k}").as_bytes());
    u32::from_le_bytes(h[..4].try_into().unwrap()) as u64
}

/// A script as the page knows it: lines end with \n alone and no mark stands before the first,
/// whatever editor of Windows' wrote it.
pub fn read_script(path: &Path) -> std::io::Result<String> {
    let t = std::fs::read_to_string(path)?;
    Ok(t.strip_prefix('\u{feff}').unwrap_or(&t).replace("\r\n", "\n"))
}

pub fn write_atomic(path: &Path, bytes: &[u8]) -> Result<()> {
    use std::io::Write;
    static N: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("");
    let tmp = path.with_extension(format!("{ext}.{}.tmp", N.fetch_add(1, Ordering::Relaxed)));
    // Made new: one lying there already may be a link in a folder someone gave, and lead to another file.
    let _ = std::fs::remove_file(&tmp);
    let r = std::fs::File::create_new(&tmp).and_then(|mut f| f.write_all(bytes)).and_then(|_| std::fs::rename(&tmp, path));
    if r.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    Ok(r?)
}

impl Engine {
    pub fn new(cfg: Config, backend: Arc<Backend>) -> Result<Arc<Self>> {
        if !cfg.script.exists() {
            if let Some(dir) = cfg.script.parent() {
                std::fs::create_dir_all(dir)
                    .with_context(|| format!("フォルダを作成できません: {}", dir.display()))?;
            }
            std::fs::write(&cfg.script, "")
                .with_context(|| format!("台本を作成できません: {}", cfg.script.display()))?;
        }
        let text = read_script(&cfg.script)
            .with_context(|| format!("台本を読み込めません: {}", cfg.script.display()))?;
        let changed = cfg.changed.clone();
        let personas = cfg.personas.clone();
        let e = Arc::new(Engine {
            cfg,
            backend,
            personas,
            inner: Mutex::new(Inner { text, ..Default::default() }),
            work: Notify::new(),
            changed,
            closed: AtomicBool::new(false),
            writing: Mutex::new(()),
            holds: Default::default(),
        });
        let sc = e.read_sidecar()?;
        {
            let mut g = e.inner.lock().unwrap();
            let lines = dialogue_raws(&g.text);
            g.sidecar = sidecar::carry(&sc.lines, &lines);
            g.video = sc.video;
            g.video_seconds = sc.video_seconds;
            g.sounds = sc.sounds;
            g.lanes = sc.lanes;
        }
        Ok(e)
    }

    fn stem(&self) -> String {
        self.cfg.script.file_stem().unwrap().to_string_lossy().into_owned()
    }
    fn dir(&self) -> PathBuf {
        self.cfg.script.parent().map(Path::to_path_buf).unwrap_or_else(|| ".".into())
    }
    pub fn takes_dir(&self) -> PathBuf {
        self.dir().join(format!("{}.takes", self.stem()))
    }
    fn sidecar_path(&self) -> PathBuf {
        self.dir().join(format!("{}.json", self.stem()))
    }

    fn read_sidecar(&self) -> Result<Sidecar> {
        let p = self.sidecar_path();
        let b = match std::fs::read(&p) {
            Ok(b) => b,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Sidecar::default()),
            Err(e) => return Err(e).with_context(|| format!("{} を読み込めません", p.display())),
        };
        Ok(serde_json::from_slice(&b).map(Sidecar::sane).unwrap_or_else(|e| {
            eprintln!("{} を読み取れません（{e}）", p.display());
            Sidecar::default()
        }))
    }

    fn save_sidecar(&self, g: &Inner) -> Result<()> {
        let sc = Sidecar {
            version: 1,
            video: g.video.clone(),
            video_seconds: g.video_seconds,
            lines: g.sidecar.clone(),
            sounds: g.sounds.clone(),
            lanes: g.lanes.clone(),
        };
        let mut s = serde_json::to_string_pretty(&sc)?;
        s.push('\n');
        let p = self.sidecar_path();
        // What cannot be read is put aside, not lost; and only now, as it may be another program's, beside a text only looked at.
        if std::fs::read(&p).is_ok_and(|b| serde_json::from_slice::<Sidecar>(&b).is_err()) {
            std::fs::rename(&p, p.with_extension("json.broken"))?;
        }
        write_atomic(&p, s.as_bytes())
    }

    fn notify(&self) {
        let _ = self.changed.send(());
    }

    /// Take in the script as someone changed it from the version `base`. What was changed meanwhile
    /// stays (`script::merge`): on the same line the person's stands, not the agent's. None when
    /// `base` is not known. The version told back is that of `text`, which the sender has.
    pub fn save_text(&self, text: String, base: &str, agent: bool) -> Result<Option<Saved>> {
        // What an editor wrote in the last moment is not known yet.
        self.reload_if_changed();
        let version = version_of(&text);
        let (merged, lost) = {
            let mut g = self.inner.lock().unwrap();
            // The script as it is now is known even when no one has read it since 321CUE started.
            let Some(was) = g.known.iter().find(|(v, _)| v == base).map(|(_, t)| t.clone()).or_else(|| (version_of(&g.text) == base).then(|| g.text.clone())) else { return Ok(None) };
            let (merged, lost) = if was == g.text { (text.clone(), Vec::new()) } else if agent { script::merge(&was, &g.text, &text) } else { script::merge(&was, &text, &g.text) };
            remember(&mut g.known, &version, &text);
            remember(&mut g.known, &version_of(&merged), &merged);
            if merged != g.text {
                write_atomic(&self.cfg.script, merged.as_bytes())?;
                self.apply_text(&mut g, merged.clone());
            }
            if agent {
                // Kept with the script, so that an agent of another day is told what the person changed since.
                write_atomic(&self.takes_dir().join(AGENT_FILE), merged.as_bytes())?;
            }
            (merged, lost)
        };
        self.reconcile();
        Ok(Some(Saved { version, merged: (merged != text).then_some(merged), lost }))
    }

    /// The script for an agent to change: with what was changed since an agent last wrote it, if one did.
    pub fn read_for_agent(&self) -> Value {
        self.reload_if_changed();
        let mut g = self.inner.lock().unwrap();
        let (text, version) = (g.text.clone(), version_of(&g.text));
        remember(&mut g.known, &version, &text);
        let since = std::fs::read_to_string(self.takes_dir().join(AGENT_FILE)).ok().map(|was| script::changes(&was, &text));
        json!({ "script": self.cfg.script, "version": version, "text": text, "changed_since_agent": since })
    }

    /// Called by the watcher: pick up edits made outside the UI, once they are the same at two looks.
    /// A file being written may be seen empty or cut short, and the lines' choices would go with it.
    pub fn reload_when_settled(&self) {
        let Ok(text) = read_script(&self.cfg.script) else { return };
        {
            let mut g = self.inner.lock().unwrap();
            if text == g.text {
                g.seen = None;
                return;
            }
            if g.seen.as_ref() != Some(&text) {
                g.seen = Some(text);
                return;
            }
        }
        self.reload_if_changed();
    }

    pub fn reload_if_changed(&self) {
        let Ok(text) = read_script(&self.cfg.script) else { return };
        {
            let mut g = self.inner.lock().unwrap();
            // Empty all at once: more likely being written (`reload_when_settled` takes it if it stays so).
            if text == g.text || (text.is_empty() && g.seen.as_ref() != Some(&text)) {
                return;
            }
            g.seen = None;
            self.apply_text(&mut g, text);
        }
        self.reconcile();
    }

    fn apply_text(&self, g: &mut Inner, text: String) {
        let lines = dialogue_raws(&text);
        g.sidecar = sidecar::carry(&g.sidecar, &lines);
        g.text = text;
        let _ = self.save_sidecar(g);
    }

    /// The present key of a dialogue line.
    fn key_at(&self, g: &mut Inner, dialogue: usize) -> Option<String> {
        let line = script::parse(&g.text).into_iter().filter(|l| l.kind == Kind::Dialogue).nth(dialogue)?;
        self.request_for(g, &line, dialogue).ok().map(|(req, _)| Self::key_of(&req))
    }

    pub fn adopt(&self, dialogue: usize, take: Option<String>) -> Result<()> {
        {
            let mut g = self.inner.lock().unwrap();
            // The line's present key: a take adopted under other conditions is kept as 旧
            // when another is chosen, so the line can go back to it.
            let key = self.key_at(&mut g, dialogue);
            let e = g.sidecar.get_mut(dialogue).context("このセリフが見つかりません")?;
            // A line put in above meanwhile makes the number another line's: its takes are not this one's.
            if let (Some(t), Some(key)) = (&take, &key) {
                let of = |x: &str| x.split('/').next().unwrap_or_default().to_string();
                if of(t) != *key && ![&e.take, &e.old].into_iter().flatten().any(|x| of(x) == of(t)) {
                    anyhow::bail!("このテイクは、このセリフのものではありません");
                }
            }
            if let (Some(prev), Some(key)) = (&e.take, &key) {
                if !prev.starts_with(&format!("{key}/")) && take.as_ref() != Some(prev) {
                    e.old = Some(prev.clone());
                }
            }
            e.take = take;
            self.save_sidecar(&g)?;
        }
        self.notify();
        Ok(())
    }

    /// Set the pause before a dialogue line. None puts back the default.
    /// Pin a line at a second, or let it follow the line above again (None).
    pub fn set_pin(&self, dialogue: usize, at: Option<f64>) -> Result<()> {
        {
            let mut g = self.inner.lock().unwrap();
            let e = g.sidecar.get_mut(dialogue).context("このセリフが見つかりません")?;
            e.at = at.map(|x| (x.max(0.0) * 100.0).round() / 100.0);
            self.save_sidecar(&g)?;
        }
        self.notify();
        Ok(())
    }

    /// The reference video: a path relative to the script's folder, or None to take it away.
    pub fn set_video(&self, video: Option<String>, seconds: Option<f64>) -> Result<()> {
        {
            let mut g = self.inner.lock().unwrap();
            g.video = video;
            g.video_seconds = seconds;
            self.save_sidecar(&g)?;
        }
        self.notify();
        Ok(())
    }

    /// A sound put on the timeline: its file already in the script's folder.
    pub fn add_sound(&self, file: String, name: String, seconds: f64, lane: u32, start: f64) -> Result<String> {
        let id = {
            let mut g = self.inner.lock().unwrap();
            let mut n = g.sounds.len() + 1;
            while g.sounds.iter().any(|s| s.id == format!("s{n}")) {
                n += 1;
            }
            let id = format!("s{n}");
            g.sounds.push(sidecar::Sound { id: id.clone(), file, name, seconds, lane, start: start.max(0.0), from: 0.0, len: seconds, ..Default::default() });
            self.save_sidecar(&g)?;
            id
        };
        self.notify();
        Ok(id)
    }

    /// A sound changed: only the fields given. Kept inside its file.
    pub fn patch_sound(&self, id: &str, v: &Value) -> Result<()> {
        {
            let mut g = self.inner.lock().unwrap();
            let s = g.sounds.iter_mut().find(|s| s.id == id).context("音声が見つかりません")?;
            let num = |k: &str| v.get(k).and_then(Value::as_f64);
            let r = |x: f64| (x * 1000.0).round() / 1000.0;
            if let Some(x) = v.get("lane").and_then(Value::as_u64) { s.lane = x as u32; }
            if let Some(x) = num("start") { s.start = r(x.max(0.0)); }
            if let Some(x) = num("from") { s.from = r(x.min(s.seconds).max(0.0)); }
            if let Some(x) = num("len") { s.len = r(x); }
            s.len = s.len.min(s.seconds - s.from).max(0.01);
            if let Some(x) = num("gain") { s.gain = (x.clamp(-60.0, 24.0) * 10.0).round() / 10.0; }
            if let Some(x) = num("fade_in") { s.fade_in = r(x.max(0.0)); }
            if let Some(x) = num("fade_out") { s.fade_out = r(x.max(0.0)); }
            s.fade_in = s.fade_in.min(s.len);
            s.fade_out = s.fade_out.min(s.len - s.fade_in);
            self.save_sidecar(&g)?;
        }
        self.notify();
        Ok(())
    }

    /// The sound taken off the timeline. Its file stays, so undoing brings it back.
    pub fn delete_sound(&self, id: &str) -> Result<()> {
        {
            let mut g = self.inner.lock().unwrap();
            g.sounds.retain(|s| s.id != id);
            self.save_sidecar(&g)?;
        }
        self.notify();
        Ok(())
    }

    /// A lane's level, mute and solo. Left at the usual (0 dB, on), it is forgotten.
    pub fn set_lane(&self, key: &str, lane: sidecar::Lane) -> Result<()> {
        {
            let mut g = self.inner.lock().unwrap();
            let lane = sidecar::Lane { gain: (lane.gain.clamp(-60.0, 24.0) * 10.0).round() / 10.0, ..lane };
            if lane == sidecar::Lane::default() { g.lanes.remove(key); } else { g.lanes.insert(key.to_string(), lane); }
            self.save_sidecar(&g)?;
        }
        self.notify();
        Ok(())
    }

    pub fn set_line_gain(&self, dialogue: usize, gain: Option<f64>) -> Result<()> {
        {
            let mut g = self.inner.lock().unwrap();
            let e = g.sidecar.get_mut(dialogue).context("このセリフが見つかりません")?;
            e.gain = gain.map(|x| (x.clamp(-60.0, 24.0) * 10.0).round() / 10.0).filter(|x| *x != 0.0);
            self.save_sidecar(&g)?;
        }
        self.notify();
        Ok(())
    }

    /// How fast these lines are spoken, times their personas' usual. The voice is made again for
    /// them alone; the take a line had is kept as 旧, and is its own again when the speed is put back.
    pub fn set_line_speed(&self, dialogues: &[usize], speed: Option<f64>) -> Result<()> {
        {
            let mut g = self.inner.lock().unwrap();
            let speakers: Vec<_> = script::parse(&g.text).into_iter().filter(|l| l.kind == Kind::Dialogue).map(|l| l.speaker).collect();
            let (min, max) = backend::SPEED;
            anyhow::ensure!(dialogues.iter().all(|d| *d < g.sidecar.len()), "このセリフが見つかりません");
            for &d in dialogues {
                // As far as its persona's own speed leaves room for.
                // Nothing chosen, now or before: the first take is what plays, so it is the one that was the line's.
                if g.sidecar[d].take.is_none() && g.sidecar[d].old.is_none() {
                    g.sidecar[d].take = self.key_at(&mut g, d).and_then(|key| Some(format!("{key}/{}", self.take_slots(&key).into_iter().flatten().next()?)));
                }
                let usual = speakers.get(d).cloned().flatten().and_then(|n| self.personas.view(&n).params["speed"].as_f64()).unwrap_or(1.0).clamp(min, max);
                g.sidecar[d].speed =
                    speed.filter(|x| *x != 1.0).map(|x| (x.clamp(min / usual, max / usual) * 100.0).round() / 100.0).filter(|x| *x != 1.0);
                if let Some(key) = self.key_at(&mut g, d) {
                    let e = &mut g.sidecar[d];
                    let mine = |t: &Option<String>| t.as_ref().is_some_and(|t| t.starts_with(&format!("{key}/")));
                    if mine(&e.old) && !mine(&e.take) {
                        std::mem::swap(&mut e.take, &mut e.old);
                    } else if e.take.is_some() && !mine(&e.take) {
                        e.old = e.take.take();
                    }
                }
            }
            self.save_sidecar(&g)?;
        }
        self.reconcile();
        Ok(())
    }

    /// The timeline put back as it was (undo): the sounds and lanes whole, and each line's entry
    /// where the line is the same as it was.
    pub fn set_timeline(&self, t: sidecar::Timeline) -> Result<()> {
        {
            let mut g = self.inner.lock().unwrap();
            let raws: Vec<String> = g.sidecar.iter().map(|e| e.line.clone()).collect();
            g.sidecar = sidecar::carry(&t.lines, &raws);
            g.sounds = t.sounds;
            g.lanes = t.lanes;
            self.save_sidecar(&g)?;
        }
        // A speed put back asks for other takes.
        self.reconcile();
        Ok(())
    }

    /// The file of a take, `<key>/<seed>`, as a script's file or an address names it.
    pub fn take_path(&self, id: &str) -> Option<PathBuf> {
        let (key, n) = id.split_once('/')?;
        (plain_file(key) && plain_file(n)).then(|| self.takes_dir().join(key).join(format!("{n}.wav")))
    }

    /// A file of a sound, by its path relative to the script's folder, if it is in a `<台本>.media/`
    /// there: this script's, or that of the name it had, or of the one it was copied from.
    pub fn media_path(&self, rel: &str) -> Option<PathBuf> {
        media_in(&self.dir(), rel)
    }

    /// The `<台本>.media/` a sound or a video is put into, made if it is not there.
    pub fn media_dir(&self) -> Result<PathBuf> {
        let d = self.dir().join(format!("{}.media", self.stem()));
        not_a_link(&d)?;
        std::fs::create_dir_all(&d)?;
        Ok(d)
    }

    /// The reference video's file, if one is set and it is there.
    pub fn video_path(&self) -> Option<PathBuf> {
        let v = self.inner.lock().unwrap().video.clone()?;
        self.media_path(&v)
    }

    pub fn script_stem(&self) -> String {
        self.stem()
    }

    pub fn set_gap(&self, dialogue: usize, gap: Option<f64>) -> Result<()> {
        {
            let mut g = self.inner.lock().unwrap();
            let e = g.sidecar.get_mut(dialogue).context("このセリフが見つかりません")?;
            e.gap = gap.map(|x| (x * 100.0).round() / 100.0);
            self.save_sidecar(&g)?;
        }
        self.notify();
        Ok(())
    }

    /// Throw away the takes of one line that are not adopted and make new ones.
    /// Clear takes away like a cache: everything except the takes of the lines
    /// now in the script and the adopted takes. Returns files removed and bytes freed.
    /// Take away the takes no line uses: of lines that are gone or changed, the ones not adopted,
    /// and every one redone away. `dry`: only count them. Returns (takes, files, bytes).
    pub fn cleanup(&self, dry: bool) -> Result<(usize, usize, u64)> {
        let (adopted, wanted, unsure): (HashSet<String>, HashSet<String>, Vec<Vec<String>>) = {
            let mut g = self.inner.lock().unwrap();
            // Which takes belong to the lines now is known only from what would be sent,
            // and that needs the backend. Without it, every take would look unused.
            if !g.health.as_ref().is_some_and(|h| h.ok || h.switchable) {
                anyhow::bail!("音声エンジンが動いていないため、使われていないテイクを判別できません。接続してから、もう一度お試しください");
            }
            // Lines whose takes cannot be told now (the persona's voice is missing, their acting cannot be
            // turned yet): takes that say their words are left.
            let text = g.text.clone();
            let unsure = script::parse(&text)
                .iter()
                .filter(|l| l.kind == Kind::Dialogue && self.request_at(&mut g, l, None).is_err_and(|why| !why.is_empty()))
                .map(|l| script::segments(&l.body).iter().map(|s| s.spoken().trim().to_string()).filter(|s| !s.is_empty()).collect())
                .collect();
            (g.sidecar.iter().flat_map(|e| [e.take.clone(), e.old.clone()]).flatten().collect(), g.wanted.clone(), unsure)
        };
        let says = |key_dir: &Path, words: &Vec<String>| {
            let made = std::fs::read_dir(key_dir).into_iter().flatten().flatten().map(|f| f.path()).find(|f| f.extension().is_some_and(|x| x == "json"));
            let Some(v) = made.and_then(|f| std::fs::read(f).ok()).and_then(|b| serde_json::from_slice::<Value>(&b).ok()) else { return false };
            let mut rest = v["request"]["input"].as_str().unwrap_or_default();
            words.iter().all(|w| rest.find(w.as_str()).map(|i| rest = &rest[i + w.len()..]).is_some())
        };
        let mut takes = 0;
        let mut files = 0;
        let mut bytes = 0;
        let mut gone = |p: &Path| -> Result<()> {
            for f in walk(p) {
                files += 1;
                if f.extension().is_some_and(|x| x == "wav") {
                    takes += 1;
                }
                bytes += std::fs::metadata(&f).map(|m| m.len()).unwrap_or(0);
            }
            if dry {
                return Ok(());
            }
            if p.is_dir() { std::fs::remove_dir_all(p)?; } else { std::fs::remove_file(p)?; }
            Ok(())
        };
        let Ok(rd) = std::fs::read_dir(self.takes_dir()) else { return Ok((0, 0, 0)) };
        // Not a link to a folder, nor a folder of another name (the whole may be a link): takes stand under a key.
        for d in rd.flatten().filter(|d| d.file_type().is_ok_and(|t| t.is_dir())).map(|d| d.path()) {
            let key = d.file_name().unwrap_or_default().to_string_lossy().into_owned();
            if key.len() != 16 || !key.bytes().all(|b| b.is_ascii_hexdigit()) {
                continue;
            }
            let discarded = d.join("discarded");
            if discarded.exists() {
                gone(&discarded)?;
            }
            if wanted.contains(&key) || unsure.iter().any(|w| says(&d, w)) {
                continue;
            }
            let mut kept = 0;
            for f in std::fs::read_dir(&d)?.flatten().map(|f| f.path()) {
                let name = f.file_name().unwrap_or_default().to_string_lossy().into_owned();
                let stem = name.trim_end_matches(".wav").trim_end_matches(".json");
                if adopted.contains(&format!("{key}/{stem}")) {
                    kept += 1;
                } else if name != "round" && name != "slots" {
                    gone(&f)?;
                }
            }
            if kept == 0 && !dry {
                gone(&d)?;
            }
        }
        Ok((takes, files, bytes))
    }

    /// The page tells where the cursor is: takes are made nearest it first.
    pub fn set_focus(&self, line: Option<usize>) {
        self.inner.lock().unwrap().focus = line;
    }

    pub fn auto(&self) -> bool {
        self.cfg.auto.load(Ordering::SeqCst) && !self.cfg.always_manual
    }

    /// Switch between making takes as lines are written and making them only when asked.
    pub fn set_auto(&self, on: bool) {
        self.cfg.auto.store(on, Ordering::SeqCst);
        self.reconcile();
        let _ = self.changed.send(());
    }

    /// Make takes for the dialogue lines written exactly as `raw`, or for every
    /// line when `raw` is None. Used in manual mode.
    pub fn generate(&self, raw: Option<&str>) -> usize {
        let n;
        {
            let mut g = self.inner.lock().unwrap();
            g.failed.clear();
            let text = g.text.clone();
            let mut keys = Vec::new();
            for (d, line) in script::parse(&text).iter().filter(|l| l.kind == Kind::Dialogue).enumerate() {
                if raw.is_some_and(|r| r != line.raw) {
                    continue;
                }
                if let Ok((req, _)) = self.request_for(&mut g, line, d) {
                    keys.push(Self::key_of(&req));
                }
            }
            n = keys.len();
            for k in &keys {
                g.take_failures.remove(k);
            }
            g.asked.extend(keys);
        }
        self.reconcile();
        n
    }

    pub fn redo(&self, key: &str) -> Result<()> {
        if !plain_file(key) {
            anyhow::bail!("テイクが見つかりません");
        }
        let dir = self.takes_dir().join(key);
        if dir.is_symlink() {
            anyhow::bail!("テイクのフォルダが、ほかの場所へのリンクになっています");
        }
        let mut adopted: HashSet<String> = {
            let g = self.inner.lock().unwrap();
            g.sidecar.iter().filter_map(|e| e.take.clone()).collect()
        };
        let slots = self.take_slots(key);
        // Nothing chosen for this line: its first take is what plays, so it is the one kept.
        if !adopted.iter().any(|id| id.starts_with(&format!("{key}/"))) {
            if let Some(n) = slots.iter().flatten().next() {
                adopted.insert(format!("{key}/{n}"));
            }
        }
        std::fs::create_dir_all(&dir)?;
        let kept: Vec<String> = slots
            .iter()
            .map(|s| s.clone().filter(|n| adopted.contains(&format!("{key}/{n}"))).unwrap_or_default())
            .collect();
        write_atomic(&dir.join("slots"), kept.join("\n").as_bytes())?;
        if let Ok(rd) = std::fs::read_dir(&dir) {
            for f in rd.flatten() {
                let name = f.file_name().to_string_lossy().into_owned();
                if let Some(stem) = name.strip_suffix(".wav") {
                    let id = format!("{key}/{stem}");
                    if !adopted.contains(&id) {
                        let old = dir.join("discarded");
                        std::fs::create_dir_all(&old)?;
                        std::fs::rename(f.path(), old.join(&name))?;
                        let _ = std::fs::rename(dir.join(format!("{stem}.json")), old.join(format!("{stem}.json")));
                    }
                }
            }
        }
        // A new round gives new seeds, so the redone takes are not the discarded ones again.
        let round: u32 = std::fs::read_to_string(dir.join("round"))
            .ok()
            .and_then(|s| s.trim().parse().ok())
            .unwrap_or(0);
        write_atomic(&dir.join("round"), (round + 1).to_string().as_bytes())?;
        // Asking to redo a line is asking for it, in manual mode too.
        {
            let mut g = self.inner.lock().unwrap();
            g.take_failures.remove(key);
            g.asked.insert(key.to_string());
        }
        self.reconcile();
        Ok(())
    }

    /// `voice`: another voice than its own, with its model, for a candidate to be heard in the same lines.
    fn persona(&self, g: &mut Inner, name: &str, voice: Option<(PathBuf, Option<String>)>) -> Result<(Option<String>, Option<String>, Option<String>, Value, Option<String>), String> {
        let p = self.personas.file(name);
        let bytes = match std::fs::read(&p) {
            Ok(b) => b,
            // The mock voice needs no persona; trying the editor should not need setup.
            Err(_) if matches!(*self.backend, Backend::Mock { .. }) => b"{}".to_vec(),
            Err(_) => return Err(format!("ペルソナ「{name}」が見つかりません（{}）", p.display())),
        };
        let v: Value = serde_json::from_slice(&bytes).map_err(|e| format!("ペルソナ「{name}」のファイルを読み込めません: {e}"))?;
        let (voice, voice_model) = voice.unzip();
        if voice.is_none() && v["ref_wav"].is_string() && self.personas.voice_of(&v).is_none() {
            return Err(format!("「{name}」の声のファイルは、ペルソナのフォルダに置いてください"));
        }
        let ref_wav = voice.or_else(|| self.personas.voice_of(&v));
        let ref_sha = match &ref_wav {
            None => None,
            Some(path) => {
                let mtime = std::fs::metadata(path)
                    .and_then(|m| m.modified())
                    .map_err(|_| format!("声のファイルが見つかりません: {}", path.display()))?;
                match g.ref_hash_cache.get(path) {
                    Some((t, h)) if *t == mtime => Some(h.clone()),
                    _ => {
                        let b = std::fs::read(path).map_err(|e| e.to_string())?;
                        let h = hex(&Sha256::digest(&b));
                        g.ref_hash_cache.insert(path.clone(), (mtime, h.clone()));
                        Some(h)
                    }
                }
            }
        };
        // Lines are read only in a fixed voice. A description alone gives a different person
        // for every seed, so the four takes of a line would not even be the same character;
        // the description is for making candidates on the persona page.
        let voice_caption = None;
        if ref_wav.is_none() && !matches!(*self.backend, Backend::Mock { .. }) {
            return Err(format!("「{name}」の声が設定されていません。ペルソナのページで設定してください"));
        }
        let params = v.get("params").cloned().unwrap_or(json!({}));
        let model = voice_model.unwrap_or_else(|| v["model"].as_str().filter(|m| !m.is_empty()).map(String::from));
        Ok((ref_wav.map(|p| p.to_string_lossy().into_owned()), ref_sha, voice_caption, params, model))
    }

    /// What a line sends, and why it cannot be sent now, if so. A line that cannot be sent
    /// for its model still has a key, so its takes stay shown.
    fn request_for(&self, g: &mut Inner, line: &script::Line, dialogue: usize) -> Result<(Request, Option<String>), String> {
        let speed = g.sidecar.get(dialogue).and_then(|e| e.speed);
        self.request_at(g, line, speed)
    }

    fn request_at(&self, g: &mut Inner, line: &script::Line, speed: Option<f64>) -> Result<(Request, Option<String>), String> {
        let (mut req, why) = self.request_in(g, line, None)?;
        if let (Some(x), Some(p)) = (speed, req.params.as_object_mut()) {
            let (min, max) = backend::SPEED;
            // 0.1.0 let a persona's go further.
            let usual = p.get("speed").and_then(Value::as_f64).unwrap_or(1.0).clamp(min, max);
            p.insert("speed".into(), json!(((usual * x).clamp(min, max) * 100.0).round() / 100.0));
        }
        Ok((req, why))
    }

    fn request_in(&self, g: &mut Inner, line: &script::Line, voice: Option<(PathBuf, Option<String>)>) -> Result<(Request, Option<String>), String> {
        let name = line.speaker.as_deref().unwrap_or_default();
        if name.is_empty() {
            return Err("話す人がいません".into());
        }
        let input = compose(&self.cfg.acting, line)?;
        let (ref_wav, ref_sha256, voice_caption, params, chosen) = self.persona(g, name, voice)?;
        let (model, blocked) = model_for(g.health.as_ref(), &g.failed, name, chosen.as_deref())?;
        // The style caption is left out: acting goes in tags, and the caption is only for the
        // persona's voice. A caption per line would move the voice itself.
        Ok((Request { input, style_caption: None, voice_caption, ref_wav, ref_sha256, model, params }, blocked))
    }

    /// For another script, not open: how many of its dialogue lines have no take made under
    /// the conditions of now (the same personas, model and acting as the open one).
    pub fn pending_in(&self, script: &Path) -> Option<usize> {
        let text = read_script(script).ok()?;
        let takes = script.with_extension("takes");
        let side = std::fs::read(script.with_extension("json")).ok().and_then(|b| serde_json::from_slice::<Sidecar>(&b).ok()).unwrap_or_default().sane();
        let side = sidecar::carry(&side.lines, &dialogue_raws(&text));
        let mut g = self.inner.lock().unwrap();
        let mut n = 0;
        for (d, line) in script::parse(&text).iter().filter(|l| l.kind == Kind::Dialogue).enumerate() {
            if script::written_words(&line.body).is_empty() {
                continue;
            }
            let Ok((req, _)) = self.request_at(&mut g, line, side.get(d).and_then(|e| e.speed)) else { n += 1; continue };
            let made = std::fs::read_dir(takes.join(Self::key_of(&req)))
                .map(|rd| rd.flatten().any(|f| f.file_name().to_string_lossy().ends_with(".wav")))
                .unwrap_or(false);
            if !made {
                n += 1;
            }
        }
        Some(n)
    }

    /// The request of a trial line, and where what it made is kept and heard. It is kept beside
    /// the persona (`<名前>.trial/<key>.wav`, the key of everything that decides how it sounds), so
    /// what a candidate (`seed`) has read stays read once it is made the voice.
    /// `params`: tried on the page, in place of the persona's own.
    fn trial_file(&self, name: &str, seed: Option<u64>, params: Option<Value>, direction: &str, text: &str) -> Result<(Request, PathBuf, String), String> {
        let text = text.trim();
        if text.is_empty() {
            return Err("読み上げる文がありません".into());
        }
        let direction = direction.trim();
        let raw = if direction.is_empty() { format!("@{name} {text}") } else { format!("@{name}({direction}) {text}") };
        let line = script::parse(&raw).into_iter().find(|l| l.speaker.is_some()).ok_or("サンプルセリフを読み取れません")?;
        let voice = match seed {
            Some(s) => Some(self.personas.candidate_voice(name, s).ok_or("候補が見つかりません")?),
            None => None,
        };
        let (mut req, blocked) = {
            let mut g = self.inner.lock().unwrap();
            self.request_in(&mut g, &line, voice)?
        };
        if let Some(p) = params.filter(Value::is_object) {
            req.params = p;
        }
        if let Some(why) = blocked {
            return Err(why);
        }
        let file = format!("{}.wav", Self::key_of(&req));
        let path = self.personas.dir.join(format!("{name}.trial")).join(&file);
        Ok((req, path, format!("/personas/{}.trial/{file}", crate::persona::in_url(name))))
    }

    /// The address of a trial line already made, if it is.
    pub fn trial_made(&self, name: &str, seed: Option<u64>, params: Option<Value>, direction: &str, text: &str) -> Option<String> {
        let (_, path, url) = self.trial_file(name, seed, params, direction, text).ok()?;
        path.is_file().then_some(url)
    }

    /// A trial line, made the first time it is asked for. Returns its address.
    pub async fn trial(&self, name: &str, seed: Option<u64>, params: Option<Value>, direction: &str, text: &str) -> Result<String, String> {
        self.try_again();
        let (req, path, url) = self.trial_file(name, seed, params, direction, text)?;
        if path.is_file() {
            return Ok(url);
        }
        let backend = self.backend.clone();
        let model = req.model.clone();
        let made = self
            .with_model(&model, move || tokio::spawn(async move { backend.generate(&req, 1).await }))
            .await?
            .await
            .map_err(|e| e.to_string())?
            .map_err(|e| format!("{e:#}"))?;
        std::fs::create_dir_all(path.parent().unwrap()).map_err(|e| e.to_string())?;
        write_atomic(&path, &made).map_err(|e| e.to_string())?;
        Ok(url)
    }

    /// Something is asked for by hand: a model that could not be fetched or loaded is tried again.
    fn try_again(&self) {
        let failed = std::mem::take(&mut self.inner.lock().unwrap().failed);
        if !failed.is_empty() {
            self.reconcile();
        }
    }

    /// The model a persona's next candidates are made with, or why they cannot be.
    pub fn persona_model(&self, name: &str) -> Result<String, String> {
        let chosen = self.personas.view(name).cast_model;
        self.try_again();
        let g = self.inner.lock().unwrap();
        match model_for(g.health.as_ref(), &g.failed, name, chosen.as_deref())? {
            (m, None) => Ok(m),
            (_, Some(why)) => Err(why),
        }
    }

    pub fn key_of(req: &Request) -> String {
        // ref_wav (the path) is left out: the content hash decides.
        let mut v = serde_json::to_value(req).unwrap();
        v.as_object_mut().unwrap().remove("ref_wav");
        hex(&Sha256::digest(v.to_string().as_bytes()))[..16].to_string()
    }

    fn existing_takes(&self, key: &str) -> Vec<String> {
        let mut v: Vec<String> = std::fs::read_dir(self.takes_dir().join(key))
            .map(|rd| {
                rd.flatten()
                    .filter_map(|f| f.file_name().to_str()?.strip_suffix(".wav").map(String::from))
                    .collect()
            })
            .unwrap_or_default();
        v.sort_by_key(|s| {
            std::fs::metadata(self.takes_dir().join(key).join(format!("{s}.wav")))
                .and_then(|m| m.modified())
                .ok()
        });
        v
    }

    /// The takes in the places they are shown. A redo leaves the kept take where it stood and the
    /// new ones fill the empty places, so the row of takes does not reshuffle (file `slots`).
    fn take_slots(&self, key: &str) -> Vec<Option<String>> {
        let names = self.existing_takes(key);
        let mut slots: Vec<Option<String>> = std::fs::read_to_string(self.takes_dir().join(key).join("slots"))
            .unwrap_or_default()
            .lines()
            .map(|l| Some(l.to_string()).filter(|n| names.contains(n)))
            .collect();
        for n in names {
            if slots.contains(&Some(n.clone())) {
                continue;
            }
            match slots.iter_mut().find(|s| s.is_none()) {
                Some(hole) => *hole = Some(n),
                None => slots.push(Some(n)),
            }
        }
        slots
    }

    /// Work out what every dialogue line needs and queue the missing takes.
    /// Lines new to the queue go to the front, so the line just written is heard first.
    pub fn reconcile(&self) {
        {
            let auto = self.auto();
            let mut g = self.inner.lock().unwrap();
            let text = g.text.clone();
            let lines = script::parse(&text);
            let mut wanted = HashSet::new();
            let mut blocked = HashSet::new();
            let mut fresh: Vec<Job> = Vec::new();
            g.errors.clear();
            for (d, (pos, line)) in lines.iter().enumerate().filter(|(_, l)| l.kind == Kind::Dialogue).enumerate() {
                let (req, why) = match self.request_for(&mut g, line, d) {
                    Ok(r) => r,
                    Err(msg) => {
                        if !msg.is_empty() {
                            g.errors.insert(line.raw.clone(), msg);
                        }
                        continue;
                    }
                };
                let key = Self::key_of(&req);
                if let Some(why) = why {
                    // Kept as wanted, so its takes are not cleaned away, but nothing is queued.
                    g.errors.insert(line.raw.clone(), why);
                    wanted.insert(key.clone());
                    blocked.insert(key);
                    continue;
                }
                if !wanted.insert(key.clone()) {
                    continue;
                }
                for j in g.queue.iter_mut().filter(|j| j.key == key) {
                    j.pos = pos;
                }
                if !auto && !g.asked.contains(&key) {
                    continue;
                }
                let have: HashSet<String> = self.existing_takes(&key).into_iter().collect();
                let round = std::fs::read_to_string(self.takes_dir().join(&key).join("round"))
                    .ok()
                    .and_then(|s| s.trim().parse::<u32>().ok())
                    .unwrap_or(0);
                // The seeds of this round in order, past the ones already made, until the line
                // has its takes; a seed that failed keeps its place and is not sent again.
                let failed = g.take_failures.get(&key).map(|(s, _)| s.clone()).unwrap_or_default();
                let mut need = (self.cfg.takes_per_line as usize).saturating_sub(have.len());
                let mut k = 0;
                while need > 0 && k < self.cfg.takes_per_line * 4 {
                    let seed = seed_for(&key, round * 1000 + k);
                    k += 1;
                    if have.contains(&seed.to_string()) {
                        continue;
                    }
                    need -= 1;
                    let busy = g.running.contains(&(key.clone(), seed))
                        || g.queue.iter().any(|j| j.key == key && j.seed == seed);
                    if !busy && !failed.contains(&seed) {
                        let first = have.is_empty() && !g.running.iter().any(|(k, _)| *k == key);
                        fresh.push(Job { key: key.clone(), seed, req: req.clone(), speaker: line.speaker.clone(), pos, first });
                    }
                }
            }
            let asked = std::mem::take(&mut g.asked);
            g.queue.retain(|j| wanted.contains(&j.key) && !blocked.contains(&j.key) && (auto || asked.contains(&j.key)));
            g.asked = asked;
            // First take of every fresh line before the rest, newest edit first.
            let (firsts, rest): (Vec<_>, Vec<_>) = {
                let mut seen = HashSet::new();
                fresh.into_iter().partition(|j| seen.insert(j.key.clone()))
            };
            for mut j in rest.into_iter().rev() {
                j.first = false;
                g.queue.push_front(j);
            }
            for mut j in firsts.into_iter().rev() {
                j.first = j.first && !g.queue.iter().any(|q| q.key == j.key);
                g.queue.push_front(j);
            }
            // A take being made for a line that changed meanwhile is given up: its words are old.
            for ((key, _), stop) in &g.cancel {
                if !wanted.contains(key) {
                    stop.notify_one();
                }
            }
            g.wanted = wanted;
        }
        self.work.notify_waiters();
        self.notify();
    }

    /// True while the voice software is being made ready.
    pub async fn refresh_health(&self) -> bool {
        let h = self.backend.health().await;
        let preparing = h.preparing;
        let changed = {
            let mut g = self.inner.lock().unwrap();
            let acting = Some(self.cfg.acting.status());
            let changed = g.health.as_ref().map(|o| (o.ok, o.preparing, &o.model, &o.detail, &o.groups)) != Some((h.ok, h.preparing, &h.model, &h.detail, &h.groups))
                || acting != g.acting;
            // A software that answers again: what failed while it did not is tried again.
            for (name, models, up) in &h.groups {
                let was_down = g.health.as_ref().is_some_and(|o| o.groups.iter().any(|(n, _, ok)| n == name && !ok));
                if *up && was_down {
                    g.failed.retain(|m, _| !models.contains(m));
                }
            }
            g.health = Some(h);
            g.acting = acting;
            changed
        };
        if changed {
            // A model that came up after all, by hand or by retry, is no longer failed.
            let mut g = self.inner.lock().unwrap();
            if let Some(l) = g.health.as_ref().filter(|h| h.ok).and_then(|h| h.loaded.clone()) {
                g.failed.remove(&l);
            }
            drop(g);
            self.fill_models();
            self.reconcile();
        }
        preparing
    }

    /// What a script keeps beside it, named after it: the takes, the adoptions, the export.
    const SIDE: [&'static str; 4] = ["txt", "takes", "json", "wav"];

    /// Rename a script and everything kept beside it. Nothing moves if the new
    /// name is taken. Returns the new script path.
    pub fn rename_files(script: &Path, stem: &str) -> Result<PathBuf> {
        let dir = script.parent().map(Path::to_path_buf).unwrap_or_else(|| ".".into());
        let old = script.file_stem().context("台本の名前がありません")?.to_string_lossy().into_owned();
        let pairs: Vec<(PathBuf, PathBuf)> = Self::SIDE
            .iter()
            .map(|ext| (dir.join(format!("{old}.{ext}")), dir.join(format!("{stem}.{ext}"))))
            .filter(|(from, _)| from.exists())
            .collect();
        if pairs.iter().any(|(_, to)| to.exists()) {
            anyhow::bail!("「{stem}」という台本はすでにあります");
        }
        for (k, (from, to)) in pairs.iter().enumerate() {
            if let Err(e) = std::fs::rename(from, to) {
                // Put back what already moved, so the script is never split across two names.
                for (f, t) in pairs[..k].iter().rev() {
                    let _ = std::fs::rename(t, f);
                }
                return Err(e).with_context(|| format!("{} を移動できません", from.display()));
            }
        }
        Ok(dir.join(format!("{stem}.txt")))
    }

    /// A copy of a script beside it, under a free name (`名前2`, `名前3`, …), with its takes, the
    /// ones adopted and its timeline, so it sounds the same at once. Its video and sounds are the
    /// same files (`<元の名前>.media/`), not copied. Returns the copy's path.
    pub fn copy_files(script: &Path) -> Result<PathBuf> {
        fn copy_dir(from: &Path, to: &Path) -> std::io::Result<()> {
            std::fs::create_dir_all(to)?;
            for f in std::fs::read_dir(from)? {
                let f = f?;
                let name = f.file_name();
                if f.file_type()?.is_dir() {
                    // Takes thrown away in a redo are not brought along.
                    if name != "discarded" {
                        copy_dir(&f.path(), &to.join(&name))?;
                    }
                } else if f.file_type()?.is_file() && !name.to_string_lossy().ends_with(".tmp") {
                    std::fs::copy(f.path(), to.join(&name))?;
                    // Takes stand in the order of their times, and the first is the one that sounds.
                    std::fs::File::options().write(true).open(to.join(&name))?.set_modified(f.metadata()?.modified()?)?;
                }
            }
            Ok(())
        }
        let stem = script.file_stem().context("台本の名前がありません")?.to_string_lossy().into_owned();
        let at = |stem: &str, ext: &str| script.with_file_name(format!("{stem}.{ext}"));
        let new = (2..).map(|k| format!("{stem}{k}")).find(|n| Self::SIDE.iter().all(|x| !at(n, x).exists())).expect("some name is free");
        let copy = || -> std::io::Result<()> {
            if at(&stem, "takes").is_dir() && !at(&stem, "takes").is_symlink() {
                copy_dir(&at(&stem, "takes"), &at(&new, "takes"))?;
            }
            if at(&stem, "json").is_file() {
                std::fs::copy(at(&stem, "json"), at(&new, "json"))?;
            }
            // Last: a copy that did not come through is never shown as a script.
            std::fs::copy(script, at(&new, "txt")).map(|_| ())
        };
        if let Err(e) = copy() {
            let _ = std::fs::remove_dir_all(at(&new, "takes"));
            let _ = std::fs::remove_file(at(&new, "json"));
            let _ = std::fs::remove_file(at(&new, "txt"));
            return Err(e).context("台本を複製できません");
        }
        Ok(at(&new, "txt"))
    }

    /// Move a script and everything kept beside it into another folder, keeping its name.
    /// Nothing moves if the name is taken there. Returns the new script path.
    pub fn move_files(script: &Path, to_dir: &Path) -> Result<PathBuf> {
        let dir = script.parent().map(Path::to_path_buf).unwrap_or_else(|| ".".into());
        let stem = script.file_stem().context("台本の名前がありません")?.to_string_lossy().into_owned();
        if dir == to_dir {
            return Ok(script.to_path_buf());
        }
        let pairs: Vec<(PathBuf, PathBuf)> = Self::SIDE
            .iter()
            .map(|ext| (dir.join(format!("{stem}.{ext}")), to_dir.join(format!("{stem}.{ext}"))))
            .filter(|(from, _)| from.exists())
            .collect();
        if pairs.iter().any(|(_, to)| to.exists()) {
            anyhow::bail!("移動先に「{stem}」という台本がすでにあります");
        }
        // Its sounds and video come along: put there first, and taken from here last, unless another
        // script here uses them too (a copy does).
        let media: Vec<String> = media_of(&dir.join(format!("{stem}.json"))).into_iter().filter(|f| media_in(&dir, f).is_some()).collect();
        let len = |p: &Path| std::fs::metadata(p).map(|m| m.len()).ok();
        for f in &media {
            let (from, to) = (dir.join(f), to_dir.join(f));
            // shortcut: told apart by their lengths alone (a video is long to read); by their bytes if two ever meet.
            if to.exists() && len(&to) != len(&from) {
                anyhow::bail!("移動先に「{f}」という別のファイルがすでにあります");
            }
            if !to.exists() {
                not_a_link(to.parent().unwrap())?;
                std::fs::create_dir_all(to.parent().unwrap())
                    .and_then(|_| std::fs::hard_link(&from, &to).or_else(|_| std::fs::copy(&from, &to).map(drop)))
                    .with_context(|| format!("{} を移動できません", from.display()))?;
            }
        }
        for (k, (from, to)) in pairs.iter().enumerate() {
            if let Err(e) = std::fs::rename(from, to) {
                for (f, t) in pairs[..k].iter().rev() {
                    let _ = std::fs::rename(t, f);
                }
                return Err(e).with_context(|| format!("{} を移動できません", from.display()));
            }
        }
        let others: HashSet<String> = std::fs::read_dir(&dir).into_iter().flatten().flatten().map(|f| f.path()).filter(|f| f.extension().is_some_and(|x| x == "json")).flat_map(|f| media_of(&f)).collect();
        for f in media.iter().filter(|f| !others.contains(*f)) {
            let _ = std::fs::remove_file(dir.join(f));
            // Only when nothing is left in it.
            let _ = std::fs::remove_dir(dir.join(f).parent().unwrap());
        }
        Ok(to_dir.join(format!("{stem}.txt")))
    }

    pub fn close(&self) {
        self.closed.store(true, Ordering::SeqCst);
        self.work.notify_waiters();
        // What is being made now would be thrown away, and the next script's takes wait for it.
        self.inner.lock().unwrap().cancel.values().for_each(|stop| stop.notify_one());
        // A take being written is let finish: the folder may be moved next.
        drop(self.writing.lock().unwrap());
    }

    fn holding(&self) -> bool {
        self.holds.load(Ordering::SeqCst) > 0 || self.personas.generating()
    }

    /// Change the server's model; `switching` is set by the caller. A failure is kept, so the
    /// lines of that model say why and wait.
    async fn switch(&self, model: &str) -> Result<(), String> {
        self.notify();
        let r = self.backend.switch(model).await.map_err(|e| format!("{e:#}"));
        {
            let mut g = self.inner.lock().unwrap();
            g.switching = false;
            match &r {
                Ok(()) => {
                    g.failed.remove(model);
                }
                Err(e) => {
                    g.failed.insert(model.to_string(), e.clone());
                }
            }
        }
        self.refresh_health().await;
        self.reconcile();
        r
    }

    /// Run `then` with the server holding `model`, started with it if need be. The queue waits
    /// for the takes being made now, and does not change the model until `then` has begun what
    /// keeps it (persona candidates).
    pub async fn with_model<T>(&self, model: &str, then: impl FnOnce() -> T) -> Result<T, String> {
        self.holds.fetch_add(1, Ordering::SeqCst);
        let r = async {
            loop {
                {
                    let mut g = self.inner.lock().unwrap();
                    let loaded = g.health.as_ref().filter(|h| h.ok).and_then(|h| h.loaded.clone());
                    if !g.switching && loaded.as_deref() == Some(model) {
                        return Ok(());
                    }
                    if !g.switching && g.running.is_empty() {
                        if !g.health.as_ref().is_some_and(|h| h.switchable) {
                            return Err(DOWN.to_string());
                        }
                        g.switching = true;
                        break;
                    }
                }
                tokio::time::sleep(std::time::Duration::from_millis(200)).await;
            }
            self.switch(model).await
        }
        .await;
        let out = r.map(|()| then());
        self.holds.fetch_sub(1, Ordering::SeqCst);
        out
    }

    pub fn is_closed(&self) -> bool {
        self.closed.load(Ordering::SeqCst)
    }

    pub fn script_path(&self) -> &Path {
        &self.cfg.script
    }

    pub async fn worker(self: Arc<Self>) {
        loop {
            if self.is_closed() {
                return;
            }
            let (job, switch) = {
                let mut g = self.inner.lock().unwrap();
                let g = &mut *g;
                let wanted = &g.wanted;
                g.queue.retain(|j| wanted.contains(&j.key));
                let loaded = g.health.as_ref().filter(|h| h.ok).and_then(|h| h.loaded.clone());
                let switchable = g.health.as_ref().is_some_and(|h| h.switchable);
                // The queue is taken by model: every take of the model the server holds goes
                // first, so the model changes once for each run of lines, not for each line.
                let mut picked = None;
                let mut switch = None;
                if !g.switching {
                    // Of the model held: first takes before the rest, then the line nearest the
                    // cursor; with no cursor, in the order queued.
                    let focus = g.focus;
                    let best = g
                        .queue
                        .iter()
                        .enumerate()
                        .filter(|(_, j)| loaded.as_deref() == Some(j.req.model.as_str()))
                        .min_by_key(|(i, j)| (!j.first, focus.map_or(*i, |f| j.pos.abs_diff(f)), *i))
                        .map(|(i, _)| i);
                    if let Some(i) = best {
                        picked = g.queue.remove(i);
                    } else if switchable && g.running.is_empty() && !self.holding() {
                        if let Some(j) = g.queue.front() {
                            switch = Some(j.req.model.clone());
                            g.switching = true;
                        }
                    }
                }
                let mut stop = None;
                if let Some(j) = &picked {
                    g.running.insert((j.key.clone(), j.seed));
                    let n = Arc::new(Notify::new());
                    g.cancel.insert((j.key.clone(), j.seed), n.clone());
                    stop = Some(n);
                }
                (picked.map(|j| (j, stop.unwrap())), switch)
            };
            if let Some(model) = switch {
                let _ = self.switch(&model).await;
                continue;
            }
            let Some((job, stop)) = job else {
                // The timeout covers a wake-up sent between taking the lock and waiting.
                tokio::select! {
                    _ = self.work.notified() => {}
                    _ = tokio::time::sleep(std::time::Duration::from_secs(1)) => {}
                }
                continue;
            };
            self.notify();
            let t0 = std::time::Instant::now();
            let result = tokio::select! {
                r = self.backend.generate(&job.req, job.seed) => Some(r),
                _ = stop.notified() => None,
            };
            self.inner.lock().unwrap().cancel.remove(&(job.key.clone(), job.seed));
            let Some(result) = result else {
                self.inner.lock().unwrap().running.remove(&(job.key.clone(), job.seed));
                self.notify();
                continue;
            };
            let elapsed = t0.elapsed().as_secs_f64();
            // The script was closed (another opened, or this one renamed and its folder moved)
            // while the voice was being made: nothing is written, so no folder of the old name comes
            // back. The engine opened in its place makes the take again if it is still wanted.
            if self.is_closed() {
                self.inner.lock().unwrap().running.remove(&(job.key.clone(), job.seed));
                return;
            }
            // The server went away: the take waits in the queue and the server is asked again.
            if let Err(GenError::BackendDown(_)) = &result {
                {
                    let mut g = self.inner.lock().unwrap();
                    let id = (job.key.clone(), job.seed);
                    g.running.remove(&id);
                    let downs = g.downs.entry(id).or_default();
                    *downs += 1;
                    // The built-in engine starts again each time: a take it goes down over twice is given up, and said.
                    if *downs > 1 && self.backend.kind_of(&job.req.model) == "speech" {
                        g.downs.remove(&(job.key.clone(), job.seed));
                        let why = GenError::GenerationFailed("音声エンジンが、このセリフの生成中に2回止まりました".into());
                        g.take_failures.entry(job.key.clone()).or_insert_with(|| (HashSet::new(), why)).0.insert(job.seed);
                    } else if g.wanted.contains(&job.key) {
                        g.queue.push_front(job);
                    }
                }
                self.refresh_health().await;
                tokio::time::sleep(std::time::Duration::from_secs(2)).await;
                continue;
            }
            let dir = self.takes_dir().join(&job.key);
            let outcome: Result<(), GenError> = (|| {
                let wav = result?;
                let io = |e: std::io::Error| GenError::GenerationFailed(format!("書き込めません: {e}"));
                let _writing = self.writing.lock().unwrap();
                if self.is_closed() {
                    return Ok(());
                }
                std::fs::create_dir_all(&dir).map_err(io)?;
                // What made it, so a take can be told apart when the software or model changes.
                let made_by = {
                    let g = self.inner.lock().unwrap();
                    let h = g.health.as_ref();
                    json!({
                        "kind": self.backend.kind_of(&job.req.model),
                        "model": h.and_then(|h| h.loaded.clone()),
                        "checkpoint": h.and_then(|h| h.model.clone()),
                        "adapter": format!("321cue {}", env!("CARGO_PKG_VERSION")),
                    })
                };
                let meta = json!({
                    "request": job.req,
                    "seed": job.seed,
                    "backend": made_by,
                    "seconds": backend::wav_seconds(&wav),
                    "generation_seconds": elapsed,
                    "made": chrono_now(),
                });
                write_atomic(&dir.join(format!("{}.json", job.seed)), &serde_json::to_vec_pretty(&meta).unwrap_or_default()).map_err(|e| GenError::GenerationFailed(format!("{e:#}")))?;
                write_atomic(&dir.join(format!("{}.wav", job.seed)), &wav).map_err(|e| GenError::GenerationFailed(format!("{e:#}")))?;
                Ok(())
            })();
            {
                let mut g = self.inner.lock().unwrap();
                g.running.remove(&(job.key.clone(), job.seed));
                g.downs.remove(&(job.key.clone(), job.seed));
                match outcome {
                    Err(e) => {
                        if let (GenError::UnsupportedInput(d), Some(who)) = (&e, &job.speaker) {
                            g.refused.insert(who.clone(), d.clone());
                        }
                        let f = g.take_failures.entry(job.key.clone()).or_insert_with(|| (HashSet::new(), e.clone()));
                        f.0.insert(job.seed);
                        f.1 = e;
                    }
                    Ok(()) => {
                        if let Some(who) = &job.speaker {
                            g.refused.remove(who);
                        }
                    }
                }
            }
            self.notify();
        }
    }

    pub fn state(&self) -> StateView {
        let mut g = self.inner.lock().unwrap();
        let text = g.text.clone();
        remember(&mut g.known, &version_of(&text), &text);
        let parsed = script::parse(&text);
        let mut lines = Vec::new();
        // Lines waiting for a model the server has not loaded: not counted as about to be made.
        let mut held = HashSet::new();
        let mut d = 0usize;
        for line in parsed {
            let mut view = LineView {
                dialogue: None,
                key: None,
                takes: Vec::new(),
                generating: 0,
                adopted: None,
                stale: false,
                old_takes: Vec::new(),
                error: g.errors.get(&line.raw).cloned(),
                failed: 0,
                failure: None,
                again: false,
                sent: None,
                base: None,
                gap: None,
                at: None,
                line: line.clone(),
            };
            if line.kind == Kind::Dialogue {
                if let Some(w) = &line.acting {
                    match self.cfg.acting.convert(w, Want::Acting) {
                        Ok(c) => view.base = Some(c),
                        Err(e) => view.error = Some(e),
                    }
                }
            }
            if line.kind == Kind::Dialogue {
                view.dialogue = Some(d);
                view.adopted = g.sidecar.get(d).and_then(|e| e.take.clone());
                // Unset: the usual gap (none before the first line), as the timeline lays them out.
                view.gap = g.sidecar.get(d).and_then(|e| e.gap);
                view.at = g.sidecar.get(d).and_then(|e| e.at);
                d += 1;
                view.sent = compose(&self.cfg.acting, &line).ok();
                if let Ok((req, why)) = self.request_for(&mut g, &line, d - 1) {
                    if why.is_some() {
                        held.insert(lines.len());
                        view.again = g.failed.contains_key(&req.model);
                    }
                    let key = Self::key_of(&req);
                    let names = self.take_slots(&key);
                    for i in 0..self.cfg.takes_per_line as usize {
                        view.takes.push(names.get(i).cloned().flatten().map(|n| {
                            let path = self.takes_dir().join(&key).join(format!("{n}.wav"));
                            let seconds = backend::wav_file_seconds(&path);
                            TakeView {
                                id: format!("{key}/{n}"),
                                url: format!("/takes/{key}/{n}.wav"),
                                seconds,
                            }
                        }));
                    }
                    view.generating = g.running.iter().filter(|(k, _)| *k == key).count();
                    if let Some((seeds, e)) = g.take_failures.get(&key) {
                        view.failed = seeds.len().min(view.takes.iter().filter(|t| t.is_none()).count());
                        if view.failed > 0 {
                            view.error = Some(e.to_string());
                            view.failure = Some(e.clone());
                        }
                    }
                    if let Some(a) = &view.adopted {
                        view.stale = !a.starts_with(&format!("{key}/"));
                    }
                    let kept = [view.adopted.clone(), view.dialogue.and_then(|i| g.sidecar.get(i)).and_then(|e| e.old.clone())];
                    for id in kept.into_iter().flatten() {
                        if id.starts_with(&format!("{key}/")) || view.old_takes.iter().any(|t| t.id == id) {
                            continue;
                        }
                        if let Some(path) = self.take_path(&id).filter(|p| p.is_file()) {
                            view.old_takes.push(TakeView { url: format!("/takes/{id}.wav"), seconds: backend::wav_file_seconds(&path), id });
                        }
                    }
                    view.key = Some(key);
                }
            }
            lines.push(view);
        }
        let personas = self
            .personas
            .names()
            .into_iter()
            .map(|name| {
                let v = self.personas.view(&name);
                PersonaItem { refused: g.refused.get(&name).cloned(), speed: v.params["speed"].as_f64(), name, has_voice: v.voice_url.is_some(), voice_url: v.voice_url, image_url: v.image_url, color: v.color, voice_caption: v.voice_caption, changed: v.changed }
            })
            .collect();
        let lines_waiting = lines
            .iter()
            .enumerate()
            .filter(|(i, _)| !held.contains(i))
            .map(|(_, l)| l)
            .filter(|l| l.key.is_some() && l.takes.iter().filter(|t| t.is_none()).count() > l.failed && l.generating == 0)
            .count();
        let lines_generating = lines.iter().filter(|l| l.generating > 0).count();
        let mut acting = json!({ "acting": {}, "sound": {} });
        for l in lines.iter().filter(|l| l.line.kind == Kind::Dialogue) {
            // The line's own acting is acting too: what it turns into is told with the ranges'.
            let own = l.line.acting.clone().map(|a| script::Seg::Range { acting: a, words: Vec::new() });
            for seg in own.into_iter().chain(script::segments(&l.line.body)) {
                let (want, key, w) = match seg {
                    script::Seg::Range { acting: a, .. } => (Want::Acting, "acting", a),
                    script::Seg::Point(p) => (Want::Sound, "sound", p),
                    script::Seg::Text(_) | script::Seg::Reading { .. } => continue,
                };
                // Actings put together are told one by one as well, for the page to show each.
                let mut ws = vec![w.clone()];
                if want == Want::Acting {
                    ws.extend(self.cfg.acting.parts(&w).into_iter().filter(|p| *p != w));
                }
                for w in ws {
                    if w.is_empty() || !acting[key][&w].is_null() {
                        continue;
                    }
                    if let Ok(c) = self.cfg.acting.convert(&w, want) {
                        acting[key][&w] = json!(c);
                    }
                }
            }
        }
        StateView {
            acting,
            acting_status: self.cfg.acting.status(),
            personas,
            lines_waiting,
            lines_generating,
            path: self.cfg.script.display().to_string(),
            version: version_of(&text),
            text,
            lines,
            queued: g.queue.len(),
            running: g.running.len(),
            health: g.health.clone(),
            takes_per_line: self.cfg.takes_per_line,
            auto: self.auto(),
            always_manual: self.cfg.always_manual,
            can_pick: cfg!(any(windows, target_os = "macos")),
            video: g.video.clone().filter(|v| self.media_path(v).is_some()),
            timeline: sidecar::Timeline { lines: g.sidecar.clone(), sounds: g.sounds.clone(), lanes: g.lanes.clone() },
        }
    }

    /// Persona files changed: keys may change, so work out the queue again.
    /// A model whose server could not be started is tried again.
    /// Not with the fake voice: its models would be written into the owner's personas.
    fn fill_models(&self) {
        let model = {
            let g = self.inner.lock().unwrap();
            g.health.as_ref().filter(|h| h.model.as_deref() != Some("mock")).and_then(default_model).map(String::from)
        };
        if let Some(m) = model {
            self.personas.fill_models(&m);
        }
    }

    pub fn personas_changed(&self) {
        self.fill_models();
        {
            let mut g = self.inner.lock().unwrap();
            g.failed.clear();
            // A changed persona may be taken now: its refusal is tried again when asked.
            g.refused.clear();
        }
        self.reconcile();
    }

    pub fn workers(&self) -> usize {
        self.cfg.workers
    }

    /// One wav of the adopted takes (else the first), placed as on the timeline: each line
    /// starts its gap after the end of the line above.
    /// Everything to `<台本>.export/`, or to the folder given, one kind: the mix alone, or with
    /// `true` the files apart (each line's voice and the timeline files that place them and the
    /// sounds) without the mix.
    pub fn export(&self, to: Option<(bool, &Path)>) -> Result<Exported> {
        let (mix, apart) = to.map_or((true, true), |(split, _)| (!split, split));
        let st = self.state();
        let out = to.map_or_else(|| self.export_dir(), |(split, d)| self.export_into(split, d));
        if to.is_none() && out.is_symlink() {
            anyhow::bail!("書き出し先「{}」は、ほかの場所へのリンクです。書き出しの画面で、フォルダを選んでください", out.display());
        }
        std::fs::create_dir_all(&out)?;
        // Line files of an earlier export would be mistaken for this one's: taken away. The folder is
        // this script's own (`export_into`), and one already there was asked about first.
        for f in std::fs::read_dir(&out)?.flatten().filter(|_| apart) {
            let n = f.file_name().to_string_lossy().into_owned();
            if is_line_file(&n) {
                let _ = std::fs::remove_file(f.path());
            }
        }
        let mut parts = Vec::new();
        let mut clips = Vec::new();
        let mut missing = Vec::new();
        let mut lines = 0;
        let mut end: Option<f64> = None;
        let tl = st.timeline.clone();
        // A line with nothing to say makes no voice, so it is not missing either.
        let spoken = |l: &&LineView| l.line.kind == Kind::Dialogue && !script::plain_words(&l.line.body).is_empty();
        // A lane's level as a factor; a muted lane, or one not soloed while another is, is silent.
        // One left soloed on a lane no longer on the timeline does not count.
        let mut here: HashSet<String> = (0..tl.sounds.iter().map(|s| s.lane + 1).max().unwrap_or(0)).map(|k| format!("s{k}")).collect();
        here.extend(st.lines.iter().filter(spoken).filter_map(|l| l.line.speaker.as_ref().map(|s| format!("@{s}"))));
        let solo = tl.lanes.iter().any(|(k, l)| l.solo && here.contains(k));
        let level = |key: &str| {
            let l = tl.lanes.get(key).cloned().unwrap_or_default();
            if l.mute || (solo && !l.solo) { 0.0 } else { db(l.gain) }
        };
        for l in st.lines.iter().filter(spoken) {
            lines += 1;
            let start = match l.at {
                Some(at) => at,
                // The first line's gap is its distance from the start.
                None => end.map_or(l.gap.unwrap_or(0.0).max(0.0), |e| (e + l.gap.unwrap_or(sidecar::DEFAULT_GAP)).max(0.0)),
            };
            let id = l.adopted.clone().or_else(|| l.takes.iter().flatten().next().map(|t| t.id.clone()));
            match id.and_then(|id| std::fs::read(self.take_path(&id)?).ok()) {
                Some(b) => {
                    let seconds = backend::wav_seconds(&b).unwrap_or(0.0);
                    end = Some(start + seconds);
                    let speaker = l.line.speaker.clone().unwrap_or_default();
                    let file = out.join(format!("{lines:04}_{}.wav", safe_file_name(&speaker)));
                    if apart {
                        write_atomic(&file, &b)?;
                    }
                    let (rate, channels) = crate::export::read_wav(&b).map(|(f, _)| (f.rate, f.channels)).unwrap_or((24_000, 1));
                    clips.push(crate::export::Clip { speaker: speaker.clone(), text: script::written_words(&l.line.body), file, start, seconds, rate, from: 0.0, total: seconds, channels });
                    let own = l.dialogue.and_then(|d| tl.lines.get(d)).and_then(|e| e.gain).unwrap_or(0.0);
                    parts.push(crate::export::Part { wav: b, start, from: 0.0, len: None, gain: db(own) * level(&format!("@{speaker}")), fade_in: 0.0, fade_out: 0.0 });
                }
                None => {
                    // Left out, but the lines after it stand where the timeline shows them: after
                    // its length as the page guesses it.
                    end = Some(start + 0.4 + script::plain_words(&l.line.body).chars().count() as f64 * 0.11);
                    missing.push(l.line.raw.clone());
                }
            }
        }
        // The sounds that are not in the script, on lanes of their own.
        let mut extra = Vec::new();
        let mut missing_sounds = Vec::new();
        for snd in &tl.sounds {
            let Some((file, b)) = self.media_path(&snd.file).and_then(|f| std::fs::read(&f).ok().map(|b| (f, b))) else {
                missing_sounds.push(snd.name.clone());
                continue;
            };
            let (rate, channels) = crate::export::read_wav(&b).map(|(f, _)| (f.rate, f.channels)).unwrap_or((48_000, 2));
            extra.push(crate::export::Clip { speaker: format!("音{}", snd.lane + 1), text: snd.name.clone(), file, start: snd.start, seconds: snd.len, rate, from: snd.from, total: snd.seconds, channels });
            parts.push(crate::export::Part { wav: b, start: snd.start, from: snd.from, len: Some(snd.len), gain: db(snd.gain) * level(&format!("s{}", snd.lane)), fade_in: snd.fade_in, fade_out: snd.fade_out });
            end = Some(end.unwrap_or(0.0).max(snd.start + snd.len));
        }
        if parts.is_empty() {
            anyhow::bail!("書き出せるテイクがありません");
        }
        let (wav, turned_down) = crate::export::mix(&parts)?;
        let stem = self.stem();
        let path = out.join(format!("{stem}.wav"));
        if mix {
            write_atomic(&path, &wav)?;
        }
        let video = self.video_path().map(|file| crate::export::Video {
            seconds: self.inner.lock().unwrap().video_seconds.unwrap_or_else(|| end.unwrap_or(0.0)),
            file,
        });
        let all: Vec<crate::export::Clip> = clips.iter().cloned().chain(extra).collect();
        if apart {
            write_atomic(&out.join(format!("{stem}.srt")), crate::export::srt(&clips).as_bytes())?;
            write_atomic(&out.join(format!("{stem}.fcpxml")), crate::export::fcpxml(&stem, &all, video.as_ref()).as_bytes())?;
            write_atomic(&out.join(format!("{stem}.otio")), crate::export::otio(&stem, &all, video.as_ref()).as_bytes())?;
        }
        Ok(Exported {
            path: path.display().to_string(),
            dir: out.display().to_string(),
            seconds: backend::wav_seconds(&wav).unwrap_or(0.0),
            lines,
            missing,
            missing_sounds,
            turned_down: (turned_down < 1.0).then(|| (20.0 * (turned_down as f64).log10() * 10.0).round() / 10.0),
        })
    }

    /// `<台本>.export/` beside the script.
    pub fn export_dir(&self) -> PathBuf {
        self.dir().join(format!("{}.export", self.stem()))
    }

    /// Where the files go when `dir` is chosen: files apart get a folder of the script's name in it,
    /// so they do not lie scattered among others. `<台本>.export/` is one already.
    pub fn export_into(&self, split: bool, dir: &Path) -> PathBuf {
        if split && dir != self.export_dir() { dir.join(self.stem()) } else { dir.to_path_buf() }
    }

    /// The mix's name in whatever folder it goes to.
    pub fn export_name(&self) -> String {
        format!("{}.wav", self.stem())
    }

    /// Rename a speaker in this script. Adoptions follow the renamed lines, and
    /// the takes stay, because the name is not part of what is generated.
    pub fn rename_speaker(&self, old: &str, new: &str) -> Result<usize> {
        let n;
        {
            let mut g = self.inner.lock().unwrap();
            let (text, map, count) = rename_lines(&g.text, old, new);
            n = count;
            if n == 0 {
                return Ok(0);
            }
            for e in g.sidecar.iter_mut() {
                if let Some(r) = map.get(&e.line) {
                    e.line = r.clone();
                }
            }
            rename_lane(&mut g.lanes, old, new);
            write_atomic(&self.cfg.script, text.as_bytes())?;
            self.apply_text(&mut g, text);
        }
        self.reconcile();
        Ok(n)
    }
}

/// A speaker's lane goes on under the new name, with its level.
fn rename_lane(lanes: &mut std::collections::BTreeMap<String, sidecar::Lane>, old: &str, new: &str) {
    if let Some(l) = lanes.remove(&format!("@{old}")) {
        lanes.insert(format!("@{new}"), l);
    }
}

/// Whether a path of a sidecar's is a file right in a `<台本>.media/` beside the script.
fn is_media(rel: &str) -> bool {
    let plain = |s: &str| !s.starts_with('.') && plain_file(s);
    rel.split_once('/').is_some_and(|(dir, file)| dir.strip_suffix(".media").is_some_and(plain) && plain(file))
}

/// That file in `dir`, if it is there. Neither it nor its folder may be a link: in a folder someone
/// gave it can lead to a person's other files, which would be shown, written over or moved away.
fn media_in(dir: &Path, rel: &str) -> Option<PathBuf> {
    let p = dir.join(rel);
    (is_media(rel) && p.is_file() && !p.is_symlink() && !p.parent()?.is_symlink()).then_some(p)
}

fn not_a_link(d: &Path) -> Result<()> {
    anyhow::ensure!(!d.is_symlink(), "「{}」は、ほかの場所へのリンクなので使えません", d.display());
    Ok(())
}

/// The sounds and the video a sidecar names, relative to its folder.
fn media_of(side: &Path) -> Vec<String> {
    let sc: Sidecar = std::fs::read(side).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    let mut v: Vec<String> = sc.sounds.into_iter().map(|s| s.file).chain(sc.video).filter(|f| is_media(f)).collect();
    v.sort();
    v.dedup();
    v
}

/// A name made safe to be part of a file name on Windows too.
fn safe_file_name(s: &str) -> String {
    s.chars().map(|c| if r#"\/:*?"<>|"#.contains(c) || c.is_control() { '_' } else { c }).collect()
}

fn walk(p: &Path) -> Vec<PathBuf> {
    if p.is_dir() && !p.is_symlink() {
        std::fs::read_dir(p).map(|rd| rd.flatten().flat_map(|e| walk(&e.path())).collect()).unwrap_or_default()
    } else {
        vec![p.to_path_buf()]
    }
}

/// Rename a speaker in every line of a text. Returns the new text, old line → new line, and the count.
fn rename_lines(text: &str, old: &str, new: &str) -> (String, HashMap<String, String>, usize) {
    let mut out = Vec::new();
    let mut map = HashMap::new();
    let mut count = 0;
    for line in text.split('\n') {
        match script::rename_speaker(line, old, new) {
            Some(r) => {
                map.insert(line.to_string(), r.clone());
                out.push(r);
                count += 1;
            }
            None => out.push(line.to_string()),
        }
    }
    (out.join("\n"), map, count)
}

/// Rename a speaker in a script that is not open, and in its adoptions, so a
/// persona keeps one name across all scripts.
pub fn rename_speaker_in_file(script: &Path, old: &str, new: &str) -> Result<usize> {
    let text = read_script(script).with_context(|| format!("{} を読み込めません", script.display()))?;
    let (out, map, count) = rename_lines(&text, old, new);
    if count == 0 {
        return Ok(0);
    }
    let side = script.with_extension("json");
    if let Some(mut sc) = std::fs::read(&side).ok().and_then(|b| serde_json::from_slice::<Sidecar>(&b).ok()) {
        for e in sc.lines.iter_mut() {
            if let Some(r) = map.get(&e.line) {
                e.line = r.clone();
            }
        }
        rename_lane(&mut sc.lanes, old, new);
        let mut s = serde_json::to_string_pretty(&sc)?;
        s.push('\n');
        write_atomic(&side, s.as_bytes())?;
    }
    write_atomic(script, out.as_bytes())?;
    Ok(count)
}

#[derive(Serialize)]
pub struct Exported {
    pub path: String,
    /// The folder everything was written to.
    pub dir: String,
    pub seconds: f64,
    pub lines: usize,
    /// Dialogue lines with no take yet; left out of the file.
    pub missing: Vec<String>,
    /// Sounds whose file is not there; left out too.
    pub missing_sounds: Vec<String>,
    /// How many dB the whole was turned down so as not to go past full scale, if it was.
    pub turned_down: Option<f64>,
}

/// A line's file of an export (0001_あいこ.wav). By bytes: a name may start with letters of
/// more than one byte (台本.wav).
fn is_line_file(n: &str) -> bool {
    let b = n.as_bytes();
    b.len() > 5 && b[..4].iter().all(u8::is_ascii_digit) && b[4] == b'_' && n.ends_with(".wav")
}

/// dB as a factor.
fn db(x: f64) -> f32 {
    10f64.powf(x / 20.0) as f32
}

fn dialogue_raws(text: &str) -> Vec<String> {
    script::parse(text)
        .into_iter()
        .filter(|l| l.kind == Kind::Dialogue)
        .map(|l| l.raw)
        .collect()
}

fn chrono_now() -> String {
    let secs = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    secs.to_string()
}

#[cfg(test)]
mod rename_tests {
    use super::*;

    #[test]
    fn renaming_a_script_moves_what_is_kept_beside_it() {
        let dir = std::env::temp_dir().join(format!("321cue-rename-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("第1話.takes/k")).unwrap();
        std::fs::write(dir.join("第1話.txt"), "@あいこ やあ\n").unwrap();
        std::fs::write(dir.join("第1話.json"), "{}").unwrap();
        std::fs::write(dir.join("第2話.txt"), "").unwrap();

        // The new name is taken: nothing moves.
        assert!(Engine::rename_files(&dir.join("第1話.txt"), "第2話").is_err());
        assert!(dir.join("第1話.txt").exists());

        let to = Engine::rename_files(&dir.join("第1話.txt"), "はじまり").unwrap();
        assert_eq!(to, dir.join("はじまり.txt"));
        assert!(dir.join("はじまり.takes/k").is_dir());
        assert!(dir.join("はじまり.json").exists());
        assert!(!dir.join("第1話.txt").exists() && !dir.join("第1話.takes").exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_copied_script_has_its_own_takes_and_choices() {
        let dir = std::env::temp_dir().join(format!("321cue-copy-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("話.takes/k/discarded")).unwrap();
        for (f, s) in [("話.txt", "@A やあ\n"), ("話.json", "{}"), ("話.wav", "mix"), ("話.takes/k/1.wav", "a"), ("話.takes/k/discarded/9.wav", "z"), ("話2.json", "ほかのもの")] {
            std::fs::write(dir.join(f), s).unwrap();
        }
        let old = std::time::SystemTime::UNIX_EPOCH + std::time::Duration::from_secs(1_000_000);
        std::fs::File::options().write(true).open(dir.join("話.takes/k/1.wav")).unwrap().set_modified(old).unwrap();
        // 話2 has something beside it already: it is left alone.
        assert_eq!(Engine::copy_files(&dir.join("話.txt")).unwrap(), dir.join("話3.txt"));
        assert_eq!(std::fs::read_to_string(dir.join("話3.takes/k/1.wav")).unwrap(), "a");
        assert_eq!(std::fs::metadata(dir.join("話3.takes/k/1.wav")).unwrap().modified().unwrap(), old);
        assert_eq!(std::fs::read_to_string(dir.join("話3.json")).unwrap(), "{}");
        assert!(!dir.join("話3.takes/k/discarded").exists() && !dir.join("話3.wav").exists());
        assert!(dir.join("話.takes/k/1.wav").exists() && dir.join("話.txt").exists());
        assert_eq!(std::fs::read_to_string(dir.join("話2.json")).unwrap(), "ほかのもの");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Sounds are named from the script's folder, by the name the script had when they were put in.
    #[test]
    fn sounds_go_with_a_script_that_is_moved_and_stay_for_its_copy() {
        let dir = std::env::temp_dir().join(format!("321cue-media-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("話.media")).unwrap();
        std::fs::create_dir_all(dir.join("奥")).unwrap();
        let sound = |f: &str| format!(r#"{{"id":"1","file":"{f}","name":"雨","seconds":1,"lane":0,"start":0,"from":0,"len":1}}"#);
        std::fs::write(dir.join("話.txt"), "@A やあ\n").unwrap();
        std::fs::write(dir.join("話.json"), format!(r#"{{"version":1,"lines":[],"sounds":[{}]}}"#, sound("話.media/雨.wav"))).unwrap();
        std::fs::write(dir.join("話.media/雨.wav"), "rain").unwrap();

        let copy = Engine::copy_files(&dir.join("話.txt")).unwrap();
        let moved = Engine::move_files(&dir.join("話.txt"), &dir.join("奥")).unwrap();
        assert_eq!(std::fs::read_to_string(dir.join("奥/話.media/雨.wav")).unwrap(), "rain");
        assert!(dir.join("話.media/雨.wav").exists(), "the copy still uses it");
        Engine::rename_files(&moved, "別").unwrap();
        Engine::move_files(&copy, &dir.join("奥")).unwrap();
        assert!(!dir.join("話.media").exists(), "the last one takes it along");
        assert_eq!(media_of(&dir.join("奥/別.json")), ["話.media/雨.wav"]);
        assert!(is_media("話.media/雨.wav"));
        for f in ["../話.media/雨.wav", "話.media/../話.txt", "話.media/.x", ".media/x", "話.txt", "/etc/passwd", "話.media/a\\b"] {
            assert!(!is_media(f), "{f}");
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn renaming_a_speaker_in_a_closed_script_keeps_its_adoptions() {
        let dir = std::env::temp_dir().join(format!("321cue-speaker-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let txt = dir.join("第2話.txt");
        std::fs::write(&txt, "# 駅\n@あいこ やあ\n@レン おう\n").unwrap();
        std::fs::write(dir.join("第2話.json"), r#"{"version":1,"lines":[{"line":"@あいこ やあ","take":"k/1"},{"line":"@レン おう"}],"lanes":{"@あいこ":{"gain":-3}}}"#).unwrap();

        assert_eq!(rename_speaker_in_file(&txt, "あいこ", "愛子").unwrap(), 1);
        assert_eq!(std::fs::read_to_string(&txt).unwrap(), "# 駅\n@愛子 やあ\n@レン おう\n");
        let sc: Sidecar = serde_json::from_slice(&std::fs::read(dir.join("第2話.json")).unwrap()).unwrap();
        assert_eq!(sc.lines[0], Entry { line: "@愛子 やあ".into(), take: Some("k/1".into()), ..Default::default() });
        assert_eq!(sc.lanes["@愛子"].gain, -3.0);
        assert_eq!(rename_speaker_in_file(&txt, "いない人", "x").unwrap(), 0);
        let _ = std::fs::remove_dir_all(&dir);
    }
}

#[cfg(test)]
mod compose_tests {
    use super::*;

    #[test]
    fn line_acting_ranges_and_points_become_tags() {
        let a = Acting::new(crate::embed::Embeddings::off());
        let l = script::parse("# 夜\n@みけ(声をひそめて) うん…[でも、楽しいかも](笑いながら)。帰ろっか\n@みけ(声をひそめて) [秘密](ささやいて)だよ(あくび)\n# 朝\n@みけ [秋葉原 =あきはばら]だ（笑）\n@みけ [ぴぽ](宇宙人のように)\n@みけ (あくび)\n@みけ [[秋葉原 =あきはばら]だ](笑いながら)");
        assert_eq!(compose(&a, &l[1]).unwrap(), "[hushed, tense]うん…[hushed, tense, laughing through speech]でも、楽しいかも[hushed, tense]。帰ろっか");
        assert_eq!(compose(&a, &l[2]).unwrap(), "[hushed, tense]<whisper>秘密</whisper>だよ[yawning]");
        assert_eq!(compose(&a, &l[4]).unwrap(), "あきはばらだ[laughing]");
        // Words outside the palette wait for the model; a line of sounds alone says nothing.
        assert!(compose(&a, &l[5]).unwrap_err().contains("準備中") || compose(&a, &l[5]).is_err());
        assert_eq!(compose(&a, &l[6]).unwrap_err(), "");
        assert_eq!(compose(&a, &l[7]).unwrap(), "[laughing through speech]あきはばらだ");
    }
}

#[cfg(test)]
mod model_tests {
    use super::*;
    use crate::backend::Inputs;

    /// A server holding `loaded`, offering `offered`; switchable when 321CUE can start it.
    fn health(loaded: &str, offered: &[&str], switchable: bool) -> Health {
        Health {
            software: "偽の声",
            ok: true,
            model: Some(format!("/cache/{loaded}/model.safetensors")),
            preparing: false, detail: String::new(),
            models: offered.iter().map(|m| m.to_string()).collect(),
            loaded: Some(loaded.into()),
            switchable,
            by_model: Default::default(),
            inputs: Inputs::default(),
            params: vec![],
            groups: vec![],
        }
    }

    #[test]
    fn a_script_written_by_notepad_reads_the_same() {
        let p = std::env::temp_dir().join(format!("321cue-crlf-{}.txt", std::process::id()));
        std::fs::write(&p, "\u{feff}# 駅\r\n@あい やあ\r\n").unwrap();
        assert_eq!(read_script(&p).unwrap(), "# 駅\n@あい やあ\n");
        std::fs::remove_file(p).unwrap();
    }

    #[test]
    fn line_files_are_told_from_others_whatever_their_letters() {
        assert!(is_line_file("0001_あいこ.wav"));
        assert!(!is_line_file("台本.wav"));
        assert!(!is_line_file("無題.wav"));
        assert!(!is_line_file("0001あいこ.wav"));
    }

    #[test]
    fn with_two_softwares_a_silent_one_is_waited_for() {
        let none = HashMap::new();
        let mut h = health("v5-Small", &["v5-Small", "irodori-v5"], true);
        h.software = "Irodori-TTS-Server";
        h.groups = vec![("Irodori-TTS-Server".into(), vec!["v5-Small".into()], false), ("speech.cpp".into(), vec!["irodori-v5".into()], true)];
        // No model: it waits, with the model it had, rather than being made by speech.cpp.
        assert_eq!(model_for(Some(&h), &none, "あいこ", None).unwrap().0, "v5-Small");
        assert!(model_for(Some(&h), &none, "あいこ", None).unwrap().1.is_some());
        let mut never = h.clone();
        never.groups[0].1.clear();
        assert!(model_for(Some(&never), &none, "あいこ", None).is_err());
        assert!(model_for(Some(&h), &none, "あいこ", Some("v5-Small")).unwrap().1.unwrap().contains("動いていない"));
        assert_eq!(model_for(Some(&h), &none, "あいこ", Some("irodori-v5")), Ok(("irodori-v5".into(), None)));
        h.groups[0].2 = true;
        assert_eq!(model_for(Some(&h), &none, "あいこ", None), Ok(("v5-Small".into(), None)));
    }

    #[test]
    fn a_persona_is_made_with_its_own_model() {
        let none = HashMap::new();
        // Started by hand: only the loaded model can be made.
        let h = health("v5-Small", &["v5-Small"], false);
        assert_eq!(model_for(Some(&h), &none, "あいこ", None), Ok(("v5-Small".into(), None)));
        assert_eq!(model_for(Some(&h), &none, "あいこ", Some("v5-Small")), Ok(("v5-Small".into(), None)));
        let (m, why) = model_for(Some(&h), &none, "あいこ", Some("v5-Small-MF")).unwrap();
        assert_eq!(m, "v5-Small-MF");
        assert!(why.unwrap().contains("v5-Small-MF を指定して起動し直し"));

        // 321CUE starts it: any offered model can be made, the default is the first offered,
        // whatever is loaded now, so the lines of a persona with no model do not follow the server.
        let h = health("v5-Small-MF", &["v5-Small", "v5-Small-MF"], true);
        assert_eq!(model_for(Some(&h), &none, "あいこ", None), Ok(("v5-Small".into(), None)));
        assert_eq!(model_for(Some(&h), &none, "あいこ", Some("v5-Small-MF")), Ok(("v5-Small-MF".into(), None)));
        assert!(model_for(Some(&h), &none, "あいこ", Some("v6")).unwrap().1.unwrap().contains("見つかりません"));
        let failed = HashMap::from([("v5-Small".to_string(), "起こせなかった".to_string())]);
        assert_eq!(model_for(Some(&h), &failed, "あいこ", None).unwrap().1.as_deref(), Some("起こせなかった"));
        // Down but startable: still made (the server is started for it).
        let mut down = h.clone();
        down.ok = false;
        down.loaded = None;
        assert_eq!(model_for(Some(&down), &none, "あいこ", None), Ok(("v5-Small".into(), None)));
        assert!(model_for(None, &none, "あいこ", None).is_err());
    }

    fn setup(name: &str, takes: u32) -> (PathBuf, Arc<Engine>) {
        let dir = std::env::temp_dir().join(format!("321cue-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let personas = dir.join("personas");
        std::fs::create_dir_all(&personas).unwrap();
        std::fs::write(personas.join("A.json"), "{}").unwrap();
        std::fs::write(personas.join("B.json"), "{}").unwrap();
        std::fs::write(dir.join("話.txt"), "@A こんにちは\n@B やあ\n@A またね\n").unwrap();
        let cfg = Config {
            script: dir.join("話.txt"),
            personas: Arc::new(Personas::new(personas)),
            takes_per_line: takes,
            workers: 2,
            auto: Arc::new(AtomicBool::new(false)),
            always_manual: false,
            acting: Acting::new(crate::embed::Embeddings::off()),
            changed: broadcast::channel(64).0,
        };
        (dir.clone(), Engine::new(cfg, Arc::new(Backend::mock())).unwrap())
    }

    /// A script or a persona someone gave names files of its own folder only: no other file, and no
    /// other computer (Windows would tell it who asks).
    #[tokio::test]
    async fn a_file_given_by_someone_opens_nothing_outside_its_folder() {
        let (dir, e) = setup("given", 1);
        let away = dir.join("外");
        std::fs::create_dir_all(&away).unwrap();
        std::fs::write(away.join("1.wav"), backend::wav_bytes(&[0; 4800], 24_000)).unwrap();
        std::fs::create_dir_all(e.takes_dir()).unwrap();
        let out = away.to_string_lossy().into_owned();
        for id in ["../外/1".to_string(), format!("{out}/1"), r"\\server\share/1".into(), r"C:\x/1".into(), "C:/1".into(), "k/../1".into(), "1".into()] {
            assert_eq!(e.take_path(&id), None, "{id}");
            e.inner.lock().unwrap().sidecar[0].take = Some(id);
            assert!(e.state().lines[0].old_takes.is_empty());
        }
        let id = e.add_sound("話.media/x.wav".into(), "雨".into(), 0.005, 0, 0.0).unwrap();
        for v in [json!({ "from": 0.004, "len": 9 }), json!({ "from": -1, "len": -1 }), json!({ "from": 9, "len": 1 })] {
            e.patch_sound(&id, &v).unwrap();
        }
        for v in ["外/1.wav".to_string(), format!("{out}/1.wav"), r"\\server\share.media/1.wav".into(), "C:.media/1.wav".into()] {
            e.set_video(Some(v), None).unwrap();
            assert_eq!((e.video_path(), e.state().video), (None, None));
        }
        assert!(e.redo("../外").is_err() && away.join("1.wav").exists());
        // A speaker can be written in any way in a script.
        std::fs::write(away.join("人.json"), "{}").unwrap();
        for name in ["../外/人".to_string(), format!("{out}/人"), r"\\server\share\人".into(), "C:人".into()] {
            assert_eq!(e.personas.file(&name), dir.join("personas/?.json"), "{name}");
        }
        // A folder of takes that leads elsewhere is not cleaned out.
        #[cfg(unix)]
        {
            e.refresh_health().await;
            std::os::unix::fs::symlink(&away, e.takes_dir().join("0123456789abcdef")).unwrap();
            e.cleanup(false).unwrap();
            assert!(away.join("1.wav").exists() && e.redo("0123456789abcdef").is_err());
            // Nor is another file written over by way of a link.
            std::os::unix::fs::symlink(away.join("人.json"), e.takes_dir().join("x.json")).unwrap();
            write_atomic(&e.takes_dir().join("x.json"), b"new").unwrap();
            assert_eq!(std::fs::read_to_string(away.join("人.json")).unwrap(), "{}");
            // A folder of takes that is itself a link: only what stands under a key is takes.
            std::fs::remove_dir_all(e.takes_dir()).unwrap();
            std::fs::create_dir_all(away.join("写真")).unwrap();
            std::fs::write(away.join("写真/a.png"), "x").unwrap();
            std::os::unix::fs::symlink(&away, e.takes_dir()).unwrap();
            e.cleanup(false).unwrap();
            assert!(away.join("写真/a.png").exists());
            // Copied with the script, neither it nor a file that is a link brings anything along.
            let copy = Engine::copy_files(e.script_path()).unwrap();
            assert!(!copy.with_extension("takes").exists());
            std::fs::remove_file(e.takes_dir()).unwrap();
            // A folder of sounds that is a link: nothing is shown from there, put there, or moved away.
            let media = dir.join("話.media");
            let _ = std::fs::remove_dir_all(&media);
            std::os::unix::fs::symlink(&away, &media).unwrap();
            assert!(e.media_path("話.media/1.wav").is_none() && e.media_dir().is_err());
            e.set_video(Some("話.media/1.wav".into()), None).unwrap();
            std::fs::create_dir_all(dir.join("章")).unwrap();
            Engine::move_files(e.script_path(), &dir.join("章")).unwrap();
            assert!(away.join("1.wav").exists() && !dir.join("章/話.media").exists());
            Engine::move_files(&dir.join("章/話.txt"), &dir).unwrap();
            std::fs::remove_file(&media).unwrap();
            std::fs::create_dir(&media).unwrap();
            std::os::unix::fs::symlink(away.join("1.wav"), media.join("1.wav")).unwrap();
            assert!(e.media_path("話.media/1.wav").is_none() && e.media_dir().is_ok());
        }
        for r in [format!("{out}/1.wav"), "../外/1.wav".into(), r"\\server\share\1.wav".into()] {
            std::fs::write(dir.join("personas/A.json"), json!({ "ref_wav": r }).to_string()).unwrap();
            e.reconcile();
            assert!(e.state().lines[0].key.is_none(), "{r}");
            assert_eq!(e.personas.view("A").voice_url, None);
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn a_line_spoken_faster_is_made_again_alone_and_finds_its_take_again() {
        let (dir, e) = setup("speed", 1);
        std::fs::write(dir.join("personas/A.json"), r#"{"params":{"speed":0.9}}"#).unwrap();
        e.refresh_health().await;
        let keys = || e.state().lines.iter().map(|l| l.key.clone().unwrap()).collect::<Vec<_>>();
        let sent = || { let mut g = e.inner.lock().unwrap(); e.request_for(&mut g, &script::parse("@A こんにちは")[0], 0).unwrap().0.params };
        let was = keys();
        let take = Some(format!("{}/1", was[0]));
        e.adopt(0, take.clone()).unwrap();
        let undo = e.state().timeline;
        e.set_line_speed(&[0], Some(1.1)).unwrap();
        let now = keys();
        assert!(now[0] != was[0] && now[1..] == was[1..], "that line alone");
        assert_eq!(sent(), json!({ "speed": 0.99 }), "times the persona's own");
        let line = || e.state().timeline.lines[0].clone();
        assert_eq!((line().take, line().old), (None, take.clone()));
        e.set_line_speed(&[0], Some(1.0)).unwrap();
        assert_eq!((keys(), line().take, line().speed), (was.clone(), take.clone(), None));
        e.set_line_speed(&[0], Some(9.0)).unwrap();
        assert_eq!(line().speed, Some((backend::SPEED.1 / 0.9 * 100.0).round() / 100.0), "no faster than a model goes");
        assert!(sent()["speed"].as_f64().unwrap() <= backend::SPEED.1);
        // Nothing chosen: the first take is what played, and it is kept.
        std::fs::create_dir_all(dir.join("話.takes").join(&was[1])).unwrap();
        std::fs::write(dir.join("話.takes").join(&was[1]).join("7.wav"), backend::wav_bytes(&[0; 4800], 24_000)).unwrap();
        e.set_line_speed(&[1], Some(1.1)).unwrap();
        assert_eq!(e.state().timeline.lines[1].old, Some(format!("{}/7", was[1])));
        // Read from the file again: as far as a slow persona's line may go, not only as far as a voice may.
        let far = Sidecar { lines: vec![sidecar::Entry { speed: Some(1.33), ..Default::default() }], ..Default::default() }.sane();
        assert_eq!(far.lines[0].speed, Some(1.33));
        // Several at once, or none of them when one is not there.
        let all: Vec<usize> = (0..was.len()).collect();
        e.set_line_speed(&all, Some(1.1)).unwrap();
        assert!(keys().iter().zip(&was).all(|(a, b)| a != b), "every line of them");
        assert!(e.set_line_speed(&[0, 99], Some(0.9)).is_err());
        assert_eq!(line().speed, Some(1.1));
        e.set_timeline(undo).unwrap();
        assert_eq!((keys(), line().take), (was, take));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn changing_one_personas_model_makes_only_its_lines_old() {
        let (dir, e) = setup("model", 1);
        let personas = dir.join("personas");
        e.refresh_health().await;
        e.reconcile();
        // One take per line on disk, adopted.
        let s = e.state();
        for (d, l) in s.lines.iter().filter(|l| l.key.is_some()).enumerate() {
            let k = l.key.clone().unwrap();
            std::fs::create_dir_all(e.takes_dir().join(&k)).unwrap();
            std::fs::write(e.takes_dir().join(&k).join("1.wav"), backend::wav_bytes(&[0; 4800], 24_000)).unwrap();
            e.adopt(d, Some(format!("{k}/1"))).unwrap();
        }
        // Auto from here: every take is on disk, so anything queued is new.
        e.set_auto(true);
        let before = e.state();
        assert!(before.lines.iter().all(|l| !l.stale));
        assert_eq!(before.queued, 0);

        // B asks for a model the backend does not offer: kept, old, and not made.
        std::fs::write(personas.join("B.json"), r#"{"model":"別の声"}"#).unwrap();
        e.personas_changed();
        let s = e.state();
        let b = &s.lines[1];
        assert_eq!(s.lines[0].key, before.lines[0].key);
        assert!(!s.lines[0].stale && s.lines[0].error.is_none());
        assert_ne!(b.key, before.lines[1].key);
        assert!(b.stale);
        assert_eq!(b.adopted, before.lines[1].adopted, "the old adoption is kept");
        assert!(b.error.as_deref().unwrap().contains("別の声"));
        assert_eq!(s.queued, 0);
        assert_eq!(s.lines_waiting, 0);
        assert!(e.takes_dir().join(format!("{}.wav", b.adopted.as_ref().unwrap())).exists());

        // Naming the default model is the same as naming none: the old takes are current again.
        std::fs::write(personas.join("B.json"), r#"{"model":"偽の声"}"#).unwrap();
        e.personas_changed();
        let s = e.state();
        assert_eq!(s.lines[1].key, before.lines[1].key);
        assert!(!s.lines[1].stale && s.lines[1].error.is_none());
        assert_eq!(s.queued, 0);

        // Another offered model: only B's line is old and queued; A's lines stay as they are.
        std::fs::write(personas.join("B.json"), r#"{"model":"偽の声2"}"#).unwrap();
        e.personas_changed();
        let s = e.state();
        assert!(!s.lines[0].stale && !s.lines[2].stale);
        assert!(s.lines[1].stale && s.lines[1].error.is_none());
        assert_eq!(s.lines[1].adopted, before.lines[1].adopted);
        assert_eq!(s.queued, 1);
        let old = before.lines[1].adopted.clone().unwrap();
        assert_eq!(s.lines[1].old_takes.iter().map(|t| t.id.clone()).collect::<Vec<_>>(), [old.clone()]);

        // A new take is chosen: the old one stays beside it, and can be chosen back.
        let k = s.lines[1].key.clone().unwrap();
        std::fs::create_dir_all(e.takes_dir().join(&k)).unwrap();
        std::fs::write(e.takes_dir().join(&k).join("7.wav"), backend::wav_bytes(&[0; 4800], 24_000)).unwrap();
        e.adopt(1, Some(format!("{k}/7"))).unwrap();
        let s = e.state();
        assert!(!s.lines[1].stale);
        assert_eq!(s.lines[1].old_takes.len(), 1);
        e.adopt(1, Some(old.clone())).unwrap();
        let s = e.state();
        assert!(s.lines[1].stale);
        assert_eq!(s.lines[1].old_takes.iter().map(|t| t.id.clone()).collect::<Vec<_>>(), [old]);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn one_file_goes_alone_to_its_folder() {
        let (dir, e) = setup("onefile", 1);
        e.refresh_health().await;
        e.reconcile();
        for l in e.state().lines.iter().filter_map(|l| l.key.clone()) {
            std::fs::create_dir_all(e.takes_dir().join(&l)).unwrap();
            std::fs::write(e.takes_dir().join(&l).join("1.wav"), backend::wav_bytes(&[0; 4800], 24_000)).unwrap();
        }
        e.reconcile();
        let names = |d: &Path| {
            let mut v: Vec<String> = std::fs::read_dir(d).unwrap().flatten().map(|f| f.file_name().to_string_lossy().into_owned()).collect();
            v.sort();
            v
        };
        let apart = ["0001_A.wav", "0002_B.wav", "0003_A.wav", "話.fcpxml", "話.otio", "話.srt"];
        e.export(Some((true, &e.export_dir()))).unwrap();
        assert_eq!(names(&e.export_dir()), apart);
        // The files apart, written before into the same folder, stay.
        e.export(Some((false, &e.export_dir()))).unwrap();
        assert_eq!(names(&e.export_dir()).len(), apart.len() + 1);
        e.export(Some((false, &dir.join("別")))).unwrap();
        assert_eq!(names(&dir.join("別")), ["話.wav"]);
        // Apart, in a folder chosen: a folder of the script's name there holds them; an earlier
        // export's extra line goes, what is not a line file stays.
        let own = dir.join("別/話");
        std::fs::create_dir_all(&own).unwrap();
        std::fs::write(own.join("0009_A.wav"), "").unwrap();
        std::fs::write(own.join("メモ.md"), "").unwrap();
        e.export(Some((true, &dir.join("別")))).unwrap();
        assert_eq!(names(&dir.join("別")), ["話", "話.wav"]);
        assert_eq!(names(&own), [&apart[..3], &["メモ.md"], &apart[3..]].concat());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn takes_are_made_nearest_the_cursor_first() {
        let (dir, e) = setup("near", 1);
        std::fs::write(dir.join("話.txt"), "@A 一\n@A 二\n@A 三\n@A 四\n@A 五\n@A 六\n").unwrap();
        e.reload_if_changed();
        e.refresh_health().await;
        e.set_focus(Some(4));
        tokio::spawn(e.clone().worker());
        e.set_auto(true);
        let mut order = vec![];
        for _ in 0..200 {
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
            for (i, l) in e.state().lines.iter().enumerate() {
                if l.takes.iter().any(Option::is_some) && !order.contains(&i) {
                    order.push(i);
                }
            }
            if order.len() == 6 {
                break;
            }
        }
        e.close();
        assert_eq!(order[0], 4, "the cursor's line first: {order:?}");
        assert!(order[1] == 3 || order[1] == 5, "then a line next to it: {order:?}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Another editor empties a file before it writes it: the takes chosen are not lost to that moment.
    #[tokio::test]
    async fn a_script_half_written_is_not_taken_in() {
        let (dir, e) = setup("half", 1);
        let txt = dir.join("話.txt");
        let whole = std::fs::read_to_string(&txt).unwrap();
        e.refresh_health().await;
        e.adopt(0, Some("k/1".into())).expect_err("no take of this line");
        e.set_gap(1, Some(2.0)).unwrap();
        for half in ["", "@A こん"] {
            std::fs::write(&txt, half).unwrap();
            e.reload_when_settled();
            assert_eq!(e.state().text, whole);
            std::fs::write(&txt, &whole).unwrap();
            e.reload_when_settled();
        }
        assert_eq!(e.state().timeline.lines[1].gap, Some(2.0));
        // Left so, it is what the person wants.
        std::fs::write(&txt, "").unwrap();
        e.reload_when_settled();
        e.reload_when_settled();
        assert_eq!(e.state().text, "");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn choices_that_cannot_be_read_are_put_aside_not_written_over() {
        let (dir, e) = setup("broken", 1);
        std::fs::write(dir.join("話.json"), "{ \"lines\": [").unwrap();
        let cfg = Config { script: dir.join("話.txt"), personas: e.personas.clone(), takes_per_line: 1, workers: 1, auto: Default::default(), always_manual: false, acting: Acting::new(crate::embed::Embeddings::off()), changed: broadcast::channel(1).0 };
        let e = Engine::new(cfg, Arc::new(Backend::mock())).unwrap();
        assert!(!dir.join("話.json.broken").exists());
        e.set_gap(1, Some(2.0)).unwrap();
        assert_eq!(std::fs::read_to_string(dir.join("話.json.broken")).unwrap(), "{ \"lines\": [");
        assert!(std::fs::read_to_string(dir.join("話.json")).unwrap().contains("2.0"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A speaker soloed, then taken out of the script: the others are heard.
    #[tokio::test]
    async fn a_solo_on_a_lane_that_is_gone_silences_nothing() {
        let (dir, e) = setup("solo", 1);
        e.refresh_health().await;
        e.reconcile();
        for k in e.state().lines.iter().filter_map(|l| l.key.clone()) {
            std::fs::create_dir_all(e.takes_dir().join(&k)).unwrap();
            std::fs::write(e.takes_dir().join(&k).join("1.wav"), backend::wav_bytes(&[0, 32].repeat(2400), 24_000)).unwrap();
        }
        let heard = |e: &Engine| {
            let b = std::fs::read(e.export(Some((false, &dir))).unwrap().path).unwrap();
            b[b.len() - 200..].iter().any(|x| *x != 0)
        };
        let solo = |who: &str| {
            let mut g = e.inner.lock().unwrap();
            g.lanes.clear();
            g.lanes.insert(who.into(), sidecar::Lane { solo: true, ..Default::default() });
        };
        // The last line is A's.
        solo("@B");
        assert!(!heard(&e));
        solo("@いない人");
        assert!(heard(&e));
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// The page outlives a restart of 321CUE: its next save starts from the script as it still is.
    #[tokio::test]
    async fn a_save_right_after_a_restart_is_taken() {
        let (dir, e) = setup("restart", 1);
        std::fs::write(dir.join("話.txt"), "@A 一\n").unwrap();
        e.reload_if_changed();
        assert!(e.save_text("@A 二\n".into(), &version_of("@A 一\n"), false).unwrap().is_some());
        assert!(e.save_text("@A 三\n".into(), &version_of("@A 無い\n"), false).unwrap().is_none());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn a_line_changed_while_its_take_is_made_is_given_up() {
        let (dir, e) = setup("cancel", 1);
        std::fs::write(dir.join("話.txt"), "@A 一\n").unwrap();
        e.reload_if_changed();
        e.refresh_health().await;
        tokio::spawn(e.clone().worker());
        e.set_auto(true);
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        let old = e.state().lines[0].key.clone().unwrap();
        assert_eq!(e.state().lines[0].generating, 1);
        let v = e.state().version;
        assert!(e.save_text("@A 二\n".into(), &v, false).unwrap().is_some());
        for _ in 0..60 {
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
            if e.state().lines[0].takes[0].is_some() {
                break;
            }
        }
        e.close();
        assert!(e.state().lines[0].takes[0].is_some(), "the new words are made");
        assert!(!e.takes_dir().join(&old).join("").read_dir().is_ok_and(|mut d| d.any(|f| f.unwrap().path().extension().is_some_and(|x| x == "wav"))), "the old words' take was not written");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn closing_a_script_ends_the_take_being_made() {
        let (dir, e) = setup("closed", 1);
        e.refresh_health().await;
        let worker = tokio::spawn(e.clone().worker());
        e.set_auto(true);
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        assert_eq!(e.state().lines[0].generating, 1);
        e.close();
        tokio::time::timeout(std::time::Duration::from_millis(50), worker).await.expect("at once, not when the take is done").unwrap();
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn a_model_that_could_not_be_fetched_is_tried_again_when_asked_for() {
        let (dir, e) = setup("again", 1);
        std::fs::write(dir.join("personas/B.json"), r#"{"model":"偽の声2"}"#).unwrap();
        e.refresh_health().await;
        let fail = || { e.inner.lock().unwrap().failed.insert("偽の声2".into(), "届きません".into()); e.reconcile(); };
        fail();
        let s = e.state();
        assert_eq!((s.lines[1].again, s.lines[1].error.as_deref()), (true, Some("届きません")));
        assert!(!s.lines[0].again && s.lines[0].error.is_none());
        e.generate(Some("@B やあ"));
        assert!(!e.state().lines[1].again && e.state().lines[1].error.is_none());
        fail();
        assert_eq!(e.persona_model("B").as_deref(), Ok("偽の声2"));
        assert!(e.state().lines[1].error.is_none(), "its line is not left with a mark that cannot be pressed");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn the_server_is_switched_once_for_each_model() {
        let (dir, e) = setup("switch", 2);
        std::fs::write(dir.join("personas/B.json"), r#"{"model":"偽の声2"}"#).unwrap();
        e.refresh_health().await;
        for _ in 0..2 {
            tokio::spawn(e.clone().worker());
        }
        e.set_auto(true);
        let mut loads = vec![];
        for _ in 0..200 {
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
            e.refresh_health().await;
            let l = e.state().health.unwrap().loaded.unwrap();
            if loads.last() != Some(&l) {
                loads.push(l);
            }
            if e.state().lines.iter().all(|l| l.takes.iter().all(Option::is_some)) {
                break;
            }
        }
        e.close();
        let s = e.state();
        assert!(s.lines.iter().all(|l| l.takes.iter().all(Option::is_some) && l.error.is_none()), "every line made");
        // A's two lines are made with the default before the server goes to B's model, once.
        assert_eq!(loads, ["偽の声", "偽の声2"]);
        let meta: Value = serde_json::from_slice(&std::fs::read(e.takes_dir().join(s.lines[1].key.as_ref().unwrap())
            .read_dir().unwrap().flatten().find(|f| f.path().extension().is_some_and(|x| x == "json")).unwrap().path()).unwrap()).unwrap();
        assert_eq!(meta["request"]["model"], "偽の声2");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
