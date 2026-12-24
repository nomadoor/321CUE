//! Backends turn one request + seed into one wav.

use anyhow::{Context, Result, bail};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::PathBuf;
use serde_json::{Value, json};
use std::time::Duration;

/// Everything that decides how a take sounds, except the seed.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Request {
    pub input: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub style_caption: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub voice_caption: Option<String>,
    /// Path the backend reads the reference voice from.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ref_wav: Option<String>,
    /// Content hash of the reference voice, so a replaced file changes the key.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ref_sha256: Option<String>,
    /// The model, by the name the backend shows (`Health::models`): the persona's, or the
    /// loaded one when the persona chose none. The server is not told it; it is part of the key.
    pub model: String,
    pub params: Value,
}

#[derive(Debug, Clone, Serialize)]
pub struct Health {
    /// The voice software, by the name shown to people.
    pub software: &'static str,
    pub ok: bool,
    pub model: Option<String>,
    pub detail: String,
    /// It is being fetched or loaded now: `detail` says how far.
    pub preparing: bool,
    /// Models the backend offers, by the name shown to people. The first is the default:
    /// the model of a persona that chose none.
    pub models: Vec<String>,
    /// The model the server holds now, by the same name. None while it is down.
    pub loaded: Option<String>,
    /// Whether 321CUE can start the server with another model (its commands are set).
    pub switchable: bool,
    /// What each offered model takes, so a persona's page shows its own model's.
    pub by_model: BTreeMap<String, ModelInfo>,
    /// Which ways of giving a voice the loaded model takes.
    pub inputs: Inputs,
    /// Numbers a persona can set for this model, shown as sliders.
    pub params: Vec<Param>,
    /// Each voice software at hand, the models it offers (in `models`' order) and whether it
    /// can make a voice now (it answers, or 321CUE can start it): a persona's model is chosen among them, and with it the software that makes
    /// its voice.
    pub groups: Vec<(String, Vec<String>, bool)>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ModelInfo {
    pub inputs: Inputs,
    pub params: Vec<Param>,
}

/// One number the model takes, with its range.
#[derive(Debug, Clone, Serialize)]
pub struct Param {
    pub key: &'static str,
    pub label: &'static str,
    pub min: f64,
    pub max: f64,
    pub step: f64,
    pub default: f64,
}

/// How slow and how fast a line can be spoken, times the usual. Irodori leaves the end of a line
/// out when it is faster (5 lines of 24 at 1.3, most at 1.6), and adds sounds of its own when slower.
pub const SPEED: (f64, f64) = (0.7, 1.2);

/// What Irodori-TTS-Server takes per request (its README, "Common irodori options", and `speed`).
/// The MeanFlow release and DeNA's distilled ones (`…-PDD-4step`, run by tools/irodori_server.py)
/// sample in a few fixed steps with the guidance in their weights: steps and scales do nothing.
pub fn irodori_params(checkpoint: &str) -> Vec<Param> {
    let c = checkpoint.to_ascii_lowercase();
    let few = c.contains("-mf") || c.contains("-pdd-");
    let mut v = vec![Param { key: "speed", label: "話す速さ", min: SPEED.0, max: SPEED.1, step: 0.05, default: 1.0 }];
    if !few {
        v.extend([
            Param { key: "cfg_scale_speaker", label: "元の声への忠実度", min: 1.0, max: 10.0, step: 0.5, default: 5.0 },
            Param { key: "cfg_scale_tag", label: "演技タグへの忠実度", min: 1.0, max: 10.0, step: 0.5, default: 5.0 },
            Param { key: "cfg_scale_text", label: "セリフへの忠実度", min: 1.0, max: 10.0, step: 0.5, default: 3.0 },
            Param { key: "num_steps", label: "生成のステップ数", min: 10.0, max: 80.0, step: 1.0, default: 40.0 },
        ]);
    }
    v
}

/// The four ways a persona's voice can be given. A backend says which its model takes;
/// the persona page greys out the rest.
#[derive(Debug, Clone, Copy, Serialize, Default)]
pub struct Inputs {
    pub reference: bool,
    pub voice_caption: bool,
    pub speaker_embedding: bool,
    pub preset_voice: bool,
}

/// Irodori v5: a reference voice, or a Voice caption. The MeanFlow release takes no Voice caption.
/// Speaker embeddings and preset voices exist on the server but 321CUE does not send them yet.
pub fn irodori_inputs(checkpoint: &str) -> Inputs {
    let mf = checkpoint.to_ascii_lowercase().contains("-mf");
    Inputs { reference: true, voice_caption: !mf, speaker_embedding: false, preset_voice: false }
}

/// The name a checkpoint is shown and keyed by: its last part (`Aratako/Irodori-TTS-v5-Small`
/// is `Irodori-TTS-v5-Small`).
pub fn label_of(checkpoint: &str) -> String {
    checkpoint.rsplit('/').next().unwrap_or(checkpoint).to_string()
}

/// How 321CUE starts and stops Irodori-TTS-Server to change its model. The server holds one
/// model, fixed when it starts, so a persona of another model needs the server started again.
/// 321CUE runs these commands and knows nothing else of how they work (a queue for the GPU,
/// for instance, belongs in the command). Kept in settings.json as `irodori_server`.
#[derive(Debug, Clone, Deserialize)]
pub struct ServerCommands {
    /// Hugging Face checkpoints the server can be started with. The first is the default.
    pub models: Vec<String>,
    /// Shell command that starts the server; `{checkpoint}` becomes the checkpoint.
    pub start: String,
    /// Shell command that stops the running server. Without it, only a server this 321CUE
    /// started can be stopped.
    #[serde(default)]
    pub stop: Option<String>,
    /// Where what the commands print goes.
    #[serde(skip)]
    pub log: PathBuf,
}

pub struct Server {
    cmds: ServerCommands,
    /// One change of model at a time.
    lock: tokio::sync::Mutex<()>,
    /// The model being started, for the status line.
    starting: std::sync::Mutex<Option<String>>,
    /// The server this 321CUE started, while it runs.
    child: std::sync::Mutex<Option<tokio::process::Child>>,
}

/// Why a take was not made. Down: the server did not answer, so the take waits and is sent
/// again once it does. Unsupported: the server refused what was sent (a voice or a setting the
/// model does not take), so sending it again gives the same. Failed: the server took it and
/// broke making it.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(tag = "kind", content = "detail", rename_all = "snake_case")]
pub enum GenError {
    BackendDown(String),
    UnsupportedInput(String),
    GenerationFailed(String),
}

impl std::fmt::Display for GenError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            GenError::BackendDown(d) => write!(f, "音声エンジンが応答しません（{d}）"),
            GenError::UnsupportedInput(d) => write!(f, "このモデルでは使えない入力です（{d}）"),
            GenError::GenerationFailed(d) => write!(f, "声を生成できませんでした（{d}）"),
        }
    }
}

