//! Personas: one `<名前>.json` per voice in a folder shared by every script.
//!
//! With Irodori v5 a Voice caption alone gives a different speaker for every
//! seed, so a persona is made by describing a voice, generating candidates,
//! listening, and fixing the one you like as the reference voice.

use crate::backend::{Backend, Request};
use anyhow::{Context, Result, bail};
use serde::Serialize;
use serde_json::{Value, json};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

pub const DEFAULT_SAMPLE: &str = "こんにちは。今日はいい天気ですね。少し歩いて、駅前のカフェまで行ってみませんか。";
pub const CANDIDATES: u64 = 4;

pub fn valid_name(name: &str) -> bool {
    !name.trim().is_empty()
        && name.chars().count() <= 40
        && !name.ends_with('.')
        && !name.chars().any(|c| c.is_control() || matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' | ' ' | '\u{3000}'))
}

#[derive(Serialize, Clone)]
pub struct Candidate {
    pub seed: u64,
    pub url: String,
    /// Kept where it is when the others are drawn again.
    pub held: bool,
    /// The name of the recording it is, if it was brought in and not made from words.
    pub file: Option<String>,
    /// The model it speaks with. Made the persona's voice, it brings its model with it.
    pub model: Option<String>,
}

#[derive(Serialize)]
pub struct PersonaView {
    pub name: String,
    pub voice_caption: String,
    pub sample: String,
    /// URL of the fixed reference voice, if any.
    pub voice_url: Option<String>,
    /// Which candidate the fixed voice was made from.
    pub chosen: Option<u64>,
    /// The name of the audio file the voice was taken from, when it was brought in, not made.
    pub voice_file: Option<String>,
    /// How long the fixed voice is, in seconds.
    pub voice_seconds: Option<f64>,
    pub candidates: Vec<Candidate>,
    /// The description the candidates were last drawn from.
    pub drawn_from: Option<String>,
    /// And the model they were drawn with.
    pub drawn_model: Option<String>,
    pub generating: usize,
    /// The places (0 to 3) whose voices are being made; a voice's place is the last digit of its seed.
    pub making: Vec<u64>,
    pub error: Option<String>,
    /// The model its voice speaks with, if any. It changes only with the voice.
    pub model: Option<String>,
    /// The model the next candidates are made with.
    pub cast_model: Option<String>,
    /// Which picture it wears: `faces/…` (shipped) or `images/…` (added), if any.
    pub image: Option<String>,
    /// URL of the portrait, if one was put.
    pub image_url: Option<String>,
    /// Which of the page's colours is behind it, if one was chosen.
    pub color: Option<u8>,
    /// Numbers set for the model, by key. Missing keys use the model's default.
    pub params: Value,
    /// What was last written on its page to try the voice with: the acting, then the words.
    pub free: Vec<String>,
    /// When it was last changed, in milliseconds.
    pub changed: Option<u64>,
}

pub const IMAGE_EXTS: [&str; 4] = ["png", "jpg", "webp", "gif"];
/// How many colours the page offers behind a persona.
pub const COLORS: u8 = 8;

/// Pictures that come with the app, served at /faces/. They can be worn, not removed.
/// shortcut: placeholder drawings, to be replaced by the owner's.
pub const FACES: [(&str, &[u8]); 8] = [
    ("boy.svg", include_bytes!("../web/faces/boy.svg")),
    ("girl.svg", include_bytes!("../web/faces/girl.svg")),
    ("young-man.svg", include_bytes!("../web/faces/young-man.svg")),
    ("young-woman.svg", include_bytes!("../web/faces/young-woman.svg")),
    ("man.svg", include_bytes!("../web/faces/man.svg")),
    ("woman.svg", include_bytes!("../web/faces/woman.svg")),
    ("old-man.svg", include_bytes!("../web/faces/old-man.svg")),
    ("old-woman.svg", include_bytes!("../web/faces/old-woman.svg")),
];

#[derive(Serialize)]
pub struct ImageItem {
    pub id: String,
    pub url: String,
    pub builtin: bool,
}

/// The name of one file, and no way to another folder, drive or computer: what a file or a request
/// names is opened only by this. On Windows merely looking for `\\server\x` tells that server who asks.
pub fn plain_file(f: &str) -> bool {
    !f.is_empty() && f != "." && f != ".." && !f.contains(['/', '\\', ':'])
}

pub struct Personas {
    pub dir: PathBuf,
    /// The places being drawn for each persona.
    busy: Mutex<HashMap<String, Vec<u64>>>,
    errors: Mutex<HashMap<String, String>>,
    /// Held from reading a persona's file to writing it back: two changes at once both stay.
    writing: Mutex<()>,
}

fn read_json(p: &Path) -> Value {
    std::fs::read(p).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or(json!({}))
}

fn write_json(p: &Path, v: &Value) -> Result<()> {
    let tmp = p.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_string_pretty(v)? + "\n")?;
    std::fs::rename(tmp, p)?;
    Ok(())
}

/// A name as a part of an address: what would end it or be read as something else is escaped.
pub fn in_url(name: &str) -> String {
    name.replace('%', "%25").replace('#', "%23").replace('?', "%3F")
}

fn model_in(v: &Value) -> Option<String> {
    v.as_str().filter(|m| !m.is_empty()).map(String::from)
}

/// The model voices are looked for with: another than its voice's, if one was chosen for that.
fn cast_model(v: &Value) -> Option<String> {
    model_in(&v["cast_model"]).or_else(|| model_in(&v["model"]))
}

fn seconds_now() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() % 1_000_000).unwrap_or(0)
}