impl std::error::Error for GenError {}

/// The fake voice offers two models, so switching can be tried without a GPU.
pub const MOCK_MODELS: [&str; 2] = ["偽の声", "偽の声2"];

pub enum Backend {
    Irodori { url: String, client: reqwest::Client, server: Option<Server> },
    /// speech.cpp, fetched and run by 321CUE.
    Speech(crate::speech::Speech),
    Mock { loaded: std::sync::Mutex<String> },
    /// Several at hand at once: each model is made by the one that offers it, so a persona's
    /// model chooses its software too. The first is the default (a persona is given its model).
    Many { parts: Vec<Backend>, active: std::sync::Mutex<usize>, offered: std::sync::Mutex<Vec<Vec<String>>> },
}

impl Backend {
    pub fn irodori(url: &str, cmds: Option<ServerCommands>) -> Self {
        let mut client = reqwest::Client::builder().timeout(Duration::from_secs(600));
        // On this computer: not by way of a proxy set for the web, which would read the lines.
        if crate::is_here(url) {
            client = client.no_proxy();
        }
        // It answers itself, and sends nothing of the script on to another.
        client = client.redirect(reqwest::redirect::Policy::none());
        let client = client.build().expect("http client");
        let server = cmds.filter(|c| !c.models.is_empty() && !c.start.trim().is_empty()).map(|cmds| Server {
            cmds,
            lock: tokio::sync::Mutex::new(()),
            starting: std::sync::Mutex::new(None),
            child: std::sync::Mutex::new(None),
        });
        Backend::Irodori { url: url.trim_end_matches('/').to_string(), client, server }
    }

    pub fn many(parts: Vec<Backend>) -> Self {
        let n = parts.len();
        Backend::Many { parts, active: std::sync::Mutex::new(0), offered: std::sync::Mutex::new(vec![vec![]; n]) }
    }

    /// The part that makes `model`: the first offering it (as last told by its health), else
    /// the one in use.
    fn part_for(&self, model: &str) -> Option<&Backend> {
        let Backend::Many { parts, active, offered } = self else { return None };
        let offered = offered.lock().unwrap();
        let i = offered.iter().position(|m| m.iter().any(|x| x == model)).unwrap_or(*active.lock().unwrap());
        parts.get(i)
    }

    /// Which voice software makes `model`, by kind (speech, irodori, mock).
    pub fn kind_of(&self, model: &str) -> Value {
        match self.part_for(model) {
            Some(p) => p.describe()["kind"].clone(),
            None => self.describe()["kind"].clone(),
        }
    }

    /// Where Irodori-TTS-Server is reached, if it is at hand.
    pub fn irodori_url(&self) -> Option<String> {
        match self {
            Backend::Irodori { url, .. } => Some(url.clone()),
            Backend::Many { parts, .. } => parts.iter().find_map(|p| p.irodori_url()),
            _ => None,
        }
    }

    pub fn mock() -> Self {
        Backend::Mock { loaded: std::sync::Mutex::new(MOCK_MODELS[0].into()) }
    }

    /// For the settings page: which voice software, where, and the models it can switch to.
    pub fn describe(&self) -> Value {
        match self {
            Backend::Mock { .. } => serde_json::json!({ "kind": "mock", "models": MOCK_MODELS }),
            // The default's own description, and every part's.
            Backend::Many { parts, .. } => {
                let mut d = parts[0].describe();
                d["parts"] = Value::Array(parts.iter().map(|p| p.describe()).collect());
                d
            }
            Backend::Speech(_) => serde_json::json!({
                "kind": "speech",
                "version": crate::speech::VERSION,
                "models": crate::speech::MODELS.iter().map(|m| m.name).collect::<Vec<_>>(),
            }),
            Backend::Irodori { url, server, .. } => serde_json::json!({
                "kind": "irodori",
                "url": url,
                "models": server.as_ref().map(|s| s.cmds.models.clone()).unwrap_or_default(),
                "start": server.as_ref().map(|s| s.cmds.start.clone()),
                "stop": server.as_ref().and_then(|s| s.cmds.stop.clone()),
            }),
        }
    }

    /// What the server answers on /health, or None if it does not.
    ///
    /// While Irodori-TTS-Server is making a voice, its /health can take many seconds to answer
    /// (measured: up to 15 s on a busy GPU). A server that is slow to answer is busy, not down: its
    /// last answer stands for up to two minutes, so the lines are not shown as failed and their
    /// takes do not vanish every time it is at work. A server that refuses the connection is down.
    async fn probe(url: &str, client: &reqwest::Client) -> Option<Value> {
        static LAST: std::sync::Mutex<Option<(String, std::time::Instant, Value)>> = std::sync::Mutex::new(None);
        let got = async {
            let r = client.get(format!("{url}/health")).timeout(Duration::from_secs(5)).send().await?;
            r.json::<Value>().await
        }
        .await;
        match got {
            Ok(v) => {
                *LAST.lock().unwrap() = Some((url.to_string(), std::time::Instant::now(), v.clone()));
                Some(v)
            }
            Err(e) if e.is_timeout() => {
                let last = LAST.lock().unwrap();
                last.as_ref().filter(|(u, at, _)| u == url && at.elapsed() < Duration::from_secs(120)).map(|(_, _, v)| v.clone())
            }
            Err(_) => {
                *LAST.lock().unwrap() = None;
                None
            }
        }
    }

    /// Make the server hold `label`: stop the one running and start it with that model.
    /// Returns at once if it holds it already.
    pub async fn switch(&self, label: &str) -> Result<()> {
        match self {
            Backend::Mock { loaded } => {
                if !MOCK_MODELS.contains(&label) {
                    bail!("偽の声に {label} はない");
                }
                if *loaded.lock().unwrap() != label {
                    tokio::time::sleep(Duration::from_millis(800)).await;
                    *loaded.lock().unwrap() = label.to_string();
                }
                Ok(())
            }
            Backend::Speech(s) => s.switch(label).await,
            Backend::Many { parts, active, offered } => {
                let i = offered.lock().unwrap().iter().position(|m| m.iter().any(|x| x == label));
                let Some(i) = i else { bail!("{label} は、どの音声エンジンにもありません") };
                Box::pin(parts[i].switch(label)).await?;
                *active.lock().unwrap() = i;
                Ok(())
            }
            Backend::Irodori { url, client, server } => {
                let Some(s) = server else {
                    // Nothing to start, but the model it holds is there to be used.
                    let now = Self::probe(url, client).await;
                    if now.is_none() {
                        bail!("外部サーバー（{url}）に接続できません");
                    }
                    if now.as_ref().and_then(|v| v["model"]["hf_checkpoint"].as_str()).map(label_of).as_deref() == Some(label) {
                        return Ok(());
                    }
                    bail!("Irodori-TTS-Server では、起動時に指定したモデルしか使えません。設定に起動コマンドを書くと、321CUE がモデルを切り替えます");
                };
                let _one = s.lock.lock().await;
                let checkpoint = s
                    .cmds
                    .models
                    .iter()
                    .find(|c| label_of(c) == label)
                    .with_context(|| format!("{label} は設定のモデルにありません"))?
                    .clone();
                let now = Self::probe(url, client).await;
                if now.as_ref().and_then(|v| v["model"]["hf_checkpoint"].as_str()).map(label_of).as_deref() == Some(label) {
                    return Ok(());
                }
                *s.starting.lock().unwrap() = Some(label.to_string());
                let r = s.restart(url, client, now.is_some(), &checkpoint, label).await;
                *s.starting.lock().unwrap() = None;
                r
            }
        }
    }