/// Takes away what was in the place of the candidate just written.
fn only_in_its_place(dir: &Path, seed: u64) {
    for f in std::fs::read_dir(dir).into_iter().flat_map(|rd| rd.flatten()) {
        let old = f.file_name().to_str().and_then(|n| n.strip_suffix(".wav")?.parse::<u64>().ok());
        if old.is_some_and(|o| o != seed && o % 10 == seed % 10) {
            let _ = std::fs::remove_file(f.path());
        }
    }
}

impl Personas {
    pub fn new(dir: PathBuf) -> Self {
        let p = Personas { dir, busy: Mutex::default(), errors: Mutex::default(), writing: Mutex::default() };
        p.move_old_images();
        p
    }

    fn images_dir(&self) -> PathBuf {
        self.dir.join("images")
    }

    /// Pictures used to sit beside the persona as `<名前>.png`; they go to the shared pictures.
    fn move_old_images(&self) {
        for name in self.names() {
            let mut v = read_json(&self.file(&name));
            let Some(f) = v["image"].as_str().filter(|f| plain_file(f)).map(String::from) else { continue };
            let from = self.dir.join(&f);
            if !from.is_file() || std::fs::create_dir_all(self.images_dir()).is_err() {
                continue;
            }
            let to = (1..).map(|k| if k == 1 { f.clone() } else { format!("{k}-{f}") }).find(|t| !self.images_dir().join(t).exists()).unwrap();
            if std::fs::rename(&from, self.images_dir().join(&to)).is_ok() {
                v["image"] = json!(format!("images/{to}"));
                let _ = write_json(&self.file(&name), &v);
            }
        }
    }

    /// Where a picture's id is served, if it is there.
    fn image_url(&self, id: &str) -> Option<String> {
        if let Some(f) = id.strip_prefix("faces/") {
            return FACES.iter().any(|(n, _)| *n == f).then(|| format!("/faces/{f}"));
        }
        let f = id.strip_prefix("images/").filter(|f| plain_file(f))?;
        let t = std::fs::metadata(self.images_dir().join(f)).ok()?.modified().ok()?;
        let t = t.duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
        Some(format!("/personas/images/{}?v={t}", in_url(f)))
    }

    /// The pictures to choose from: the shipped ones, then those added, oldest first.
    pub fn images(&self) -> Vec<ImageItem> {
        let mut v: Vec<ImageItem> = FACES.iter().map(|(f, _)| ImageItem { id: format!("faces/{f}"), url: format!("/faces/{f}"), builtin: true }).collect();
        let mut mine: Vec<(Option<std::time::SystemTime>, String)> = std::fs::read_dir(self.images_dir())
            .map(|rd| rd.flatten().filter_map(|e| Some((e.metadata().and_then(|m| m.modified()).ok(), e.file_name().to_str()?.to_string()))).collect())
            .unwrap_or_default();
        mine.sort();
        for (_, f) in mine {
            let id = format!("images/{f}");
            if let Some(url) = self.image_url(&id) {
                v.push(ImageItem { id, url, builtin: false });
            }
        }
        v
    }

    /// Keep a picture among the shared ones. Returns its id.
    pub fn add_image(&self, ext: &str, bytes: &[u8]) -> Result<String> {
        if !IMAGE_EXTS.contains(&ext) {
            bail!("使える画像は png、jpg、webp、gif です");
        }
        std::fs::create_dir_all(self.images_dir())?;
        let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
        let f = (0..).map(|k| format!("{}.{ext}", t + k)).find(|f| !self.images_dir().join(f).exists()).unwrap();
        std::fs::write(self.images_dir().join(&f), bytes)?;
        Ok(format!("images/{f}"))
    }

    /// Take an added picture away (to `discarded/`); the personas that wore it go without.
    pub fn remove_image(&self, id: &str) -> Result<()> {
        let Some(f) = id.strip_prefix("images/").filter(|f| plain_file(f)) else { bail!("付属の画像は削除できません") };
        let from = self.images_dir().join(f);
        if from.is_file() {
            let to = self.dir.join("discarded").join("images");
            std::fs::create_dir_all(&to)?;
            std::fs::rename(&from, to.join(f))?;
        }
        for name in self.names() {
            if read_json(&self.file(&name))["image"].as_str() == Some(id) {
                self.set_image(&name, "")?;
            }
        }
        Ok(())
    }

    /// Wear a picture by its id; "" for none.
    pub fn set_image(&self, name: &str, id: &str) -> Result<()> {
        if !id.is_empty() && self.image_url(id).is_none() {
            bail!("画像が見つかりません");
        }
        let _one = self.writing.lock().unwrap();
        let p = self.file(name);
        let mut v = self.own(name)?;
        if id.is_empty() { v.as_object_mut().map(|o| o.remove("image")); } else { v["image"] = json!(id); }
        write_json(&p, &v)
    }

    pub fn set_color(&self, name: &str, k: u8) -> Result<()> {
        if k >= COLORS {
            bail!("その色は選べません");
        }
        let _one = self.writing.lock().unwrap();
        let p = self.file(name);
        let mut v = self.own(name)?;
        v["color"] = json!(k);
        write_json(&p, &v)
    }

    /// Whether candidates are being made for any persona (the server's model must stay).
    pub fn generating(&self) -> bool {
        self.busy.lock().unwrap().values().any(|n| !n.is_empty())
    }