    pub async fn health(&self) -> Health {
        let info = |name: &str| ModelInfo { inputs: irodori_inputs(name), params: irodori_params(name) };
        match self {
            // The one in use speaks for what is loaded; the models are all of theirs, the
            // default's first.
            Backend::Many { parts, active, offered } => {
                let mut all = Vec::new();
                for p in parts {
                    all.push(Box::pin(p.health()).await);
                }
                // A software that does not answer keeps the models it offered last, so a persona's
                // model stays its own (and waits) instead of passing to another software.
                let known = {
                    let mut o = offered.lock().unwrap();
                    o.resize(all.len(), Vec::new());
                    for (k, x) in all.iter().enumerate() {
                        if !x.models.is_empty() {
                            o[k] = x.models.clone();
                        }
                    }
                    o.clone()
                };
                // The one used last, unless it went away: then the built-in one speaks.
                let i = Some(*active.lock().unwrap()).filter(|&i| all[i].ok || all[i].switchable).unwrap_or(0);
                let mut h = all[i].clone();
                h.models = known.iter().flatten().cloned().fold(Vec::new(), |mut v, m| {
                    if !v.contains(&m) {
                        v.push(m);
                    }
                    v
                });
                h.by_model = all.iter().rev().flat_map(|x| x.by_model.clone()).collect();
                h.switchable = all.iter().any(|x| x.switchable);
                // What is being made ready is told, whichever was in use.
                if let Some(x) = all.iter().find(|x| x.preparing) {
                    (h.preparing, h.detail) = (true, x.detail.clone());
                }
                h.groups = all.iter().zip(&known).map(|(x, m)| (x.software.to_string(), m.clone(), x.ok || x.switchable)).collect();
                h
            }
            Backend::Mock { loaded } => {
                let loaded = loaded.lock().unwrap().clone();
                let mock = ModelInfo { inputs: Inputs { reference: true, voice_caption: true, ..Default::default() }, params: irodori_params("mock") };
                Health {
                    software: "偽の声",
                    ok: true,
                    model: Some("mock".into()),
                    detail: loaded.clone(),
                    preparing: false,
                    models: MOCK_MODELS.iter().map(|m| m.to_string()).collect(),
                    loaded: Some(loaded),
                    switchable: true,
                    by_model: MOCK_MODELS.iter().map(|m| (m.to_string(), mock.clone())).collect(),
                    inputs: mock.inputs,
                    params: mock.params,
                    groups: vec![],
                }
            }
            Backend::Speech(s) => {
                use crate::speech::{MODELS, info};
                let by_model: BTreeMap<String, ModelInfo> = MODELS.iter().map(|m| (m.name.to_string(), info(m))).collect();
                let models = MODELS.iter().map(|m| m.name.to_string()).collect();
                match s.current() {
                    Some(w) => {
                        let mi = info(w.model);
                        Health {
                            software: "speech.cpp",
                            ok: true,
                            model: Some(w.model.name.into()),
                            detail: s.status(),
                        preparing: s.preparing(),
                            models,
                            loaded: Some(w.model.name.into()),
                            switchable: true,
                            by_model,
                            inputs: mi.inputs,
                            params: mi.params,
                            groups: vec![],
                        }
                    }
                    None => Health {
                        software: "speech.cpp",
                        ok: false,
                        model: None,
                        detail: s.status(),
                        preparing: s.preparing(),
                        models,
                        loaded: None,
                        switchable: crate::speech::Speech::supported(),
                        by_model,
                        inputs: Inputs::default(),
                        params: vec![],
                        groups: vec![],
                    },
                }
            }
            Backend::Irodori { url, client, server } => {
                let starting = server.as_ref().and_then(|s| s.starting.lock().unwrap().clone());
                // Offered: the models the server can be started with, or else the one it holds.
                let mut offered: Vec<String> = server.as_ref().map(|s| s.cmds.models.clone()).unwrap_or_default();
                match Self::probe(url, client).await {
                    None => Health {
                        software: "Irodori-TTS-Server",
                        ok: false,
                        model: None,
                        preparing: starting.is_some(),
                        detail: match &starting {
                            Some(l) => format!("{l} で外部サーバーを起動しています（GPU の順番待ちの場合もあります）"),
                            None if server.is_some() => "外部サーバーは停止しています。生成するときに起動します".into(),
                            None => format!("外部サーバー（{url}）に接続できません"),
                        },
                        models: offered.iter().map(|c| label_of(c)).collect(),
                        loaded: None,
                        switchable: server.is_some(),
                        by_model: offered.iter().map(|c| (label_of(c), info(c))).collect(),
                        inputs: Inputs::default(),
                        params: vec![],
                        groups: vec![],
                    },
                    Some(v) => {
                        let rt = &v["runtime"];
                        let model = rt["checkpoint"]
                            .as_str()
                            .or(v["model"]["hf_checkpoint"].as_str())
                            .map(String::from);
                        let loaded = rt["loaded"].as_bool().unwrap_or(false);
                        let loading = rt["loading"].as_bool().unwrap_or(false);
                        let name = v["model"]["hf_checkpoint"].as_str().unwrap_or("?").to_string();
                        let detail = if let Some(l) = &starting {
                            format!("{l} に切り替えています")
                        } else if loaded {
                            format!("{name} 読み込み済み")
                        } else if loading {
                            format!("{name} 読み込み中")
                        } else {
                            format!("{name} 未読み込み（最初の生成時に読み込みます）")
                        };
                        if offered.is_empty() {
                            offered.push(name.clone());
                        }
                        Health {
                            software: "Irodori-TTS-Server",
                            ok: true,
                            model,
                            preparing: starting.is_some(),
                            detail,
                            models: offered.iter().map(|c| label_of(c)).collect(),
                            loaded: Some(label_of(&name)),
                            switchable: server.is_some(),
                            by_model: offered.iter().map(|c| (label_of(c), info(c))).collect(),
                            inputs: irodori_inputs(&name),
                            params: irodori_params(&name),
                            groups: vec![],
                        }
                    }
                }
            }
        }
    }

    pub async fn generate(&self, req: &Request, seed: u64) -> Result<Vec<u8>, GenError> {
        match self {
            Backend::Mock { .. } => {
                // A line that asks for it fails, so failure can be tried without a GPU.
                if req.input.contains("＃失敗") {
                    return Err(GenError::GenerationFailed("偽の声が失敗した".into()));
                }
                if req.input.contains("＃不可") {
                    return Err(GenError::UnsupportedInput("偽の声が受け付けない".into()));
                }
                Ok(mock_wav(&req.input, seed).await)
            }
            Backend::Many { .. } => match self.part_for(&req.model) {
                Some(p) => Box::pin(p.generate(req, seed)).await,
                None => Err(GenError::BackendDown("音声エンジンがありません".into())),
            },
            Backend::Speech(s) => match s.current() {
                Some(w) => w.generate(req, seed).await,
                None => Err(GenError::BackendDown("speech.cpp が動いていません".into())),
            },
            Backend::Irodori { url, client, .. } => {
                let mut irodori = json!({ "seed": seed, "chunking_enabled": false });
                let o = irodori.as_object_mut().unwrap();
                if let Some(s) = &req.style_caption {
                    o.insert("style_caption".into(), json!(s));
                }
                if let Some(s) = &req.voice_caption {
                    o.insert("voice_caption".into(), json!(s));
                }
                if let Some(s) = &req.ref_wav {
                    o.insert("ref_wav".into(), json!(s));
                }
                let mut speed = None;
                if let Some(p) = req.params.as_object() {
                    for (k, v) in p {
                        // `speed` is an OpenAI field, outside the irodori options.
                        if k == "speed" { speed = Some(v.clone()); } else { o.insert(k.clone(), v.clone()); }
                    }
                }
                let voice = if req.ref_wav.is_some() { json!(null) } else { json!("none") };
                let mut body = json!({
                    "model": "irodori-tts",
                    "input": req.input,
                    "response_format": "wav",
                    "irodori": irodori,
                });
                if !voice.is_null() {
                    body["voice"] = voice;
                }
                if let Some(v) = speed {
                    body["speed"] = v;
                }
                let resp = match client.post(format!("{url}/v1/audio/speech")).json(&body).send().await {
                    Ok(r) => r,
                    // Ten minutes with no answer: the server took it and did not finish.
                    Err(e) if e.is_timeout() => return Err(GenError::GenerationFailed("10分待っても応答がありません".into())),
                    Err(e) => return Err(GenError::BackendDown(e.to_string())),
                };
                let status = resp.status();
                let bytes = resp.bytes().await.map_err(|e| GenError::BackendDown(e.to_string()))?;
                let said = || format!("{status}: {}", String::from_utf8_lossy(&bytes).chars().take(300).collect::<String>());
                if status.is_client_error() {
                    return Err(GenError::UnsupportedInput(said()));
                }
                if !status.is_success() {
                    return Err(GenError::GenerationFailed(said()));
                }
                Ok(bytes.to_vec())
            }
        }
    }
}