    /// A name comes from a script too, where anything can stand after the @: one that would lead out of
    /// this folder is nobody's.
    pub fn file(&self, name: &str) -> PathBuf {
        self.dir.join(format!("{}.json", if plain_file(name) { name } else { "?" }))
    }
    fn cand_dir(&self, name: &str) -> PathBuf {
        self.dir.join(format!("{}.candidates", if plain_file(name) { name } else { "?" }))
    }

    pub fn names(&self) -> Vec<String> {
        let mut v: Vec<String> = std::fs::read_dir(&self.dir)
            .map(|rd| {
                rd.flatten()
                    .filter_map(|f| f.file_name().to_str()?.strip_suffix(".json").map(String::from))
                    .collect()
            })
            .unwrap_or_default();
        v.sort();
        v
    }

    pub fn exists(&self, name: &str) -> bool {
        self.file(name).exists()
    }

    /// A persona's file, to be changed. One that is gone or cannot be read is an error, so that
    /// nothing is written over it and no persona comes back from being deleted.
    fn own(&self, name: &str) -> Result<Value> {
        let b = std::fs::read(self.file(name)).with_context(|| format!("「{name}」というペルソナはありません"))?;
        serde_json::from_slice::<Value>(&b).ok().filter(Value::is_object).with_context(|| format!("「{name}.json」の内容を読み取れません"))
    }

    /// The file of the voice a persona names: one in this folder.
    pub fn voice_of(&self, v: &Value) -> Option<PathBuf> {
        v["ref_wav"].as_str().filter(|r| plain_file(r)).map(|r| self.dir.join(r))
    }