impl Backend {
    /// 321CUE is ending: a server it started goes too. (The built-in worker ends when its child is dropped.)
    pub async fn end(&self) {
        let parts = if let Backend::Many { parts, .. } = self { parts.as_slice() } else { std::slice::from_ref(self) };
        for p in parts {
            if let Backend::Irodori { server: Some(s), .. } = p {
                let mine = s.child.lock().unwrap().take();
                if let Some(c) = mine {
                    end_tree(&c).await;
                }
            }
        }
    }
}

impl Server {
    async fn restart(&self, url: &str, client: &reqwest::Client, running: bool, checkpoint: &str, label: &str) -> Result<()> {
        let mine = self.child.lock().unwrap().take();
        if running {
            if let Some(stop) = &self.cmds.stop {
                let out = tokio::time::timeout(Duration::from_secs(60), shell(stop, &self.cmds.log).status()).await;
                if !matches!(out, Ok(Ok(_))) {
                    bail!("停止コマンドが終了しません: {stop}");
                }
            } else if let Some(c) = &mine {
                end_tree(c).await;
            } else {
                bail!("動作中の Irodori-TTS-Server は 321CUE が起動したものではなく、停止コマンドも設定にないため、{label} に切り替えられません");
            }
            let t0 = std::time::Instant::now();
            while Backend::probe(url, client).await.is_some() {
                if t0.elapsed() > Duration::from_secs(60) {
                    bail!("Irodori-TTS-Server が停止しないため、{label} に切り替えられません");
                }
                tokio::time::sleep(Duration::from_millis(500)).await;
            }
        }
        if let Some(mut c) = mine {
            let _ = c.kill().await;
        }
        let cmd = self.cmds.start.replace("{checkpoint}", checkpoint);
        // Only what this start prints is told back when it fails.
        let mark = std::fs::metadata(&self.cmds.log).map(|m| m.len()).unwrap_or(0);
        let mut child = shell(&cmd, &self.cmds.log).spawn().with_context(|| format!("起動コマンドを実行できません: {cmd}"))?;
        // No time limit while the command runs: it may be waiting its turn for the GPU.
        let mut ended: Option<std::time::Instant> = None;
        loop {
            tokio::time::sleep(Duration::from_secs(1)).await;
            if let Some(v) = Backend::probe(url, client).await {
                let up = v["model"]["hf_checkpoint"].as_str().map(label_of).unwrap_or_default();
                if up != label {
                    bail!("起動した Irodori-TTS-Server のモデルが {label} ではなく {up} です。起動コマンドで {{checkpoint}} を使っているか確認してください");
                }
                if ended.is_none() {
                    *self.child.lock().unwrap() = Some(child);
                }
                return Ok(());
            }
            if ended.is_none() {
                if let Some(status) = child.try_wait()? {
                    if !status.success() {
                        bail!("{label} のサーバーを起動できませんでした（{status}）。{}", log_tail(&self.cmds.log, mark));
                    }
                    // The command handed the server to something else.
                    ended = Some(std::time::Instant::now());
                }
            }
            if ended.is_some_and(|t| t.elapsed() > Duration::from_secs(60)) {
                bail!("{label} の起動コマンドは終了しましたが、サーバーが応答しません。{}", log_tail(&self.cmds.log, mark));
            }
        }
    }
}

async fn end_tree(c: &tokio::process::Child) {
    let Some(pid) = c.id() else { return };
    // On Windows the shell's own children do not end with it: the whole tree is ended.
    let (exe, args) = if cfg!(windows) { ("taskkill", ["/T", "/F", "/PID"].as_slice()) } else { ("kill", ["-TERM"].as_slice()) };
    let _ = crate::desktop::quiet(&mut tokio::process::Command::new(exe)).args(args).arg(pid.to_string()).status().await;
}

fn shell(cmd: &str, log: &std::path::Path) -> tokio::process::Command {
    #[cfg(windows)]
    let mut c = {
        // As typed: cmd has its own quoting, which the usual escaping would break.
        let mut c = tokio::process::Command::new("cmd");
        c.raw_arg("/S /C \"").raw_arg(cmd).raw_arg("\"");
        c
    };
    #[cfg(not(windows))]
    let mut c = {
        let mut c = tokio::process::Command::new("sh");
        c.arg("-c").arg(cmd);
        c
    };
    crate::desktop::quiet(&mut c).stdin(std::process::Stdio::null());
    let file = |p: &std::path::Path| std::fs::OpenOptions::new().create(true).append(true).open(p).ok();
    match (file(log), file(log)) {
        (Some(a), Some(b)) => {
            c.stdout(a).stderr(b);
        }
        _ => {
            c.stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null());
        }
    }
    c
}

/// The last lines the commands printed, to say why starting failed.
fn log_tail(log: &std::path::Path, from: u64) -> String {
    let bytes = std::fs::read(log).unwrap_or_default();
    let text = String::from_utf8_lossy(bytes.get(from as usize..).unwrap_or_default()).into_owned();
    let lines: Vec<&str> = text.lines().rev().take(3).collect::<Vec<_>>().into_iter().rev().collect();
    if lines.is_empty() { String::new() } else { format!("最後の出力: {}（{}）", lines.join(" / "), log.display()) }
}

/// A soft tone as long as the line would roughly take, after a short wait.
async fn mock_wav(text: &str, seed: u64) -> Vec<u8> {
    let chars = text.chars().count().max(1) as f32;
    tokio::time::sleep(Duration::from_millis(400 + (seed % 5) * 150)).await;
    let rate = 24_000u32;
    let secs = 0.4 + chars * 0.11;
    let n = (secs * rate as f32) as usize;
    let freq = 220.0 + (seed % 7) as f32 * 40.0;
    let mut pcm = Vec::with_capacity(n * 2);
    for i in 0..n {
        let t = i as f32 / rate as f32;
        let env = (t * 20.0).min(1.0) * ((secs - t) * 20.0).clamp(0.0, 1.0);
        let v = (t * freq * std::f32::consts::TAU).sin() * 0.15 * env;
        pcm.extend_from_slice(&((v * i16::MAX as f32) as i16).to_le_bytes());
    }
    wav_bytes(&pcm, rate)
}

pub fn wav_bytes(pcm: &[u8], rate: u32) -> Vec<u8> {
    let mut w = Vec::with_capacity(44 + pcm.len());
    w.extend_from_slice(b"RIFF");
    w.extend_from_slice(&(36 + pcm.len() as u32).to_le_bytes());
    w.extend_from_slice(b"WAVEfmt ");
    w.extend_from_slice(&16u32.to_le_bytes());
    w.extend_from_slice(&1u16.to_le_bytes());
    w.extend_from_slice(&1u16.to_le_bytes());
    w.extend_from_slice(&rate.to_le_bytes());
    w.extend_from_slice(&(rate * 2).to_le_bytes());
    w.extend_from_slice(&2u16.to_le_bytes());
    w.extend_from_slice(&16u16.to_le_bytes());
    w.extend_from_slice(b"data");
    w.extend_from_slice(&(pcm.len() as u32).to_le_bytes());
    w.extend_from_slice(pcm);
    w
}

/// Seconds of audio in a PCM wav, by walking its chunks.
pub fn wav_seconds(bytes: &[u8]) -> Option<f64> {
    wav_seconds_in(bytes, bytes.len())
}

/// Seconds of audio in a wav file, from its head alone: the page asks for every take's length
/// often, and a long script has thousands of takes.
pub fn wav_file_seconds(path: &std::path::Path) -> Option<f64> {
    use std::io::Read;
    let mut f = std::fs::File::open(path).ok()?;
    let total = f.metadata().ok()?.len() as usize;
    let mut head = vec![0u8; 4096.min(total)];
    f.read_exact(&mut head).ok()?;
    wav_seconds_in(&head, total)
}