    pub fn view(&self, name: &str) -> PersonaView {
        let v = read_json(&self.file(name));
        let voice = self.voice_of(&v);
        let voice_url = voice.as_ref().map(|p| {
            let t = std::fs::metadata(p)
                .and_then(|m| m.modified())
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_millis())
                .unwrap_or(0);
            format!("/personas/{}?v={t}", in_url(v["ref_wav"].as_str().unwrap_or_default()))
        });
        let candidates = self.candidates(name, &v);
        let making = self.busy.lock().unwrap().get(name).cloned().unwrap_or_default();
        let image_url = v["image"].as_str().and_then(|id| self.image_url(id));
        PersonaView {
            name: name.to_string(),
            voice_caption: v["voice_caption"].as_str().unwrap_or_default().to_string(),
            sample: v["sample"].as_str().unwrap_or(DEFAULT_SAMPLE).to_string(),
            chosen: if voice_url.is_some() { v["ref_from_candidate"].as_u64() } else { None },
            voice_file: if voice_url.is_some() { v["ref_file"].as_str().map(String::from) } else { None },
            voice_seconds: voice.and_then(|p| crate::backend::wav_file_seconds(&p)),
            voice_url,
            candidates,
            drawn_from: v["drawn_from"].as_str().map(String::from),
            drawn_model: model_in(&v["drawn_model"]),
            generating: making.len(),
            making,
            error: self.errors.lock().unwrap().get(name).cloned(),
            model: model_in(&v["model"]),
            cast_model: cast_model(&v),
            image: if image_url.is_some() { v["image"].as_str().map(String::from) } else { None },
            image_url,
            color: v["color"].as_u64().filter(|k| *k < COLORS as u64).map(|k| k as u8),
            params: if v["params"].is_object() { v["params"].clone() } else { json!({}) },
            changed: crate::library::changed(&self.file(name)),
            free: v["free"].as_array().map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect()).unwrap_or_default(),
        }
    }

    /// The voice in each of the four places: the one held, else the newest. The voice in use holds no place.
    fn candidates(&self, name: &str, v: &Value) -> Vec<Candidate> {
        let held: Vec<u64> = v["held"].as_array().map(|a| a.iter().filter_map(Value::as_u64).collect()).unwrap_or_default();
        let chosen = v["ref_from_candidate"].as_u64();
        let mut found: Vec<_> = std::fs::read_dir(self.cand_dir(name))
            .into_iter()
            .flat_map(|rd| rd.flatten())
            .filter_map(|f| {
                let seed: u64 = f.file_name().to_str()?.strip_suffix(".wav")?.parse().ok()?;
                let kept = chosen != Some(seed) && held.contains(&seed);
                Some((seed % 10, kept, f.metadata().and_then(|m| m.modified()).ok(), seed))
            })
            .collect();
        found.sort();
        let mut at: std::collections::BTreeMap<u64, u64> = Default::default();
        for (place, _, _, seed) in found {
            at.insert(place, seed);
        }
        at.into_values()
            .map(|seed| {
                Candidate {
                    seed,
                    url: format!("/personas/{}.candidates/{seed}.wav", in_url(name)),
                    held: held.contains(&seed),
                    file: v["voices"][seed.to_string()].as_str().map(String::from),
                    model: model_in(&v["voice_models"][seed.to_string()]).or_else(|| model_in(&v["model"])),
                }
            })
            .collect()
    }

    /// Candidates made before their model was kept are the persona's model: written down before that changes.
    fn note_models(&self, name: &str, v: &mut Value) {
        for c in self.candidates(name, v) {
            if let Some(m) = c.model {
                v["voice_models"][c.seed.to_string()] = json!(m);
            }
        }
    }

    /// Keep a candidate where it is, or let it go, when the others are drawn again.
    pub fn hold(&self, name: &str, seed: u64, on: bool) -> Result<()> {
        let _one = self.writing.lock().unwrap();
        let p = self.file(name);
        let mut v = self.own(name)?;
        let mut held: Vec<u64> = self.candidates(name, &v).iter().filter(|c| c.held && c.seed != seed).map(|c| c.seed).collect();
        if on {
            if !self.cand_dir(name).join(format!("{seed}.wav")).is_file() {
                bail!("候補が見つかりません");
            }
            held.push(seed);
        }
        v["held"] = json!(held);
        write_json(&p, &v)
    }

    pub fn create(&self, name: &str) -> Result<()> {
        if !valid_name(name) {
            bail!("この名前は使えません（空白や / などの記号は使えません）");
        }
        if self.exists(name) {
            return Ok(());
        }
        write_json(&self.file(name), &json!({ "voice_caption": "", "sample": DEFAULT_SAMPLE }))
    }

    /// Every persona has its own model: one without is given `model`, once.
    pub fn fill_models(&self, model: &str) {
        let _one = self.writing.lock().unwrap();
        for name in self.names() {
            let mut v = read_json(&self.file(&name));
            // A file that could not be read comes back empty, and is left as it is.
            if v.as_object().is_none_or(|o| o.is_empty()) || v["model"].as_str().is_some_and(|m| !m.is_empty()) {
                continue;
            }
            v["model"] = json!(model);
            if let Err(e) = write_json(&self.file(&name), &v) {
                eprintln!("{name} のモデルを保存できません: {e:#}");
            }
        }
    }

    pub fn update(&self, name: &str, voice_caption: Option<String>, sample: Option<String>, model: Option<String>, params: Option<Value>, free: Option<Vec<String>>) -> Result<()> {
        let _one = self.writing.lock().unwrap();
        let p = self.file(name);
        let mut v = self.own(name)?;
        if let Some(Value::Object(m)) = params {
            // Merge: a null value takes the key out (back to the model's default).
            if !v["params"].is_object() {
                v["params"] = json!({});
            }
            for (k, x) in m {
                if x.is_null() { v["params"].as_object_mut().unwrap().remove(&k); } else { v["params"][&k] = x; }
            }
        }
        if let Some(m) = model {
            // A voice and its model go together: with a voice there, it is for the next candidates.
            self.note_models(name, &mut v);
            let at = if v["ref_wav"].is_string() { "cast_model" } else { "model" };
            v[at] = json!(m);
        }
        if let Some(c) = voice_caption {
            v["voice_caption"] = json!(c);
        }
        if let Some(s) = sample {
            v["sample"] = json!(s);
        }
        if let Some(f) = free {
            if f.is_empty() { v.as_object_mut().map(|o| o.remove("free")); } else { v["free"] = json!(f); }
        }
        write_json(&p, &v)
    }

    /// A candidate's file, if it is there.
    pub fn candidate_file(&self, name: &str, seed: u64) -> Option<PathBuf> {
        Some(self.cand_dir(name).join(format!("{seed}.wav"))).filter(|p| p.is_file())
    }

    /// A candidate's file and the model it speaks with.
    pub fn candidate_voice(&self, name: &str, seed: u64) -> Option<(PathBuf, Option<String>)> {
        let v = read_json(&self.file(name));
        let model = model_in(&v["voice_models"][seed.to_string()]).or_else(|| model_in(&v["model"]));
        self.candidate_file(name, seed).map(|f| (f, model))
    }

    /// A number not used yet for a voice in place `k` of the four.
    fn new_seed(&self, name: &str, k: u64) -> u64 {
        (seconds_now()..).map(|b| b * 10 + k).find(|s| self.candidate_file(name, *s).is_none()).unwrap()
    }

    /// Make a candidate the persona's voice. The two change places: the voice so far goes where
    /// the candidate was, held, so it can be compared and taken back.
    pub fn fix(&self, name: &str, seed: u64) -> Result<()> {
        if self.busy.lock().unwrap().get(name).is_some_and(|n| n.contains(&(seed % 10))) {
            bail!("声の生成が終わってから変更してください");
        }
        let src = self.cand_dir(name).join(format!("{seed}.wav"));
        let new = std::fs::read(&src).context("候補が見つかりません")?;
        let _one = self.writing.lock().unwrap();
        let p = self.file(name);
        let mut v = self.own(name)?;
        let mut held: Vec<u64> = self.candidates(name, &v).iter().filter(|c| c.held && c.seed != seed).map(|c| c.seed).collect();
        self.note_models(name, &mut v);
        let old = self.voice_of(&v).and_then(|p| std::fs::read(p).ok()).filter(|old| *old != new);
        if let Some(old) = old {
            let back = self.new_seed(name, seed % 10);
            std::fs::write(self.cand_dir(name).join(format!("{back}.wav")), &old)?;
            v["voices"][back.to_string()] = v["ref_file"].clone();
            v["voice_models"][back.to_string()] = v["model"].clone();
            held.push(back);
            // Older versions left the candidate it came from in its place: not the same voice twice.
            if let Some(f) = v["ref_from_candidate"].as_u64().filter(|c| *c != seed).and_then(|c| self.candidate_file(name, c))
                && std::fs::read(&f).is_ok_and(|b| b == old)
            {
                std::fs::remove_file(f)?;
            }
        }
        let dst = format!("{name}.wav");
        let tmp = self.dir.join(format!("{dst}.tmp"));
        std::fs::write(&tmp, &new)?;
        std::fs::rename(tmp, self.dir.join(&dst))?;
        v["ref_wav"] = json!(dst);
        v["ref_from_candidate"] = json!(seed);
        v["ref_file"] = v["voices"][seed.to_string()].clone();
        if let Some(m) = model_in(&v["voice_models"][seed.to_string()]) {
            v["model"] = json!(m);
        }
        v.as_object_mut().map(|o| o.remove("cast_model"));
        v["held"] = json!(held);
        write_json(&p, &v)?;
        std::fs::remove_file(src)?;
        Ok(())
    }

    /// Put a recording among the candidates, held: heard in the same lines as the others before it
    /// is made the voice. The page turns whatever the browser can play into a wav first; `file` is
    /// the name it had, to be shown.
    pub fn bring_voice(&self, name: &str, wav: &[u8], file: &str) -> Result<()> {
        if crate::backend::wav_seconds(wav).is_none() {
            bail!("WAV ファイルとして読み込めません");
        }
        let _one = self.writing.lock().unwrap();
        let p = self.file(name);
        let mut v = self.own(name)?;
        let making = self.busy.lock().unwrap().get(name).cloned().unwrap_or_default();
        let there = self.candidates(name, &v);
        let at = |k: u64| there.iter().find(|c| c.seed % 10 == k);
        let free = || (0..CANDIDATES).filter(|k| !making.contains(k));
        let Some(k) = free().find(|k| at(*k).is_none()).or_else(|| free().find(|k| at(*k).is_some_and(|c| !c.held))) else {
            bail!(if making.is_empty() { "4つとも保留中です。どれかの保留を解除してください" } else { "声の生成が終わってから追加してください" });
        };
        let dir = self.cand_dir(name);
        std::fs::create_dir_all(&dir)?;
        let seed = self.new_seed(name, k);
        std::fs::write(dir.join(format!("{seed}.wav")), wav)?;
        v["voices"][seed.to_string()] = json!(file.chars().take(120).collect::<String>());
        v["voice_models"][seed.to_string()] = json!(cast_model(&v));
        let mut held: Vec<u64> = there.iter().filter(|c| c.held).map(|c| c.seed).collect();
        held.push(seed);
        v["held"] = json!(held);
        write_json(&p, &v)?;
        only_in_its_place(&dir, seed);
        Ok(())
    }

    /// Forget the fixed voice and go back to describing it.
    pub fn unfix(&self, name: &str) -> Result<()> {
        let _one = self.writing.lock().unwrap();
        let p = self.file(name);
        let mut v = self.own(name)?;
        if let Some(o) = v.as_object_mut() {
            o.remove("ref_wav");
            o.remove("ref_from_candidate");
            o.remove("ref_file");
            if let Some(m) = o.remove("cast_model") {
                o.insert("model".into(), m);
            }
        }
        write_json(&p, &v)
    }

    /// Generate candidate voices from the description, one for each place asked for.
    pub fn start_candidates(
        self: &Arc<Self>,
        name: &str,
        backend: Arc<Backend>,
        model: String,
        on_change: impl Fn() + Send + Sync + 'static,
    ) {
        let one = self.writing.lock().unwrap();
        let mut v = match self.own(name) {
            Ok(v) => v,
            Err(e) => return self.refuse_candidates(name, format!("{e:#}")),
        };
        let caption = v["voice_caption"].as_str().unwrap_or_default().trim().to_string();
        let dir = self.cand_dir(name);
        if let Err(e) = std::fs::create_dir_all(&dir) {
            return self.refuse_candidates(name, e.to_string());
        }
        let places = self.busy.lock().unwrap().get(name).cloned().unwrap_or_default();
        let seeds: Vec<u64> = places.iter().map(|k| self.new_seed(name, *k)).collect();
        // What is kept of voices that are gone goes too.
        for about in ["voices", "voice_models"] {
            let mut m = v[about].as_object().cloned().unwrap_or_default();
            m.retain(|s, _| s.parse().is_ok_and(|s| self.candidate_file(name, s).is_some()));
            v[about] = Value::Object(m);
        }
        for s in &seeds {
            v["voice_models"][s.to_string()] = json!(model);
        }
        if let Err(e) = write_json(&self.file(name), &v) {
            return self.refuse_candidates(name, format!("{e:#}"));
        }
        drop(one);
        let on_change = Arc::new(on_change);
        // All at once: the server batches them, so four take about as long as one.
        for seed in seeds {
            let k = seed % 10;
            let (me, name, dir, backend, on_change) =
                (self.clone(), name.to_string(), dir.clone(), backend.clone(), on_change.clone());
            let req = Request {
                // Whatever lines the page has it read: the voice is copied from this clip, and a short one
                // leaves too little to copy.
                input: DEFAULT_SAMPLE.into(),
                style_caption: None,
                voice_caption: Some(caption.clone()),
                ref_wav: None,
                ref_sha256: None,
                model: model.clone(),
                params: json!({}),
            };
            tokio::spawn(async move {
                match backend.generate(&req, seed).await {
                    // The one that was in its place goes only once the new one is there.
                    Ok(wav) => match std::fs::write(dir.join(format!("{seed}.wav")), wav) {
                        Ok(()) => only_in_its_place(&dir, seed),
                        Err(e) => {
                            me.errors.lock().unwrap().insert(name.clone(), e.to_string());
                        }
                    },
                    Err(e) => {
                        me.errors.lock().unwrap().insert(name.clone(), format!("{e:#}"));
                    }
                }
                if let Some(n) = me.busy.lock().unwrap().get_mut(&name) {
                    n.retain(|x| *x != k);
                }
                on_change();
            });
        }
    }

    /// Marks candidates as being made, from the press on: the model may have to be fetched first.
    /// The ones held and `keep` (the one in hand) stay where they are. The voice in use is a copy of
    /// its own, so its candidate may go.
    /// False when they are being made already.
    pub fn ask_candidates(&self, name: &str, keep: Option<u64>) -> Result<bool> {
        let _one = self.writing.lock().unwrap();
        let mut v = self.own(name)?;
        if v["voice_caption"].as_str().unwrap_or_default().trim().is_empty() {
            bail!("声の特徴を入力してください");
        }
        let mut b = self.busy.lock().unwrap();
        if b.get(name).is_some_and(|n| !n.is_empty()) {
            return Ok(false);
        }
        let chosen = v["ref_from_candidate"].as_u64();
        let kept: Vec<u64> = self.candidates(name, &v).iter().filter(|c| chosen != Some(c.seed) && (c.held || keep == Some(c.seed))).map(|c| c.seed % 10).collect();
        let places: Vec<u64> = (0..CANDIDATES).filter(|k| !kept.contains(k)).collect();
        if places.is_empty() {
            bail!("4つとも保留中です。どれかの保留を解除してください");
        }
        v["drawn_from"] = v["voice_caption"].clone();
        v["drawn_model"] = json!(cast_model(&v));
        write_json(&self.file(name), &v)?;
        b.insert(name.to_string(), places);
        self.errors.lock().unwrap().remove(name);
        Ok(true)
    }

    /// The model could not be made ready: none is made, and why is told.
    pub fn refuse_candidates(&self, name: &str, why: String) {
        self.busy.lock().unwrap().remove(name);
        self.errors.lock().unwrap().insert(name.to_string(), why);
    }

    /// Rename the persona's files. The script lines are renamed by the engine.
    pub fn rename(&self, old: &str, new: &str) -> Result<()> {
        if !valid_name(new) {
            bail!("この名前は使えません（空白や / などの記号は使えません）");
        }
        if self.exists(new) {
            bail!("「{new}」という名前はすでに使われています");
        }
        if self.busy.lock().unwrap().get(old).is_some_and(|n| !n.is_empty()) {
            bail!("声の生成が終わってから変更してください");
        }
        let _one = self.writing.lock().unwrap();
        let mut v = self.own(old)?;
        if v["ref_wav"].as_str() == Some(&format!("{old}.wav")) {
            std::fs::rename(self.dir.join(format!("{old}.wav")), self.dir.join(format!("{new}.wav")))?;
            v["ref_wav"] = json!(format!("{new}.wav"));
        }
        if self.cand_dir(old).exists() {
            std::fs::rename(self.cand_dir(old), self.cand_dir(new))?;
        }
        write_json(&self.file(new), &v)?;
        std::fs::remove_file(self.file(old))?;
        Ok(())
    }

    /// A copy under a free name (`名前2`, `名前3`, …), with the fixed voice, settings, picture and colour.
    /// Candidates are not copied: they belong to the voice being looked for.
    pub fn duplicate(&self, name: &str) -> Result<String> {
        if !self.exists(name) {
            bail!("ペルソナが見つかりません");
        }
        let new = (2..)
            .map(|k| format!("{name}{k}"))
            .find(|n| !self.exists(n))
            .expect("some name is free");
        if !valid_name(&new) {
            bail!("名前が長すぎるため複製できません");
        }
        let mut v = self.own(name)?;
        if let Some(voice) = self.voice_of(&v).filter(|p| p.is_file()) {
            let to = format!("{new}.wav");
            std::fs::copy(voice, self.dir.join(&to))?;
            v["ref_wav"] = json!(to);
        }
        write_json(&self.file(&new), &v)?;
        Ok(new)
    }

    /// Put the persona's files away in `discarded/`, where they can be taken back.
    pub fn discard(&self, name: &str) -> Result<()> {
        if self.busy.lock().unwrap().get(name).is_some_and(|n| !n.is_empty()) {
            bail!("声の生成が終わってから削除してください");
        }
        let _one = self.writing.lock().unwrap();
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let to = self.dir.join("discarded").join(format!("{name}-{stamp}"));
        std::fs::create_dir_all(&to)?;
        for f in [format!("{name}.json"), format!("{name}.wav"), format!("{name}.candidates")] {
            let p = self.dir.join(&f);
            if p.exists() {
                std::fs::rename(p, to.join(f))?;
            }
        }
        Ok(())
    }

    /// Remove candidates that were not chosen.
    pub fn clear_candidates(&self, name: &str) -> Result<()> {
        let dir = self.cand_dir(name);
        if dir.exists() {
            std::fs::remove_dir_all(dir)?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_words_a_voice_is_written_with_stand_in_their_places() {
        let check = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tools/voice_words_check.mjs");
        let run = std::process::Command::new("node").arg(check).output().expect("node is needed to check the page's words");
        assert!(run.status.success(), "{}", String::from_utf8_lossy(&run.stderr));
    }

    #[test]
    fn names_that_would_break_files_or_the_script_are_refused() {
        assert!(valid_name("あいこ"));
        assert!(valid_name("あいこ（物語C）"));
        assert!(!valid_name("a/b"));
        assert!(!valid_name("あい こ"));
        assert!(!valid_name(""));
        assert!(!valid_name(".."));
    }

    #[test]
    fn a_recording_is_a_candidate_and_a_voice_changed_is_kept_in_its_place() {
        let d = std::env::temp_dir().join(format!("321cue-voice-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        let ps = Personas::new(d.clone());
        ps.create("あ").unwrap();
        assert!(ps.bring_voice("あ", b"not a wav", "x.mp3").is_err());
        let wav = |n: usize| crate::backend::wav_bytes(&vec![0; n], 24_000);
        ps.bring_voice("あ", &wav(48_000), "声.m4a").unwrap();
        let v = ps.view("あ");
        assert!(v.voice_url.is_none(), "heard first, not made the voice by itself");
        let c = &v.candidates[0];
        assert_eq!((c.seed % 10, c.held, c.file.as_deref()), (0, true, Some("声.m4a")));
        ps.fix("あ", c.seed).unwrap();
        let v = ps.view("あ");
        assert_eq!(v.voice_file.as_deref(), Some("声.m4a"));
        assert!((v.voice_seconds.unwrap() - 1.0).abs() < 0.01);
        assert!(v.candidates.is_empty());
        // One made from words takes its place: the recording goes down where that was, held.
        std::fs::write(ps.cand_dir("あ").join("42.wav"), wav(24_000)).unwrap();
        ps.fix("あ", 42).unwrap();
        let v = ps.view("あ");
        assert_eq!(v.voice_file, None);
        assert_eq!(v.candidates.len(), 1);
        let c = &v.candidates[0];
        assert_eq!((c.seed % 10, c.held, c.file.as_deref()), (2, true, Some("声.m4a")));
        assert_eq!(std::fs::read(ps.candidate_file("あ", c.seed).unwrap()).unwrap(), wav(48_000));
        // And back again: nothing is lost on the way.
        ps.fix("あ", c.seed).unwrap();
        let v = ps.view("あ");
        assert_eq!(v.voice_file.as_deref(), Some("声.m4a"));
        assert_eq!((v.candidates[0].seed % 10, v.candidates[0].file.as_deref()), (2, None));
        // Four held: no room for another; one let go gives its place.
        for _ in 0..3 {
            ps.bring_voice("あ", &wav(100), "ほか.wav").unwrap();
        }
        assert!(ps.bring_voice("あ", &wav(100), "ほか.wav").is_err());
        ps.hold("あ", ps.view("あ").candidates[2].seed, false).unwrap();
        ps.bring_voice("あ", &wav(200), "次.wav").unwrap();
        assert_eq!(ps.view("あ").candidates[2].file.as_deref(), Some("次.wav"));
        ps.unfix("あ").unwrap();
        assert!(ps.view("あ").voice_file.is_none());
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn a_persona_that_cannot_be_read_is_not_written_over_nor_comes_back() {
        let d = std::env::temp_dir().join(format!("321cue-own-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        let ps = Personas::new(d.clone());
        std::fs::write(d.join("あ.json"), "{ \"voice_caption\": \"低い声\"").unwrap();
        assert!(ps.update("あ", Some("高い声".into()), None, None, None, None).is_err());
        ps.fill_models("甲");
        assert_eq!(std::fs::read_to_string(d.join("あ.json")).unwrap(), "{ \"voice_caption\": \"低い声\"");
        assert!(ps.update("いない人", Some("声".into()), None, None, None, None).is_err());
        assert!(!d.join("いない人.json").exists());
        assert_eq!(in_url("C#の人?100%"), "C%23の人%3F100%25");
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn a_voice_keeps_its_model_and_the_two_change_together() {
        let d = std::env::temp_dir().join(format!("321cue-voice-model-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        let ps = Personas::new(d.clone());
        let model = |m: &str| ps.update("あ", None, None, Some(m.into()), None, None).unwrap();
        let wav = |n: usize| crate::backend::wav_bytes(&vec![0; n], 24_000);
        ps.create("あ").unwrap();
        model("甲");
        // One left by a version that kept no model of its own is the persona's of then.
        std::fs::create_dir_all(ps.cand_dir("あ")).unwrap();
        std::fs::write(ps.cand_dir("あ").join("10.wav"), wav(100)).unwrap();
        model("乙");
        assert_eq!(ps.view("あ").candidates[0].model.as_deref(), Some("甲"));
        ps.fix("あ", 10).unwrap();
        assert_eq!(ps.view("あ").model.as_deref(), Some("甲"), "the voice brings its model");
        // With a voice there, another model is for what is made next, not for the voice.
        model("乙");
        let v = ps.view("あ");
        assert_eq!((v.model.as_deref(), v.cast_model.as_deref()), (Some("甲"), Some("乙")));
        ps.bring_voice("あ", &wav(200), "声.wav").unwrap();
        let c = ps.view("あ").candidates[0].clone();
        assert_eq!(c.model.as_deref(), Some("乙"));
        assert_eq!(ps.candidate_voice("あ", c.seed).unwrap().1.as_deref(), Some("乙"));
        ps.fix("あ", c.seed).unwrap();
        let v = ps.view("あ");
        assert_eq!((v.model.as_deref(), v.cast_model.as_deref()), (Some("乙"), Some("乙")));
        // The voice so far goes down with its own model, and comes back with it.
        assert_eq!(v.candidates[0].model.as_deref(), Some("甲"));
        ps.fix("あ", v.candidates[0].seed).unwrap();
        assert_eq!(ps.view("あ").model.as_deref(), Some("甲"));
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn fixing_a_candidate_sets_the_reference() {
        let dir = std::env::temp_dir().join(format!("321cue-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let p = Personas::new(dir.clone());
        p.create("あいこ").unwrap();
        p.update("あいこ", None, None, Some("v5-Small".into()), None, None).unwrap();
        std::fs::create_dir_all(p.cand_dir("あいこ")).unwrap();
        std::fs::write(p.cand_dir("あいこ").join("7.wav"), b"RIFF").unwrap();
        p.fix("あいこ", 7).unwrap();
        assert!(p.view("あいこ").voice_url.unwrap().starts_with("/personas/あいこ.wav?v="));
        assert!(dir.join("あいこ.wav").exists());
        let id = p.add_image("png", b"PNG").unwrap();
        p.set_image("あいこ", &id).unwrap();
        assert!(p.view("あいこ").image_url.unwrap().starts_with("/personas/images/"));
        p.update("あいこ", None, None, None, Some(json!({"speed": 1.2})), None).unwrap();
        assert_eq!(p.view("あいこ").params["speed"], 1.2);
        p.update("あいこ", None, None, None, Some(json!({"speed": null})), None).unwrap();
        assert!(p.view("あいこ").params.get("speed").is_none());
        p.rename("あいこ", "愛子").unwrap();
        assert_eq!(p.view("愛子").image.as_deref(), Some(id.as_str()));
        assert_eq!(p.view("愛子").model.as_deref(), Some("v5-Small"));
        p.rename("愛子", "あいこ").unwrap();
        assert_eq!(p.duplicate("あいこ").unwrap(), "あいこ2");
        assert!(dir.join("あいこ2.wav").exists());
        assert_eq!(p.view("あいこ2").image.as_deref(), Some(id.as_str()));
        assert_eq!(p.view("あいこ2").model.as_deref(), Some("v5-Small"));
        assert_eq!(p.duplicate("あいこ").unwrap(), "あいこ3");
        // One with no model is given one, once; one that has its own keeps it.
        p.create("新人").unwrap();
        p.fill_models("内蔵");
        p.fill_models("別");
        assert_eq!(p.view("新人").model.as_deref(), Some("内蔵"));
        assert_eq!(p.view("あいこ").model.as_deref(), Some("v5-Small"));
        // Taken away, it leaves every persona that wore it.
        p.remove_image(&id).unwrap();
        assert!(p.view("あいこ").image.is_none() && p.view("あいこ2").image.is_none());
        assert!(p.remove_image("faces/boy.svg").is_err());
        p.unfix("あいこ").unwrap();
        assert_eq!(p.view("あいこ").voice_url, None);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn held_candidates_stay_and_the_voice_in_use_holds_no_place_when_the_others_are_drawn_again() {
        let dir = std::env::temp_dir().join(format!("321cue-hold-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let p = Personas::new(dir.clone());
        p.create("あ").unwrap();
        assert!(p.ask_candidates("あ", None).is_err(), "no description yet");
        p.update("あ", Some("若い女性の声".into()), None, None, None, None).unwrap();
        std::fs::create_dir_all(p.cand_dir("あ")).unwrap();
        for seed in [10, 11, 12, 13] {
            std::fs::write(p.cand_dir("あ").join(format!("{seed}.wav")), format!("RIFF{seed}")).unwrap();
        }
        p.hold("あ", 11, true).unwrap();
        p.fix("あ", 13).unwrap();
        assert!(p.hold("あ", 99, true).is_err());
        assert!(p.ask_candidates("あ", None).unwrap());
        assert_eq!(p.view("あ").making, [0, 2, 3]);
        p.update("あ", Some("低い声".into()), None, None, None, None).unwrap();
        assert_eq!(p.view("あ").drawn_from.as_deref(), Some("若い女性の声"));
        assert!(!p.ask_candidates("あ", None).unwrap(), "being made already");
        p.refuse_candidates("あ", "止めた".into());
        // The held one keeps its place though a newer one is there.
        std::fs::write(p.cand_dir("あ").join("21.wav"), b"RIFF").unwrap();
        assert_eq!(p.view("あ").candidates.iter().map(|c| (c.seed, c.held)).collect::<Vec<_>>(), [(10, false), (11, true), (12, false)]);
        p.hold("あ", 10, true).unwrap();
        p.hold("あ", 12, true).unwrap();
        assert!(p.ask_candidates("あ", None).unwrap());
        assert_eq!(p.view("あ").making, [3], "the voice in use left its place");
        p.refuse_candidates("あ", "止めた".into());
        std::fs::write(p.cand_dir("あ").join("23.wav"), b"RIFF").unwrap();
        p.hold("あ", 23, true).unwrap();
        assert!(p.ask_candidates("あ", None).is_err(), "nothing left to draw");
        p.hold("あ", 11, false).unwrap();
        assert!(p.ask_candidates("あ", None).unwrap());
        assert_eq!(p.view("あ").making, [1]);
        p.refuse_candidates("あ", "止めた".into());
        // The one in hand stays too.
        p.hold("あ", 10, false).unwrap();
        assert!(p.ask_candidates("あ", Some(21)).unwrap());
        assert_eq!(p.view("あ").making, [0]);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn pictures_are_shared_and_old_ones_move_in() {
        let dir = std::env::temp_dir().join(format!("321cue-images-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("あ.json"), r#"{"image": "あ.png"}"#).unwrap();
        std::fs::write(dir.join("あ.png"), b"PNG").unwrap();
        let p = Personas::new(dir.clone());
        assert_eq!(p.view("あ").image.as_deref(), Some("images/あ.png"));
        assert!(!dir.join("あ.png").exists());
        assert_eq!(p.images().iter().filter(|i| i.builtin).count(), FACES.len());
        assert_eq!(p.images().last().unwrap().id, "images/あ.png");
        p.set_image("あ", "faces/girl.svg").unwrap();
        assert_eq!(p.view("あ").image_url.as_deref(), Some("/faces/girl.svg"));
        assert!(p.set_image("あ", "images/../あ.json").is_err());
        assert!(p.set_image("あ", "faces/none.svg").is_err());
        p.set_color("あ", 3).unwrap();
        assert_eq!(p.view("あ").color, Some(3));
        assert!(p.set_color("あ", COLORS).is_err());
        std::fs::remove_dir_all(dir).unwrap();
    }
}