/// `head` is the start of a wav whose whole length is `total` bytes.
fn wav_seconds_in(bytes: &[u8], total: usize) -> Option<f64> {
    if bytes.len() < 12 || &bytes[0..4] != b"RIFF" || &bytes[8..12] != b"WAVE" {
        return None;
    }
    let mut pos = 12;
    let mut byte_rate = None;
    while pos + 8 <= bytes.len() {
        let id = &bytes[pos..pos + 4];
        let size = u32::from_le_bytes(bytes[pos + 4..pos + 8].try_into().ok()?) as usize;
        let body = pos + 8;
        if id == b"fmt " && body + 12 <= bytes.len() {
            byte_rate = Some(u32::from_le_bytes(bytes[body + 8..body + 12].try_into().ok()?)).filter(|r| *r > 0);
        } else if id == b"data" {
            let len = size.min(total.saturating_sub(body));
            return Some(len as f64 / byte_rate? as f64);
        }
        pos = body + size + (size & 1);
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wav_length_from_the_head_of_a_file() {
        let w = wav_bytes(&vec![0u8; 48000], 24000);
        let p = std::env::temp_dir().join(format!("321cue-head-{}.wav", std::process::id()));
        std::fs::write(&p, &w).unwrap();
        assert!((wav_file_seconds(&p).unwrap() - 1.0).abs() < 1e-9);
        std::fs::remove_file(&p).ok();
    }

    #[test]
    fn few_step_models_offer_no_steps_or_scales() {
        let keys = |c: &str| irodori_params(c).iter().map(|p| p.key).collect::<Vec<_>>();
        assert!(keys("Aratako/Irodori-TTS-v5-Small").contains(&"num_steps"));
        assert_eq!(keys("Aratako/Irodori-TTS-v5-Small-MF"), ["speed"]);
        assert_eq!(keys("dena-ai/Irodori-TTS-v5-Small-PDD-4step"), ["speed"]);
        assert!(irodori_inputs("dena-ai/Irodori-TTS-v5-Small-PDD-2step").voice_caption);
    }

    /// Several at hand: a model is switched to and made by the one that offers it, and its takes
    /// say which made them.
    #[tokio::test]
    async fn an_outside_server_and_the_built_in_one_take_turns() {
        // An Irodori-TTS-Server started by hand: one model, no commands to start it.
        let app = axum::Router::new().route("/health", axum::routing::get(|| async {
            axum::Json(serde_json::json!({ "model": { "hf_checkpoint": "who/custom" }, "runtime": { "loaded": true } }))
        }));
        let l = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", l.local_addr().unwrap());
        let up = tokio::spawn(async move { axum::serve(l, app).await });
        let b = Backend::many(vec![Backend::mock(), Backend::irodori(&url, None)]);
        assert_eq!(b.health().await.models, [MOCK_MODELS[0], MOCK_MODELS[1], "custom"]);
        for m in ["custom", MOCK_MODELS[0], "custom"] {
            b.switch(m).await.unwrap();
            assert_eq!(b.health().await.loaded.as_deref(), Some(m));
        }
        assert_eq!(b.kind_of("custom"), "irodori");
        // Gone: its model is remembered as not to be had, and the built-in one goes on.
        up.abort();
        let _ = up.await;
        let b = Backend::many(vec![Backend::mock(), Backend::irodori("http://127.0.0.1:1", None)]);
        if let Backend::Many { active, offered, .. } = &b {
            *active.lock().unwrap() = 1;
            *offered.lock().unwrap() = vec![vec![], vec!["custom".into()]];
        }
        let h = b.health().await;
        assert!(h.ok && h.loaded.as_deref() == Some(MOCK_MODELS[0]));
        assert!(h.groups[1].1 == ["custom"] && !h.groups[1].2);
    }

    #[tokio::test]
    async fn many_routes_each_model_to_its_own_software() {
        let b = Backend::many(vec![Backend::mock(), Backend::mock()]);
        let h = b.health().await;
        assert_eq!(h.groups.len(), 2);
        if let Backend::Many { offered, .. } = &b {
            *offered.lock().unwrap() = vec![vec![MOCK_MODELS[0].into()], vec![MOCK_MODELS[1].into()]];
        }
        b.switch(MOCK_MODELS[1]).await.unwrap();
        let Backend::Many { active, .. } = &b else { unreachable!() };
        assert_eq!(*active.lock().unwrap(), 1);
        assert!(b.switch("どこにもない").await.is_err());
        assert_eq!(b.kind_of(MOCK_MODELS[0]), "mock");
        // A part that answers with no models keeps the ones it offered last.
        let h = b.health().await;
        assert!(h.groups.iter().all(|(_, m, _)| !m.is_empty()));
    }

    #[test]
    fn wav_length_roundtrip() {
        let pcm = vec![0u8; 24_000 * 2];
        let w = wav_bytes(&pcm, 24_000);
        assert!((wav_seconds(&w).unwrap() - 1.0).abs() < 1e-9);
    }
}
