// No console window of its own on Windows. Started from a terminal, it speaks there (`desktop::attach`).
#![cfg_attr(not(test), windows_subsystem = "windows")]

mod acting;
mod desktop;
mod backend;
mod speech;
mod engine;
mod export;
mod library;
mod mcp;
mod persona;
mod script;
mod sidecar;
mod embed;
mod update;
mod window;

use axum::{
    Json, Router,
    extract::State,
    http::{StatusCode, header},
    response::{IntoResponse, Response, sse::{Event, KeepAlive, Sse}},
    extract::{Path, Query},
    routing::{get, post, put},
};
use clap::Parser;
use engine::{Config, Engine};
use futures::Stream;
use serde::Deserialize;
use std::{convert::Infallible, path::PathBuf, sync::Arc, time::Duration};
use tokio_stream::{StreamExt, wrappers::BroadcastStream};

/// 321CUE: write a script, hear it as you write.
#[derive(Parser)]
#[command(name = "321cue", version)]
struct Args {
    /// The script (.txt). Created if missing. Default: the one opened last under the root (else the
    /// one written last there, else a new 無題.txt).
    script: Option<PathBuf>,
    /// Port for the editor page.
    #[arg(long, default_value_t = 3210)]
    port: u16,
    /// `speech` (speech.cpp, fetched and run by 321CUE), `irodori` (an Irodori-TTS-Server too) or
    /// `mock` (a tone as long as the line, for trying the editor without a GPU).
    /// Default: what the settings page chose last, else `speech`.
    #[arg(long)]
    backend: Option<String>,
    /// Default: what the settings page chose last, else http://127.0.0.1:8088.
    #[arg(long)]
    irodori_url: Option<String>,
    /// Folder of persona files (<名前>.json). Default: ~/.local/share/321cue/personas
    /// (Windows: %LOCALAPPDATA%\321cue\personas)
    #[arg(long)]
    personas: Option<PathBuf>,
    /// Takes made for each line.
    #[arg(long, default_value_t = 4)]
    takes: u32,
    /// Requests sent to the backend at once.
    #[arg(long, default_value_t = 4)]
    workers: usize,
    /// Folder whose scripts (and subfolders) the sidebar shows. Default: the script's folder, or
    /// the current folder when no script is given.
    #[arg(long)]
    root: Option<PathBuf>,
    /// Do not load the embedding model (500 MB, on the CPU) that turns acting words into the
    /// backend's tags. Only the names in the acting menu are turned then.
    #[arg(long)]
    no_embed: bool,
}

type App = Arc<Hub>;

/// The open script. Opening another one replaces the engine.
struct Hub {
    cur: std::sync::RwLock<Arc<Engine>>,
    /// The port this server listens on: the MCP tools call its API.
    port: u16,
    set: Settings,
    acting: Arc<acting::Acting>,
    /// Told when the page's 終了 is pressed.
    quit: Arc<tokio::sync::Notify>,
    /// Opened again when it has ended: another version is in its place.
    again: std::sync::atomic::AtomicBool,
    update: update::Update,
    /// Its own window, when it has one.
    window: Option<window::Handle>,
    /// This start's own (see key_file).
    key: String,
}

struct Settings {
    /// Changed from the settings page; the open script is opened again with the new one.
    /// Shared by every script opened: what is being made goes on when another one is.
    personas: std::sync::RwLock<Arc<persona::Personas>>,
    /// Shared by every script opened: it may hold the server it started. Replaced from the
    /// settings page; the open script is opened again with the new one.
    backend: std::sync::RwLock<Arc<backend::Backend>>,
    /// Takes made for each line: the app's setting, used by every script opened after it changes.
    takes: Arc<std::sync::atomic::AtomicU32>,
    workers: usize,
    auto: Arc<std::sync::atomic::AtomicBool>,
    /// Where the app keeps its own settings (`data_dir`).
    data: PathBuf,
    /// The folder the sidebar tree starts at. Changed from the settings page.
    root: std::sync::RwLock<PathBuf>,
    acting: Arc<acting::Acting>,
    /// Tells the pages that something changed, whichever script is open.
    changed: tokio::sync::broadcast::Sender<()>,
}

impl Hub {
    fn cur(&self) -> Arc<Engine> {
        self.cur.read().unwrap().clone()
    }
}

impl Settings {
    fn root(&self) -> PathBuf {
        self.root.read().unwrap().clone()
    }
    fn personas(&self) -> Arc<persona::Personas> {
        self.personas.read().unwrap().clone()
    }
    fn backend(&self) -> Arc<backend::Backend> {
        self.backend.read().unwrap().clone()
    }
    /// Whether the voice software in use is set to wait for "生成" (settings.json `always_manual`,
    /// by kind: `{"irodori": true}`).
    fn always_manual(&self) -> bool {
        let kind = self.backend().describe()["kind"].as_str().unwrap_or_default().to_string();
        read_settings(&self.data)["always_manual"][&kind].as_bool().unwrap_or(false)
    }
    fn start(&self, script: PathBuf) -> anyhow::Result<Arc<Engine>> {
        // One way of writing the path: on Windows a name from the page brings / among the \.
        let script: PathBuf = script.components().collect();
        let path = script.clone();
        let engine = Engine::new(
            Config { script, personas: self.personas(), takes_per_line: self.takes.load(std::sync::atomic::Ordering::Relaxed), workers: self.workers, auto: self.auto.clone(), always_manual: self.always_manual(), acting: self.acting.clone(), changed: self.changed.clone() },
            self.backend(),
        )?;
        std::fs::create_dir_all(engine.takes_dir())?;
        library::set_last(&self.root(), &path);
        for _ in 0..engine.workers() {
            tokio::spawn(engine.clone().worker());
        }
        let e = engine.clone();
        tokio::spawn(async move {
            while !e.is_closed() {
                // How far a download has got is told as it goes.
                let wait = if e.refresh_health().await { 1 } else { 3 };
                tokio::time::sleep(Duration::from_secs(wait)).await;
            }
        });
        // Polling instead of OS file events: works the same across WSL and Windows editors.
        let e = engine.clone();
        tokio::spawn(async move {
            while !e.is_closed() {
                tokio::time::sleep(Duration::from_millis(500)).await;
                let e2 = e.clone();
                let _ = tokio::task::spawn_blocking(move || e2.reload_when_settled()).await;
            }
        });
        Ok(engine)
    }
}

/// The user's own folder, on any system.
pub fn home() -> PathBuf {
    std::env::home_dir().unwrap_or_default()
}

/// Where the app keeps its settings, personas, engines and models. On Windows not in the part of
/// AppData that roams: the models are gigabytes.
fn data_dir() -> PathBuf {
    match std::env::var_os("LOCALAPPDATA") {
        Some(d) if cfg!(windows) => PathBuf::from(d).join("321cue"),
        _ => home().join(".local/share/321cue"),
    }
}

/// Makes a folder if it is not there: on a Mac and Linux for this person only, as Windows keeps the
/// folders of a person's own.
fn own_folder(p: &std::path::Path) -> std::io::Result<()> {
    let mut b = std::fs::DirBuilder::new();
    #[cfg(unix)]
    std::os::unix::fs::DirBuilderExt::mode(&mut b, 0o700);
    b.recursive(true).create(p)
}

fn main() -> std::process::ExitCode {
    let alone = !desktop::attach();
    let args = Args::parse();
    let rt = tokio::runtime::Runtime::new().expect("tokio runtime");
    let whole = move |window: Option<window::Handle>| {
        let r = rt.block_on(run(args, window.clone()));
        if let Some(h) = window { h.ask(window::Ask::End) }
        // Ends the child processes with it, and does not wait for a model still loading.
        rt.shutdown_timeout(Duration::from_secs(2));
        r
    };
    let r = if alone {
        // A window lives on the first thread; the rest runs beside it.
        let (h, w) = window::new();
        let job = std::thread::spawn(move || {
            let r = whole(Some(h));
            if let Ok(again) = r {
                // A window can stop answering while it closes (seen on Windows). All is saved by now: it is not waited for.
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_secs(10));
                    let _still = update::no_more_moves();
                    if again { update::open_again() }
                    std::process::exit(0)
                });
            }
            r
        });
        w.run();
        job.join().expect("the rest of 321CUE")
    } else {
        whole(None)
    };
    // Never let go of: the thread above, if its time comes now, waits there instead of opening it twice.
    std::mem::forget(update::no_more_moves());
    match r {
        Ok(again) => {
            if again { update::open_again() }
            std::process::ExitCode::SUCCESS
        }
        Err(e) => {
            if alone { desktop::say(&format!("{e:#}")) } else { eprintln!("Error: {e:?}") }
            std::process::ExitCode::FAILURE
        }
    }
}

/// For asking what runs on this computer: never by way of a proxy set for the web, which would
/// read the script.
pub(crate) fn here() -> reqwest::Client {
    reqwest::Client::builder().no_proxy().build().expect("http client")
}

/// Written anew at each start, in a folder only this person can read: by it the 321CUE already
/// running is known from another person's, and from a program that took its port.
fn key_file(port: u16) -> PathBuf {
    data_dir().join(format!("running-{port}"))
}
fn new_key() -> String {
    use std::hash::{BuildHasher, RandomState};
    // Keyed by the system's random numbers.
    (0..4).map(|k| format!("{:016x}", RandomState::new().hash_one(k))).collect()
}
fn answer_to(key: &str, ask: &str) -> String {
    speech::hex(&<sha2::Sha256 as sha2::Digest>::digest(format!("{key} {ask}")))
}

/// Asks the 321CUE already running to come forward. None when what answers is not this person's 321CUE;
/// false when it has no window.
async fn come_forward(page: &str, port: u16) -> Option<bool> {
    let ask = new_key();
    let r = here().post(format!("{page}api/front?ask={ask}")).timeout(Duration::from_secs(10)).send().await.ok()?;
    let window = r.status().is_success();
    let said = r.text().await.ok()?;
    // Read after the answer: the other may have started only now.
    let key = std::fs::read_to_string(key_file(port)).ok()?;
    (said == answer_to(&key, &ask)).then_some(window)
}

/// `window`: started from the Start menu or by a double click, so the page is shown in a window of its own.
/// True when it is to be opened again.
async fn run(args: Args, window: Option<window::Handle>) -> anyhow::Result<bool> {
    let alone = window.is_some();
    // The port first: a second start touches nothing, and only opens the page of the first.
    let addr = std::net::SocketAddr::from(([127, 0, 0, 1], args.port));
    let page = format!("http://{addr}/");
    let listener = match tokio::net::TcpListener::bind(addr).await {
        Ok(l) => l,
        Err(e) => {
            if alone {
                desktop::let_front();
                match come_forward(&page, args.port).await {
                    Some(true) => return Ok(false),
                    // The first was started from a terminal, with no window: its page in the browser.
                    Some(false) => return Ok(desktop::browse(&page).map(|_| false)?),
                    None => {}
                }
            }
            return Err(anyhow::Error::new(e).context(format!("ポート {0} は、ほかのソフトが使用しています\nPort {0} is in use by another program", args.port)));
        }
    };
    let data = data_dir();
    own_folder(&data)?;
    let key = new_key();
    let file = key_file(args.port);
    let _ = std::fs::remove_file(&file);
    let mut new = std::fs::OpenOptions::new();
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut new, 0o600);
    std::io::Write::write_all(&mut new.write(true).create_new(true).open(file)?, key.as_bytes())?;
    // Given on the command line, used this time only; else the settings page's choice.
    let personas = args.personas.clone().or_else(|| saved_dir(&data, "personas")).unwrap_or_else(|| data.join("personas"));
    own_folder(&personas)?;
    let mut folder = args.root.clone().or_else(|| saved_dir(&data, "root")).map(std::path::absolute).transpose()?;
    let script = match &args.script {
        Some(s) => std::path::absolute(s)?,
        None => {
            // Kept as the folder below too: the script opened last may be in a folder of it.
            let r = folder.get_or_insert(std::path::absolute(if alone { home().join("321CUE") } else { ".".into() })?).clone();
            own_folder(&r)?;
            // Nothing written and nothing set yet: the very first start opens on the sample, with the
            // guide. No voice is made until it is asked for, as that begins a download of 2 GB.
            if !data.join("settings.json").exists() && library::list(&r).is_empty() && persona::Personas::new(personas.clone()).names().is_empty() {
                put_sample(&r, &personas, SAMPLES[0])?;
                write_setting(&data, "guide", true.into())?;
                write_setting(&data, "auto", false.into())?;
            }
            script_in(&r, UNTITLED)
        }
    };
    let root = match folder {
        Some(r) if script.starts_with(&r) => r,
        _ => script.parent().map(PathBuf::from).unwrap_or_else(|| ".".into()),
    };
    let acting = acting::Acting::new(embed::Embeddings::start(data.clone(), !args.no_embed));
    acting.prepare(data.join("models").join("acting-words.bin"));
    acting.set_nsfw(read_settings(&data)["nsfw"].as_bool().unwrap_or(true));
    // Given on the command line, it is used this time only; else the settings page's choice.
    let saved = read_settings(&data)["backend"].clone();
    let kind = args.backend.clone().or_else(|| saved["kind"].as_str().map(String::from)).unwrap_or_else(|| if speech::Speech::supported() { "speech" } else { "irodori" }.into());
    let url = args.irodori_url.clone().or_else(|| saved["url"].as_str().map(String::from)).unwrap_or_else(|| DEFAULT_IRODORI_URL.into());
    let backend = Arc::new(make_backend(&kind, &url, &data)?);
    let set = Settings {
        personas: std::sync::RwLock::new(Arc::new(persona::Personas::new(personas.clone()))),
        backend: std::sync::RwLock::new(backend),
        takes: Arc::new(std::sync::atomic::AtomicU32::new(
            read_settings(&data)["takes"].as_u64().map(|n| n.clamp(1, 8) as u32).unwrap_or(args.takes),
        )),
        workers: args.workers,
        auto: Arc::new(std::sync::atomic::AtomicBool::new(load_auto(&data))),
        data: data.clone(),
        root: std::sync::RwLock::new(root),
        acting: acting.clone(),
        changed: tokio::sync::broadcast::channel(64).0,
    };
    let script_shown = script.clone();
    let engine = set.start(script)?;
    let quit = Arc::new(tokio::sync::Notify::new());
    let hub = Arc::new(Hub { cur: std::sync::RwLock::new(engine), port: args.port, set, acting, quit: quit.clone(), again: false.into(), update: Default::default(), window: window.clone(), key });
    let h = hub.clone();
    tokio::spawn(async move { h.update.tidy().await });
    let app = Router::new()
        .route("/", get(index))
        .route("/app.js", get(app_js))
        .route("/theme.js", get(theme_js))
        .route("/style.css", get(style_css))
        .route("/api/state", get(state))
        .route("/api/script", get(read_script).put(save_script))
        .route("/api/adopt", post(adopt))
        .route("/api/redo", post(redo))
        .route("/api/gap", post(set_gap))
        .route("/api/generate", post(generate))
        .route("/api/auto", post(set_auto))
        .route("/api/settings", get(get_settings).patch(patch_settings))
        .route("/api/cleanup", post(cleanup))
        .route("/api/quit", post(quit_app))
        .route("/api/update", get(update_state).post(update_place))
        .route("/api/update/ask", post(update_ask))
        .route("/api/front", post(front))
        .route("/api/reveal", post(reveal))
        .route("/api/pick-folder", post(pick_folder))
        .route("/api/focus", post(focus))
        .route("/api/events", get(events))
        .route("/api/personas", post(persona_create))
        .route("/api/personas/{name}", get(persona_get).patch(persona_update).delete(persona_delete))
        .route("/api/personas/{name}/candidates", post(persona_candidates).delete(persona_clear))
        .route("/api/personas/{name}/fix", post(persona_fix))
        .route("/api/personas/{name}/hold", post(persona_hold))
        .route("/api/personas/{name}/try", post(persona_trial))
        .route("/api/personas/{name}/trials", post(persona_trials))
        .route("/api/personas/{name}/unfix", post(persona_unfix))
        .route(
            "/api/personas/{name}/voice",
            post(persona_voice).layer(axum::extract::DefaultBodyLimit::max(64 << 20)),
        )
        .route("/api/personas/{name}/rename", post(persona_rename))
        .route("/api/personas/{name}/duplicate", post(persona_duplicate))
        .route(
            "/api/personas/{name}/image",
            post(persona_image).delete(persona_image_clear).layer(axum::extract::DefaultBodyLimit::max(16 << 20)),
        )
        .route("/api/images", get(images_list))
        .route("/api/images/{file}", axum::routing::delete(image_remove))
        .route("/mcp", post(mcp_post).get(|| async { StatusCode::METHOD_NOT_ALLOWED }))
        .route("/api/pin", post(set_pin))
        // A song of some minutes, as the page sends it: a wav.
        .route("/api/sounds", post(put_sound).layer(axum::extract::DefaultBodyLimit::max(1 << 30)))
        .route("/api/sounds/{id}", axum::routing::patch(patch_sound).delete(delete_sound))
        .route("/api/lane", post(set_lane))
        .route("/api/linegain", post(set_line_gain))
        .route("/api/linespeed", post(set_line_speed))
        .route("/api/timeline", put(set_timeline))
        .route("/media", get(media_file))
        .route("/api/video", post(put_video).delete(drop_video))
        .route("/video", get(video_file))
        .route("/api/export", get(export_info).post(export_wav))
        .route("/api/scripts", get(scripts).post(open_script))
        .route("/api/scripts/rename", post(rename_script))
        .route("/api/scripts/move", post(move_scripts))
        .route("/api/scripts/duplicate", post(duplicate_script))
        .route("/api/folders", post(new_folder))
        .route("/api/rename", post(rename_any))
        .route("/api/folders/move", post(move_folder))
        .route("/api/trash", post(trash_items))
        .route("/api/trash/restore", post(restore_trash))
        .route("/api/order", put(put_order))
        .route("/api/search", get(search))
        .route("/takes/{*path}", get(take_file))
        .route("/api/acting", get(acting_candidates))
        .route("/personas/{*path}", get(persona_file))
        .layer(axum::middleware::from_fn(local_only))
        .with_state(hub.clone());

    println!("321CUE  {page}");
    println!("台本      {}", script_shown.display());
    println!("ペルソナ  {}", personas.display());
    println!("MCP       http://{addr}/mcp");
    if let Some(w) = &window {
        w.ask(window::Ask::Open { page, quit: quit.clone() });
    }
    tokio::select! {
        r = axum::serve(listener, app) => r?,
        _ = quit.notified() => hub.set.backend().end().await,
    }
    Ok(hub.again.load(std::sync::atomic::Ordering::Relaxed))
}

#[derive(Deserialize)]
struct FrontQuery {
    ask: String,
}
/// 321CUE was started a second time: the window of this first one comes forward. It says which 321CUE it is (see key_file).
async fn front(State(h): State<App>, Query(q): Query<FrontQuery>) -> Response {
    let proof = answer_to(&h.key, &q.ask);
    let Some(w) = &h.window else { return (StatusCode::NOT_FOUND, proof).into_response() };
    w.ask(window::Ask::Front);
    proof.into_response()
}

#[derive(Deserialize)]
struct QuitQuery {
    #[serde(default)]
    again: bool,
}
async fn quit_app(State(h): State<App>, Query(q): Query<QuitQuery>) -> StatusCode {
    h.again.store(q.again && h.window.is_some(), std::sync::atomic::Ordering::Relaxed);
    let quit = h.quit.clone();
    // After this answer has gone out.
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(200)).await;
        quit.notify_one();
    });
    StatusCode::NO_CONTENT
}

/// `can`: only with a window of its own, as people have it, is it put in place and opened again.
async fn update_state(State(h): State<App>) -> impl IntoResponse {
    Json(serde_json::json!({
        "version": env!("CARGO_PKG_VERSION"),
        "can": h.window.is_some() && update::can(),
        "percent": h.update.percent.load(std::sync::atomic::Ordering::Relaxed),
    }))
}
/// Asks GitHub for a newer version: null when there is none.
async fn update_ask() -> Response {
    match update::ask().await {
        Ok(newer) => Json(newer).into_response(),
        Err(e) => {
            eprintln!("{e:#}");
            fail(StatusCode::BAD_GATEWAY, "アップデートを確認できませんでした")
        }
    }
}
async fn update_place(State(h): State<App>) -> Response {
    if h.window.is_none() {
        return StatusCode::NOT_FOUND.into_response();
    }
    // On its own: it goes on to its end though the page that asked is loaded again.
    match tokio::spawn(async move { h.update.place().await }).await {
        Ok(Ok(())) => StatusCode::NO_CONTENT.into_response(),
        Ok(Err(e)) => fail(StatusCode::INTERNAL_SERVER_ERROR, e),
        Err(e) => fail(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

// no-cache: a new build of the page is used at the next load, not an old copy.
async fn index() -> impl IntoResponse {
    ([(header::CONTENT_TYPE, "text/html; charset=utf-8"), (header::CACHE_CONTROL, "no-cache")], include_str!("../web/index.html"))
}
/// The page's script, one file for each part of the page, read as one: a name in any of them is
/// known in all, and what runs at once runs in this order.
const APP_JS: &str = concat!(
    include_str!("../web/js/lang.js"),
    include_str!("../web/js/en.js"),
    include_str!("../web/js/base.js"),
    include_str!("../web/js/audio.js"),
    include_str!("../web/js/sidebar.js"),
    include_str!("../web/js/floating.js"),
    include_str!("../web/js/rows.js"),
    include_str!("../web/js/line.js"),
    include_str!("../web/js/acting.js"),
    include_str!("../web/js/timeline.js"),
    include_str!("../web/js/clips.js"),
    include_str!("../web/js/video.js"),
    include_str!("../web/js/play.js"),
    include_str!("../web/js/person.js"),
    include_str!("../web/js/settings.js"),
    include_str!("../web/js/sync.js"),
    include_str!("../web/js/text.js"),
    include_str!("../web/js/guide.js"),
);

async fn app_js() -> impl IntoResponse {
    ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8"), (header::CACHE_CONTROL, "no-cache")], APP_JS)
}
/// Read before the page is drawn, so apart from the rest.
async fn theme_js() -> impl IntoResponse {
    ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8"), (header::CACHE_CONTROL, "no-cache")], include_str!("../web/theme.js"))
}
async fn style_css() -> impl IntoResponse {
    ([(header::CONTENT_TYPE, "text/css; charset=utf-8"), (header::CACHE_CONTROL, "no-cache")], include_str!("../web/style.css"))
}

async fn state(State(h): State<App>) -> Response {
    let e = h.cur();
    let e2 = e.clone();
    let s = tokio::task::spawn_blocking(move || e2.state()).await.unwrap();
    Json(s).into_response()
}

#[derive(Deserialize)]
struct SaveBody {
    text: String,
    base: String,
    /// Sent by an agent: on a line both changed, the person's stands.
    #[serde(default)]
    agent: bool,
    /// The script the sender has open.
    #[serde(default)]
    path: Option<PathBuf>,
}

async fn read_script(State(h): State<App>) -> Response {
    let e = h.cur();
    Json(tokio::task::spawn_blocking(move || e.read_for_agent()).await.unwrap()).into_response()
}

async fn save_script(State(h): State<App>, Json(b): Json<SaveBody>) -> Response {
    let e = h.cur();
    let e2 = e.clone();
    // Another script was opened (by an agent, in another tab) while a line was being written in the
    // one before: the line goes into its own file, never into the script open now.
    // (No file there any more: the open script had that name, and was renamed.)
    if let Some(p) = b.path.filter(|p| p != e.script_path() && p.exists()) {
        let known = p.starts_with(h.set.root()) && !p.components().any(|c| c == std::path::Component::ParentDir) && p.extension().is_some_and(|x| x == "txt") && engine::read_script(&p).is_ok_and(|t| engine::version_of(&t) == b.base);
        if !known {
            return fail(StatusCode::CONFLICT, "台本がほかで書き換えられました");
        }
        return match engine::write_atomic(&p, b.text.as_bytes()) {
            Ok(()) => Json(serde_json::json!({ "version": engine::version_of(&b.text), "merged": null, "lost": [] })).into_response(),
            Err(err) => fail(StatusCode::INTERNAL_SERVER_ERROR, format!("{err:#}")),
        };
    }
    match tokio::task::spawn_blocking(move || e2.save_text(b.text, &b.base, b.agent)).await.unwrap() {
        Ok(Some(saved)) => Json(saved).into_response(),
        Ok(None) => (StatusCode::CONFLICT, "台本がほかで書き換えられました").into_response(),
        Err(err) => (StatusCode::INTERNAL_SERVER_ERROR, format!("{err:#}")).into_response(),
    }
}

#[derive(Deserialize)]
struct AdoptBody {
    dialogue: usize,
    take: Option<String>,
}

async fn adopt(State(h): State<App>, Json(b): Json<AdoptBody>) -> Response {
    let e = h.cur();
    match e.adopt(b.dialogue, b.take) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(err) => (StatusCode::BAD_REQUEST, format!("{err:#}")).into_response(),
    }
}

#[derive(Deserialize)]
struct RedoBody {
    key: String,
}

/// How to start and stop Irodori-TTS-Server with another model: `irodori_server` in settings.json.
fn load_server_commands(data: &std::path::Path) -> Option<backend::ServerCommands> {
    let v: serde_json::Value = serde_json::from_slice(&std::fs::read(data.join("settings.json")).ok()?).ok()?;
    match serde_json::from_value::<backend::ServerCommands>(v.get("irodori_server")?.clone()) {
        Ok(mut c) => {
            c.log = data.join("irodori-server.log");
            Some(c)
        }
        Err(e) => {
            eprintln!("settings.json の irodori_server を読み取れません: {e}");
            None
        }
    }
}

const DEFAULT_IRODORI_URL: &str = "http://127.0.0.1:8088";

/// The voice software of this kind, at this address (Irodori only).
fn make_backend(kind: &str, url: &str, data: &std::path::Path) -> anyhow::Result<backend::Backend> {
    Ok(match kind {
        "mock" => backend::Backend::mock(),
        "speech" => backend::Backend::Speech(speech::Speech::new(data)),
        "irodori" => {
            let u = url.trim();
            if !(u.starts_with("http://") || u.starts_with("https://")) {
                anyhow::bail!("接続先は http:// か https:// で始めてください: {u}");
            }
            // The paths of the voice software come after it.
            if u.contains(['?', '#', '@', '\\']) {
                anyhow::bail!("接続先に ?、#、@ は使えません: {u}");
            }
            // Beside the built-in one, never in its place: a persona's model chooses which makes its voice.
            let ir = backend::Backend::irodori(u, load_server_commands(data));
            if speech::Speech::supported() { backend::Backend::many(vec![backend::Backend::Speech(speech::Speech::new(data)), ir]) } else { ir }
        }
        other => anyhow::bail!("不明な音声エンジンです: {other}"),
    })
}

/// The app's settings file (<data>/settings.json), or an empty object.
fn read_settings(data: &std::path::Path) -> serde_json::Value {
    std::fs::read(data.join("settings.json"))
        .ok()
        .and_then(|b| settings_in(&b))
        .unwrap_or_else(|| serde_json::json!({}))
}
/// Windows' own editor may put a mark before the first letter.
fn settings_in(b: &[u8]) -> Option<serde_json::Value> {
    serde_json::from_slice::<serde_json::Value>(b.strip_prefix(b"\xef\xbb\xbf").unwrap_or(b)).ok().filter(|v| v.is_object())
}

/// A folder chosen on the settings page, if it is still there.
fn saved_dir(data: &std::path::Path, key: &str) -> Option<PathBuf> {
    read_settings(data)[key].as_str().map(PathBuf::from).filter(|p| p.is_dir())
}

/// Puts a sample script and the two who speak in it, leaving what is there already.
fn put_sample(root: &std::path::Path, personas: &std::path::Path, (name, text): (&str, &str)) -> std::io::Result<()> {
    let new = |p: PathBuf, bytes: &[u8]| if p.exists() { Ok(()) } else { std::fs::write(p, bytes) };
    for (name, caption, color, wav) in [
        ("ニナ", "二十代前半の女性の声。明るく華やかで、表情ゆたかな声質。", 6, &include_bytes!("../presets/sample/nina.wav")[..]),
        ("イチ", "元気な少年の声。やや高めで、まっすぐでさわやかな声質。", 5, &include_bytes!("../presets/sample/ichi.wav")[..]),
    ] {
        if personas.join(format!("{name}.json")).exists() {
            continue;
        }
        new(personas.join(format!("{name}.wav")), wav)?;
        let v = serde_json::json!({ "voice_caption": caption, "color": color, "ref_wav": format!("{name}.wav") });
        std::fs::write(personas.join(format!("{name}.json")), format!("{v:#}\n"))?;
    }
    let script = root.join(name);
    if script.exists() {
        return Ok(());
    }
    // Heard at once, before anything is downloaded.
    for (key, wav) in SAMPLE_TAKES {
        let dir = script.with_extension("takes").join(key);
        std::fs::create_dir_all(&dir)?;
        new(dir.join("1.wav"), wav)?;
    }
    std::fs::write(script, text)
}
/// Nothing written in a sample, nothing chosen or moved (its .json), no take made.
fn untouched(root: &std::path::Path, (name, text): (&str, &str)) -> bool {
    let script = root.join(name);
    let takes = std::fs::read_dir(script.with_extension("takes")).into_iter().flatten().flatten().flat_map(|d| std::fs::read_dir(d.path())).flatten().count();
    std::fs::read_to_string(&script).is_ok_and(|t| t == text) && !script.with_extension("json").exists() && takes <= SAMPLE_TAKES.len()
}
/// The sample in each language the page has, by the name its guide opens. The lines and acting are the
/// same, so the takes are too.
const SAMPLES: [(&str, &str); 2] = [
    ("321CUEへようこそ！.txt", include_str!("../presets/sample/welcome.txt")),
    ("Welcome to 321CUE!.txt", include_str!("../presets/sample/welcome_en.txt")),
];
/// One take for each line of the sample, in order, under the key it is looked for by.
const SAMPLE_TAKES: [(&str, &[u8]); 6] = [
    ("11ffd372cb280e4e", include_bytes!("../presets/sample/takes/11ffd372cb280e4e.wav")),
    ("47da45e5938f9b75", include_bytes!("../presets/sample/takes/47da45e5938f9b75.wav")),
    ("1b7675eeb996074d", include_bytes!("../presets/sample/takes/1b7675eeb996074d.wav")),
    ("31384c918010bd13", include_bytes!("../presets/sample/takes/31384c918010bd13.wav")),
    ("83fc115e07ee4f44", include_bytes!("../presets/sample/takes/83fc115e07ee4f44.wav")),
    ("c6af3b925abb9b6d", include_bytes!("../presets/sample/takes/c6af3b925abb9b6d.wav")),
];

/// What a script no one has named is called, unless the page says it in its own language.
const UNTITLED: &str = "無題";

/// The script to open in a folder: the one open there last, else the newest, else a new one.
fn script_in(r: &std::path::Path, untitled: &str) -> PathBuf {
    // Not one that cannot be read (an old one in Shift_JIS): 321CUE would not start.
    let reads = |p: &PathBuf| engine::read_script(p).is_ok();
    let newest = || {
        let mut all: Vec<PathBuf> = library::list(r).into_iter().map(|f| r.join(f)).collect();
        all.sort_by_key(|p| std::cmp::Reverse(p.metadata().and_then(|m| m.modified()).ok()));
        all.into_iter().find(reads)
    };
    library::last(r)
        .filter(reads)
        .or_else(newest)
        .unwrap_or_else(|| {
            let named = |k: u32| {
                let k = if k == 1 { String::new() } else { k.to_string() };
                library::resolve(r, &format!("{untitled}{k}")).unwrap_or_else(|_| r.join(format!("{UNTITLED}{k}.txt")))
            };
            (1..).map(named).find(|p| !p.exists() || reads(p)).unwrap()
        })
}

/// A folder typed on the settings page: absolute, and there. Under WSL a Windows path
/// (C:\…) is taken as the same folder seen from Linux.
fn typed_dir(t: &str) -> Result<PathBuf, String> {
    let t = t.trim();
    let p = if t.len() > 2 && t.as_bytes()[1] == b':' && cfg!(target_os = "linux") {
        let out = std::process::Command::new("wslpath").arg("-u").arg(t).output().map_err(|e| e.to_string())?;
        PathBuf::from(String::from_utf8_lossy(&out.stdout).trim())
    } else if let Some(rest) = t.strip_prefix("~/") {
        home().join(rest)
    } else {
        PathBuf::from(t)
    };
    if !p.is_absolute() {
        return Err(format!("フォルダは {} から始まる絶対パスで入力してください", if cfg!(windows) { r"C:\" } else { "/" }));
    }
    if !p.is_dir() {
        return Err(format!("フォルダが見つかりません：{}", p.display()));
    }
    Ok(p)
}

/// Sets one key of settings.json, keeping the others (the server commands, for instance).
/// A file that cannot be read (a slip of a hand that edited it) is left as it is.
fn write_setting(data: &std::path::Path, key: &str, value: serde_json::Value) -> std::io::Result<()> {
    static ONE: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _one = ONE.lock().unwrap();
    let p = data.join("settings.json");
    if std::fs::read(&p).is_ok_and(|b| !b.is_empty() && settings_in(&b).is_none()) {
        return Err(std::io::Error::other(format!("{} の内容を読み取れないため、設定を保存できません", p.display())));
    }
    let mut v = read_settings(data);
    v[key] = value;
    std::fs::create_dir_all(data)?;
    engine::write_atomic(&p, &serde_json::to_vec_pretty(&v).unwrap_or_default()).map_err(std::io::Error::other)
}

/// The sets of lines a persona is tried with. Editable in the settings; these are the defaults.
fn samples(data: &std::path::Path) -> serde_json::Value {
    let v = read_settings(data)["samples"].clone();
    if v.as_array().is_some_and(|a| !a.is_empty()) { v } else { serde_json::from_str(include_str!("../presets/samples_ja.json")).unwrap() }
}

async fn get_settings(State(h): State<App>) -> Response {
    let s = &h.set;
    Json(serde_json::json!({
        "auto": s.auto.load(std::sync::atomic::Ordering::Relaxed),
        "nsfw": h.acting.nsfw(),
        "takes": s.takes.load(std::sync::atomic::Ordering::Relaxed),
        "backend": s.backend().describe(),
        "always_manual": read_settings(&s.data)["always_manual"].clone(),
        "personas": s.personas().dir,
        "guide": read_settings(&s.data)["guide"].as_bool().unwrap_or(false),
        "guide_voice": read_settings(&s.data)["guide_voice"].as_bool().unwrap_or(true),
        "root": s.root(),
        "samples": samples(&s.data),
    }))
    .into_response()
}

#[derive(Deserialize)]
struct SettingsPatch {
    /// {"kind": "irodori", "url": "http://…"} adds an outside server, {"kind": "speech"} takes it off.
    backend: Option<serde_json::Value>,
    nsfw: Option<bool>,
    /// Whether the guide is shown when the page opens.
    guide: Option<bool>,
    /// Whether the one on the persona pages is still to be shown.
    guide_voice: Option<bool>,
    takes: Option<u32>,
    samples: Option<serde_json::Value>,
    /// `{"kind": "irodori", "on": true}`: that voice software waits for "生成".
    always_manual: Option<serde_json::Value>,
    /// The folder of scripts. The script opened there last is opened.
    root: Option<String>,
    /// The name of the script made in a new `root` that has none.
    untitled: Option<String>,
    /// The folder of persona files.
    personas: Option<String>,
}

/// Opens the folder the open script is written out to, in the system's file manager: never a path sent in.
async fn reveal(State(h): State<App>) -> Response {
    let split = read_settings(&h.set.data)["export"]["split"].as_bool().unwrap_or(false);
    match open_folder(&h.cur().export_into(split, &export_dir_of(&h))) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => (StatusCode::INTERNAL_SERVER_ERROR, format!("フォルダを開けませんでした：{e}")).into_response(),
    }
}

#[derive(Deserialize)]
struct PickAsk {
    /// Where the window opens.
    start: PathBuf,
    /// What its button says, in the page's language.
    #[cfg_attr(target_os = "linux", allow(dead_code))]
    label: String,
}

/// Has the owner choose a folder in the system's own window. Only the path is told: nothing is changed.
async fn pick_folder(State(h): State<App>, Json(b): Json<PickAsk>) -> Response {
    #[cfg(not(target_os = "macos"))]
    let _ = h;
    // On a Mac in 321CUE's own window; in a browser there is none, and the system is asked.
    #[cfg(target_os = "macos")]
    if let Some(w) = &h.window {
        let (tx, rx) = tokio::sync::oneshot::channel();
        w.ask(window::Ask::Pick(desktop::nearest(&b.start), b.label, tx));
        return match rx.await.ok().flatten() {
            Some(p) => Json(p).into_response(),
            None => StatusCode::NO_CONTENT.into_response(),
        };
    }
    #[cfg(any(windows, target_os = "macos"))]
    return match tokio::task::spawn_blocking(move || desktop::pick_folder(&b.start, &b.label)).await.unwrap() {
        Ok(Some(p)) => Json(p).into_response(),
        Ok(None) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => fail(StatusCode::INTERNAL_SERVER_ERROR, format!("フォルダの選択画面を開けませんでした：{e}")),
    };
    #[cfg(not(any(windows, target_os = "macos")))]
    fail(StatusCode::NOT_IMPLEMENTED, format!("フォルダの選択画面は、Windows と Mac でのみ使えます：{}", b.start.display()))
}

fn open_folder(dir: &std::path::Path) -> std::io::Result<()> {
    use std::process::Command;
    // Anything else would be run, or opened in the software for it.
    if !dir.is_dir() {
        return Err(std::io::Error::other(format!("フォルダが見つかりません：{}", dir.display())));
    }
    let wsl = cfg!(target_os = "linux") && std::fs::read_to_string("/proc/version").is_ok_and(|v| v.to_lowercase().contains("microsoft"));
    let mut c = if cfg!(target_os = "windows") {
        let mut c = Command::new("explorer");
        c.arg(dir);
        c
    } else if cfg!(target_os = "macos") {
        let mut c = Command::new("open");
        // A folder with a kind (.app) is a program to a Mac: shown where it is, not run.
        if dir.extension().is_some_and(|x| x != "export") {
            c.arg("-R");
        }
        c.arg(dir);
        c
    } else if wsl {
        // Under WSL the Windows file manager, given the folder by its Windows path.
        let win = Command::new("wslpath").arg("-w").arg(dir).output()?;
        let mut c = Command::new("explorer.exe");
        c.arg(String::from_utf8_lossy(&win.stdout).trim());
        c
    } else {
        let mut c = Command::new("xdg-open");
        c.arg(dir);
        c
    };
    // explorer.exe exits 1 even when it opened the folder, so only a failure to start counts.
    let mut child = c.spawn()?;
    std::thread::spawn(move || child.wait());
    Ok(())
}

async fn patch_settings(State(h): State<App>, Json(b): Json<SettingsPatch>) -> Response {
    let data = &h.set.data;
    if let Some(on) = b.nsfw {
        if let Err(e) = write_setting(data, "nsfw", serde_json::Value::Bool(on)) {
            return fail(StatusCode::INTERNAL_SERVER_ERROR, e);
        }
        h.acting.set_nsfw(on);
    }
    for (key, on) in [("guide", b.guide), ("guide_voice", b.guide_voice)] {
        let Some(on) = on else { continue };
        if let Err(e) = write_setting(data, key, on.into()) {
            return fail(StatusCode::INTERNAL_SERVER_ERROR, e);
        }
    }
    if let Some(v) = b.samples {
        // An empty list puts the defaults back.
        let v = if v.as_array().is_some_and(|a| a.is_empty()) { serde_json::from_str(include_str!("../presets/samples_ja.json")).unwrap() } else { v };
        let ok = v.as_array().is_some_and(|sets| {
            !sets.is_empty()
                && sets.iter().all(|s| {
                    s[0].as_str().is_some_and(|n| !n.trim().is_empty())
                        && s[1].as_array().is_some_and(|ls| !ls.is_empty() && ls.iter().all(|l| l[0].is_string() && l[1].as_str().is_some_and(|t| !t.trim().is_empty())))
                })
        });
        if !ok {
            return fail(StatusCode::BAD_REQUEST, "サンプルセリフには、グループ名と、演技とセリフが1つ以上必要です");
        }
        if let Err(e) = write_setting(data, "samples", v) {
            return fail(StatusCode::INTERNAL_SERVER_ERROR, e);
        }
    }
    let mut reopen = false;
    let mut open = None;
    for (key, typed) in [("root", &b.root), ("personas", &b.personas)] {
        let Some(t) = typed else { continue };
        let dir = match typed_dir(t) {
            Ok(d) => d,
            Err(e) => return fail(StatusCode::BAD_REQUEST, e),
        };
        if let Err(e) = write_setting(data, key, serde_json::json!(dir)) {
            return fail(StatusCode::INTERNAL_SERVER_ERROR, e);
        }
        if key == "root" {
            open = Some(script_in(&dir, b.untitled.as_deref().unwrap_or(UNTITLED)));
            *h.set.root.write().unwrap() = dir;
        } else {
            *h.set.personas.write().unwrap() = Arc::new(persona::Personas::new(dir));
        }
        reopen = true;
    }
    if let Some(v) = b.backend {
        let kind = v["kind"].as_str().unwrap_or("irodori");
        let url = v["url"].as_str().map(String::from).unwrap_or_else(|| h.set.backend().irodori_url().unwrap_or_else(|| DEFAULT_IRODORI_URL.into()));
        let made = match make_backend(kind, &url, data) {
            Ok(b) => b,
            Err(e) => return fail(StatusCode::BAD_REQUEST, format!("{e:#}")),
        };
        if let Err(e) = write_setting(data, "backend", serde_json::json!({ "kind": kind, "url": url.trim() })) {
            return fail(StatusCode::INTERNAL_SERVER_ERROR, e);
        }
        *h.set.backend.write().unwrap() = Arc::new(made);
        reopen = true;
    }
    if let Some(v) = b.always_manual {
        let (Some(kind), Some(on)) = (v["kind"].as_str(), v["on"].as_bool()) else {
            return fail(StatusCode::BAD_REQUEST, "always_manual には kind と on が必要です");
        };
        let mut all = read_settings(data)["always_manual"].clone();
        if !all.is_object() {
            all = serde_json::json!({});
        }
        all[kind] = serde_json::Value::Bool(on);
        if let Err(e) = write_setting(data, "always_manual", all) {
            return fail(StatusCode::INTERNAL_SERVER_ERROR, e);
        }
        reopen = true;
    }
    if let Some(n) = b.takes {
        let n = n.clamp(1, 8);
        if let Err(e) = write_setting(data, "takes", serde_json::json!(n)) {
            return fail(StatusCode::INTERNAL_SERVER_ERROR, e);
        }
        if h.set.takes.swap(n, std::sync::atomic::Ordering::Relaxed) != n {
            reopen = true;
        }
    }
    if reopen {
        // The open script takes the new number of takes or the new voice software: open it again.
        let old = h.cur();
        match h.set.start(open.unwrap_or_else(|| old.script_path().to_path_buf())) {
            Ok(new) => {
                *h.cur.write().unwrap() = new;
                old.close();
                let _ = old.changed.send(());
            }
            Err(e) => return fail(StatusCode::INTERNAL_SERVER_ERROR, format!("{e:#}")),
        }
    }
    // Pages reload what the menus offer.
    let _ = h.cur().changed.send(());
    StatusCode::NO_CONTENT.into_response()
}

/// Whether takes are made as lines are written. Kept between runs in settings.json.
fn load_auto(data: &std::path::Path) -> bool {
    std::fs::read(data.join("settings.json"))
        .ok()
        .and_then(|b| serde_json::from_slice::<serde_json::Value>(&b).ok())
        .and_then(|v| v["auto"].as_bool())
        .unwrap_or(true)
}

#[derive(Deserialize)]
struct AutoBody {
    on: bool,
}

async fn set_auto(State(h): State<App>, Json(b): Json<AutoBody>) -> Response {
    if let Err(err) = write_setting(&h.set.data, "auto", serde_json::Value::Bool(b.on)) {
        return fail(StatusCode::INTERNAL_SERVER_ERROR, format!("{err:#}"));
    }
    let e = h.cur();
    tokio::task::spawn_blocking(move || e.set_auto(b.on)).await.unwrap();
    StatusCode::NO_CONTENT.into_response()
}

#[derive(Deserialize)]
struct FocusBody {
    /// The cursor's line, counted from 0 among all the script's lines; none when it left them.
    line: Option<usize>,
}

async fn focus(State(h): State<App>, Json(b): Json<FocusBody>) -> Response {
    h.cur().set_focus(b.line);
    StatusCode::NO_CONTENT.into_response()
}

#[derive(Deserialize)]
struct CleanupQuery {
    /// Only count what would go.
    #[serde(default)]
    dry: bool,
}

async fn cleanup(State(h): State<App>, Query(q): Query<CleanupQuery>) -> Response {
    let e = h.cur();
    match tokio::task::spawn_blocking(move || e.cleanup(q.dry)).await.unwrap() {
        Ok((takes, files, bytes)) => Json(serde_json::json!({ "takes": takes, "files": files, "bytes": bytes })).into_response(),
        Err(err) => fail(StatusCode::INTERNAL_SERVER_ERROR, format!("{err:#}")),
    }
}

#[derive(Deserialize)]
struct GenerateBody {
    /// The line as written; none means every line.
    #[serde(default)]
    raw: Option<String>,
}

async fn generate(State(h): State<App>, Json(b): Json<GenerateBody>) -> Response {
    let e = h.cur();
    let n = tokio::task::spawn_blocking(move || e.generate(b.raw.as_deref())).await.unwrap();
    Json(serde_json::json!({ "lines": n })).into_response()
}

async fn redo(State(h): State<App>, Json(b): Json<RedoBody>) -> Response {
    let e = h.cur();
    if b.key.contains('/') || b.key.contains("..") {
        return StatusCode::BAD_REQUEST.into_response();
    }
    let e2 = e.clone();
    match tokio::task::spawn_blocking(move || e2.redo(&b.key)).await.unwrap() {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(err) => (StatusCode::INTERNAL_SERVER_ERROR, format!("{err:#}")).into_response(),
    }
}

async fn events(State(h): State<App>) -> Sse<impl Stream<Item = Result<Event, Infallible>>> {
    let e = h.cur();
    let rx = BroadcastStream::new(e.changed.subscribe());
    let stream = rx
        .throttle(Duration::from_millis(80))
        .map(|_| Ok(Event::default().data("changed")));
    Sse::new(stream).keep_alive(KeepAlive::default())
}

fn fail(code: StatusCode, err: impl std::fmt::Display) -> Response {
    (code, err.to_string()).into_response()
}

fn check_name(name: &str) -> Result<(), Response> {
    if persona::valid_name(name) { Ok(()) } else { Err(fail(StatusCode::BAD_REQUEST, "この名前は使えません")) }
}

#[derive(Deserialize)]
struct NameBody {
    name: String,
    /// Opening the sample script: it and those who speak in it are put first, if they are not there.
    #[serde(default)]
    sample: bool,
}

async fn persona_create(State(h): State<App>, Json(b): Json<NameBody>) -> Response {
    let e = h.cur();
    match e.personas.create(b.name.trim()) {
        Ok(()) => {
            e.personas_changed();
            Json(e.personas.view(b.name.trim())).into_response()
        }
        Err(err) => fail(StatusCode::BAD_REQUEST, format!("{err:#}")),
    }
}

async fn persona_get(State(h): State<App>, Path(name): Path<String>) -> Response {
    let e = h.cur();
    if let Err(r) = check_name(&name) { return r; }
    if !e.personas.exists(&name) {
        return fail(StatusCode::NOT_FOUND, "ペルソナが見つかりません");
    }
    let root = h.set.root();
    let who = name.clone();
    // The scripts that have this persona's lines, and how many.
    let used = tokio::task::spawn_blocking(move || {
        library::list(&root)
            .into_iter()
            .filter_map(|f| {
                let t = engine::read_script(&root.join(&f)).ok()?;
                let n = script::parse(&t).iter().filter(|l| l.speaker.as_deref() == Some(who.as_str())).count();
                (n > 0).then(|| serde_json::json!({ "path": f, "lines": n }))
            })
            .collect::<Vec<_>>()
    })
    .await
    .unwrap_or_default();
    let mut v = serde_json::to_value(e.personas.view(&name)).unwrap();
    v["used"] = serde_json::json!(used);
    Json(v).into_response()
}

#[derive(Deserialize)]
struct PersonaPatch {
    voice_caption: Option<String>,
    sample: Option<String>,
    model: Option<String>,
    params: Option<serde_json::Value>,
    free: Option<Vec<String>>,
    /// A picture's id from /api/images; "" for none.
    image: Option<String>,
    color: Option<u8>,
}

async fn persona_update(State(h): State<App>, Path(name): Path<String>, Json(b): Json<PersonaPatch>) -> Response {
    let e = h.cur();
    if let Err(r) = check_name(&name) { return r; }
    // The line written to try it changes no voice: nothing to work out again.
    let voice = b.voice_caption.is_some() || b.sample.is_some() || b.model.is_some() || b.params.is_some();
    let look = b.image.is_some() || b.color.is_some();
    if let Some(id) = &b.image && let Err(err) = e.personas.set_image(&name, id) {
        return fail(StatusCode::BAD_REQUEST, format!("{err:#}"));
    }
    if let Some(k) = b.color && let Err(err) = e.personas.set_color(&name, k) {
        return fail(StatusCode::BAD_REQUEST, format!("{err:#}"));
    }
    match e.personas.update(&name, b.voice_caption, b.sample, b.model, b.params, b.free) {
        Ok(()) if !voice && !look => StatusCode::NO_CONTENT.into_response(),
        Ok(()) => { e.personas_changed(); StatusCode::NO_CONTENT.into_response() }
        Err(err) => fail(StatusCode::INTERNAL_SERVER_ERROR, format!("{err:#}")),
    }
}

#[derive(Deserialize)]
struct KeepBody {
    /// The candidate in hand, not decided on yet: it stays.
    keep: Option<u64>,
}

async fn persona_candidates(State(h): State<App>, Path(name): Path<String>, b: Option<Json<KeepBody>>) -> Response {
    let e = h.cur();
    if let Err(r) = check_name(&name) { return r; }
    let model = match e.persona_model(&name) {
        Ok(m) => m,
        Err(why) => return fail(StatusCode::SERVICE_UNAVAILABLE, why),
    };
    match e.personas.ask_candidates(&name, b.and_then(|b| b.keep)) {
        Ok(true) => {}
        Ok(false) => return StatusCode::NO_CONTENT.into_response(),
        Err(err) => return fail(StatusCode::BAD_REQUEST, format!("{err:#}")),
    }
    // The script open when it is told may be another one by then.
    let tell = move || { let _ = h.cur().changed.send(()); };
    tell();
    tokio::spawn(async move {
        // Candidates are made with the persona's model, so it may be fetched and loaded first.
        let started = e.with_model(&model, || e.personas.start_candidates(&name, e.backend.clone(), model.clone(), tell.clone())).await;
        if let Err(why) = started {
            e.personas.refuse_candidates(&name, why);
        }
        tell();
    });
    StatusCode::NO_CONTENT.into_response()
}

async fn persona_clear(State(h): State<App>, Path(name): Path<String>) -> Response {
    let e = h.cur();
    if let Err(r) = check_name(&name) { return r; }
    match e.personas.clear_candidates(&name) {
        Ok(()) => { let _ = e.changed.send(()); StatusCode::NO_CONTENT.into_response() }
        Err(err) => fail(StatusCode::INTERNAL_SERVER_ERROR, format!("{err:#}")),
    }
}

#[derive(Deserialize)]
struct TrialBody {
    /// Read in this candidate's voice; none for the persona's own.
    seed: Option<u64>,
    /// The adjustments tried on the page; none for the persona's own.
    params: Option<serde_json::Value>,
    #[serde(default)]
    direction: String,
    text: String,
}

#[derive(Deserialize)]
struct TrialsBody {
    seed: Option<u64>,
    params: Option<serde_json::Value>,
    /// (direction, words) of each trial line.
    lines: Vec<(String, String)>,
}

/// The trial lines made already, as their addresses.
async fn persona_trials(State(h): State<App>, Path(name): Path<String>, Json(b): Json<TrialsBody>) -> Response {
    let e = h.cur();
    if let Err(r) = check_name(&name) { return r; }
    let have: Vec<Option<String>> = b.lines.iter().map(|(d, t)| e.trial_made(&name, b.seed, b.params.clone(), d, t)).collect();
    Json(serde_json::json!({ "have": have })).into_response()
}

/// A trial line read in the persona's voice (made the first time it is asked for).
async fn persona_trial(State(h): State<App>, Path(name): Path<String>, Json(b): Json<TrialBody>) -> Response {
    let e = h.cur();
    if let Err(r) = check_name(&name) { return r; }
    // Goes on though the page that asked is closed: left halfway, it would hold the queue for good.
    match tokio::spawn(async move { e.trial(&name, b.seed, b.params, &b.direction, &b.text).await }).await.unwrap_or_else(|e| Err(e.to_string())) {
        Ok(url) => Json(serde_json::json!({ "url": url })).into_response(),
        Err(why) => fail(StatusCode::SERVICE_UNAVAILABLE, why),
    }
}

#[derive(Deserialize)]
struct FixBody {
    seed: u64,
    /// The adjustments tried with it, to go with it: as a persona's are changed.
    params: Option<serde_json::Value>,
}

async fn persona_fix(State(h): State<App>, Path(name): Path<String>, Json(b): Json<FixBody>) -> Response {
    let e = h.cur();
    if let Err(r) = check_name(&name) { return r; }
    match e.personas.fix(&name, b.seed, b.params) {
        Ok(()) => { e.personas_changed(); StatusCode::NO_CONTENT.into_response() }
        Err(err) => fail(StatusCode::BAD_REQUEST, format!("{err:#}")),
    }
}

#[derive(Deserialize)]
struct HoldBody {
    seed: u64,
    on: bool,
}

async fn persona_hold(State(h): State<App>, Path(name): Path<String>, Json(b): Json<HoldBody>) -> Response {
    let e = h.cur();
    if let Err(r) = check_name(&name) { return r; }
    match e.personas.hold(&name, b.seed, b.on) {
        Ok(()) => { let _ = e.changed.send(()); StatusCode::NO_CONTENT.into_response() }
        Err(err) => fail(StatusCode::BAD_REQUEST, format!("{err:#}")),
    }
}

/// A recording brought in among the persona's candidates: the wav as the body, its first name in
/// `X-File-Name` (percent-encoded).
async fn persona_voice(State(h): State<App>, Path(name): Path<String>, headers: axum::http::HeaderMap, body: axum::body::Bytes) -> Response {
    let e = h.cur();
    if let Err(r) = check_name(&name) { return r; }
    if !e.personas.exists(&name) {
        return fail(StatusCode::NOT_FOUND, "ペルソナが見つかりません");
    }
    let file = headers.get("x-file-name").and_then(|v| v.to_str().ok()).map(percent_decode).unwrap_or_default();
    match e.personas.bring_voice(&name, &body, &file) {
        Ok(()) => { let _ = e.changed.send(()); StatusCode::NO_CONTENT.into_response() }
        Err(err) => fail(StatusCode::BAD_REQUEST, format!("{err:#}")),
    }
}

fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(x) = u8::from_str_radix(&s[i + 1..i + 3], 16) { out.push(x); i += 3; continue; }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

async fn persona_unfix(State(h): State<App>, Path(name): Path<String>) -> Response {
    let e = h.cur();
    if let Err(r) = check_name(&name) { return r; }
    match e.personas.unfix(&name) {
        Ok(()) => { e.personas_changed(); StatusCode::NO_CONTENT.into_response() }
        Err(err) => fail(StatusCode::INTERNAL_SERVER_ERROR, format!("{err:#}")),
    }
}

async fn persona_duplicate(State(h): State<App>, Path(name): Path<String>) -> Response {
    let e = h.cur();
    if let Err(r) = check_name(&name) { return r; }
    match e.personas.duplicate(&name) {
        Ok(new) => {
            e.personas_changed();
            Json(serde_json::json!({ "name": new })).into_response()
        }
        Err(err) => fail(StatusCode::BAD_REQUEST, format!("{err:#}")),
    }
}

async fn persona_rename(State(h): State<App>, Path(name): Path<String>, Json(b): Json<NameBody>) -> Response {
    let e = h.cur();
    if let Err(r) = check_name(&name) { return r; }
    let new = b.name.trim().to_string();
    if let Err(err) = e.personas.rename(&name, &new) {
        return fail(StatusCode::BAD_REQUEST, format!("{err:#}"));
    }
    let e2 = e.clone();
    let root = h.set.root();
    // The open script, then every other script under the root: one persona, one name everywhere.
    let r = tokio::task::spawn_blocking(move || -> anyhow::Result<(usize, usize, Vec<String>)> {
        let mut lines = e2.rename_speaker(&name, &new)?;
        let mut left = Vec::new();
        let mut scripts = usize::from(lines > 0);
        let open = e2.script_path().to_path_buf();
        for f in library::list(&root) {
            let p = root.join(&f);
            if p == open {
                continue;
            }
            // One that cannot be read (in another encoding, say) does not keep the name from the others.
            let Ok(n) = engine::rename_speaker_in_file(&p, &name, &new) else { left.push(f); continue };
            lines += n;
            scripts += usize::from(n > 0);
        }
        Ok((lines, scripts, left))
    })
    .await
    .unwrap();
    e.personas_changed();
    match r {
        Ok((lines, scripts, left)) => Json(serde_json::json!({ "lines": lines, "scripts": scripts, "left": left })).into_response(),
        Err(err) => fail(StatusCode::INTERNAL_SERVER_ERROR, format!("{err:#}")),
    }
}

async fn persona_image(State(h): State<App>, Path(name): Path<String>, headers: axum::http::HeaderMap, body: axum::body::Bytes) -> Response {
    let e = h.cur();
    if let Err(r) = check_name(&name) { return r; }
    if !e.personas.exists(&name) {
        return fail(StatusCode::NOT_FOUND, "ペルソナが見つかりません");
    }
    let ext = match headers.get(header::CONTENT_TYPE).and_then(|v| v.to_str().ok()).unwrap_or("") {
        "image/png" => "png",
        "image/jpeg" => "jpg",
        "image/webp" => "webp",
        "image/gif" => "gif",
        _ => return fail(StatusCode::BAD_REQUEST, "使える画像は png、jpg、webp、gif です"),
    };
    // Kept among the shared pictures, and worn.
    match e.personas.add_image(ext, &body).and_then(|id| e.personas.set_image(&name, &id)) {
        Ok(()) => { e.personas_changed(); StatusCode::NO_CONTENT.into_response() }
        Err(err) => fail(StatusCode::INTERNAL_SERVER_ERROR, format!("{err:#}")),
    }
}

async fn persona_image_clear(State(h): State<App>, Path(name): Path<String>) -> Response {
    let e = h.cur();
    if let Err(r) = check_name(&name) { return r; }
    match e.personas.set_image(&name, "") {
        Ok(()) => { e.personas_changed(); StatusCode::NO_CONTENT.into_response() }
        Err(err) => fail(StatusCode::INTERNAL_SERVER_ERROR, format!("{err:#}")),
    }
}

async fn images_list(State(h): State<App>) -> Response {
    Json(h.cur().personas.images()).into_response()
}

async fn image_remove(State(h): State<App>, Path(file): Path<String>) -> Response {
    let e = h.cur();
    match e.personas.remove_image(&format!("images/{file}")) {
        Ok(()) => { e.personas_changed(); StatusCode::NO_CONTENT.into_response() }
        Err(err) => fail(StatusCode::BAD_REQUEST, format!("{err:#}")),
    }
}

async fn persona_delete(State(h): State<App>, Path(name): Path<String>) -> Response {
    let e = h.cur();
    if let Err(r) = check_name(&name) { return r; }
    if !e.personas.exists(&name) {
        return fail(StatusCode::NOT_FOUND, "ペルソナが見つかりません");
    }
    match e.personas.discard(&name) {
        Ok(()) => { e.personas_changed(); StatusCode::NO_CONTENT.into_response() }
        Err(err) => fail(StatusCode::INTERNAL_SERVER_ERROR, format!("{err:#}")),
    }
}

#[derive(Deserialize)]
struct GapBody {
    dialogue: usize,
    /// Seconds; null puts back the default.
    gap: Option<f64>,
}

async fn set_gap(State(h): State<App>, Json(b): Json<GapBody>) -> Response {
    match h.cur().set_gap(b.dialogue, b.gap) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(err) => fail(StatusCode::BAD_REQUEST, format!("{err:#}")),
    }
}

/// Whether a host, with a port or without, is this computer.
fn local(a: &str) -> bool {
    let host = a.rsplit_once(':').filter(|(_, p)| p.bytes().all(|b| b.is_ascii_digit())).map_or(a, |(h, _)| h);
    ["127.0.0.1", "localhost", "[::1]"].iter().any(|l| host.eq_ignore_ascii_case(l))
}
/// Whether an address leads to this computer.
pub(crate) fn is_here(url: &str) -> bool {
    url.trim().split_once("://").is_some_and(|(_, r)| local(r.split(['/', '?', '#', '\\']).next().unwrap_or_default()))
}

/// Whether a request is this app's own: its Host is local (else a site whose name was pointed at
/// 127.0.0.1 could read everything), and its Origin, sent by browsers, is that very host and port
/// (else any open page could post here, another program's page on this computer too). What a browser
/// says comes from another page is refused, but for a link followed to the page itself. Agents and
/// command lines send neither.
fn from_here(headers: &axum::http::HeaderMap, page: bool) -> bool {
    let said = |name: &str| headers.get(name).map(|v| v.to_str().unwrap_or("?"));
    let host = said("host");
    host.is_none_or(local)
        && said("origin").is_none_or(|o| o.strip_prefix("http://").is_some_and(|o| host.is_some_and(|h| o.eq_ignore_ascii_case(h))))
        && (matches!(said("sec-fetch-site"), None | Some("same-origin" | "none"))
            || (page && said("sec-fetch-mode") == Some("navigate") && said("sec-fetch-dest") == Some("document")))
}

async fn local_only(req: axum::extract::Request, next: axum::middleware::Next) -> Response {
    let page = req.uri().path() == "/";
    let mut r = if from_here(req.headers(), page) { next.run(req).await } else { fail(StatusCode::FORBIDDEN, "origin") };
    let h = r.headers_mut();
    for (k, v) in [("x-content-type-options", "nosniff"), ("cross-origin-resource-policy", "same-origin"), ("referrer-policy", "no-referrer")] {
        h.insert(k, axum::http::HeaderValue::from_static(v));
    }
    // A picture or another file of a persona given by someone, opened by itself, runs nothing.
    let policy = if page { PAGE_POLICY } else { "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; sandbox" };
    h.insert(header::CONTENT_SECURITY_POLICY, axum::http::HeaderValue::from_static(policy));
    r
}

/// What the page may run and load: its own files, and what it made itself. A script that got in by a
/// name or a line of someone's file is not run.
const PAGE_POLICY: &str = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/// MCP over Streamable HTTP: one JSON-RPC message (or a batch) in, the answer as JSON.
async fn mcp_post(State(h): State<App>, Json(msg): Json<serde_json::Value>) -> Response {
    let out = match msg {
        serde_json::Value::Array(batch) => {
            let mut v = Vec::new();
            for m in batch {
                if let Some(r) = mcp::handle(h.port, m).await {
                    v.push(r);
                }
            }
            if v.is_empty() { None } else { Some(serde_json::Value::Array(v)) }
        }
        m => mcp::handle(h.port, m).await,
    };
    match out {
        Some(v) => Json(v).into_response(),
        None => StatusCode::ACCEPTED.into_response(),
    }
}

#[derive(Deserialize)]
struct PinBody {
    dialogue: usize,
    /// Seconds from the start; null lets the line follow the one above again.
    at: Option<f64>,
}

async fn set_pin(State(h): State<App>, Json(b): Json<PinBody>) -> Response {
    match h.cur().set_pin(b.dialogue, b.at) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(err) => fail(StatusCode::BAD_REQUEST, format!("{err:#}")),
    }
}

#[derive(Deserialize)]
struct VideoQuery {
    name: String,
    seconds: Option<f64>,
}

/// The reference video, sent as the request's body. Kept in `<台本>.media/` beside the script,
/// so the script's folder holds everything it uses.
async fn put_video(State(h): State<App>, Query(q): Query<VideoQuery>, body: axum::body::Body) -> Response {
    use tokio::io::AsyncWriteExt;
    let name: String = q.name.chars().map(|c| if r#"\/:*?"<>|"#.contains(c) || c.is_control() { '_' } else { c }).collect();
    if name.is_empty() || name.starts_with('.') {
        return fail(StatusCode::BAD_REQUEST, "この名前の動画は配置できません");
    }
    let e = h.cur();
    let rel = format!("{}.media/{name}", e.script_stem());
    let dir = match e.media_dir() {
        Ok(d) => d,
        Err(err) => return fail(StatusCode::INTERNAL_SERVER_ERROR, format!("{err:#}")),
    };
    let (path, tmp) = (dir.join(&name), dir.join(format!("{name}.part")));
    let run = async {
        let _ = tokio::fs::remove_file(&tmp).await;
        let mut f = tokio::fs::File::create_new(&tmp).await?;
        let mut st = body.into_data_stream();
        while let Some(chunk) = st.next().await {
            f.write_all(&chunk.map_err(std::io::Error::other)?).await?;
        }
        f.flush().await?;
        tokio::fs::rename(&tmp, &path).await?;
        anyhow::Ok(())
    };
    if let Err(err) = run.await {
        let _ = tokio::fs::remove_file(&tmp).await;
        return fail(StatusCode::INTERNAL_SERVER_ERROR, format!("{err:#}"));
    }
    match e.set_video(Some(rel), q.seconds) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(err) => fail(StatusCode::INTERNAL_SERVER_ERROR, format!("{err:#}")),
    }
}

/// Takes the video off the timeline. The file stays where it is.
async fn drop_video(State(h): State<App>) -> Response {
    match h.cur().set_video(None, None) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(err) => fail(StatusCode::INTERNAL_SERVER_ERROR, format!("{err:#}")),
    }
}

#[derive(Deserialize)]
struct SoundQuery {
    name: String,
    seconds: f64,
    lane: u32,
    start: f64,
}

/// A sound for the timeline, sent as the body: a wav the page made from whatever it read.
/// Kept in `<台本>.media/` beside the script, under a name not taken yet.
async fn put_sound(State(h): State<App>, Query(q): Query<SoundQuery>, body: axum::body::Bytes) -> Response {
    let base: String = q.name.chars().map(|c| if r#"\/:*?"<>|"#.contains(c) || c.is_control() { '_' } else { c }).collect();
    let stem = std::path::Path::new(&base).file_stem().map(|x| x.to_string_lossy().into_owned()).unwrap_or_default();
    let stem = stem.trim_start_matches('.');
    if stem.is_empty() || export::read_wav(&body).is_err() || !(q.seconds > 0.0 && q.seconds.is_finite() && q.start.is_finite()) {
        return fail(StatusCode::BAD_REQUEST, "この音声は配置できません");
    }
    let e = h.cur();
    let dir = match e.media_dir() {
        Ok(d) => d,
        Err(err) => return fail(StatusCode::INTERNAL_SERVER_ERROR, format!("{err:#}")),
    };
    let mut name = format!("{stem}.wav");
    let mut n = 2;
    while dir.join(&name).exists() {
        name = format!("{stem}_{n}.wav");
        n += 1;
    }
    if let Err(err) = engine::write_atomic(&dir.join(&name), &body) {
        return fail(StatusCode::INTERNAL_SERVER_ERROR, format!("{err:#}"));
    }
    let rel = format!("{}.media/{name}", e.script_stem());
    match e.add_sound(rel, stem.to_string(), q.seconds, q.lane, q.start) {
        Ok(id) => Json(serde_json::json!({ "id": id })).into_response(),
        Err(err) => fail(StatusCode::INTERNAL_SERVER_ERROR, format!("{err:#}")),
    }
}

async fn patch_sound(State(h): State<App>, Path(id): Path<String>, Json(v): Json<serde_json::Value>) -> Response {
    match h.cur().patch_sound(&id, &v) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(err) => fail(StatusCode::BAD_REQUEST, format!("{err:#}")),
    }
}

async fn delete_sound(State(h): State<App>, Path(id): Path<String>) -> Response {
    match h.cur().delete_sound(&id) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(err) => fail(StatusCode::BAD_REQUEST, format!("{err:#}")),
    }
}

#[derive(Deserialize)]
struct LaneBody {
    key: String,
    #[serde(flatten)]
    lane: sidecar::Lane,
}

async fn set_lane(State(h): State<App>, Json(b): Json<LaneBody>) -> Response {
    match h.cur().set_lane(&b.key, b.lane) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(err) => fail(StatusCode::BAD_REQUEST, format!("{err:#}")),
    }
}

#[derive(Deserialize)]
struct LineGainBody {
    dialogue: usize,
    gain: Option<f64>,
}

async fn set_line_gain(State(h): State<App>, Json(b): Json<LineGainBody>) -> Response {
    match h.cur().set_line_gain(b.dialogue, b.gain) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(err) => fail(StatusCode::BAD_REQUEST, format!("{err:#}")),
    }
}

#[derive(Deserialize)]
struct LineSpeedBody {
    dialogues: Vec<usize>,
    speed: Option<f64>,
}

async fn set_line_speed(State(h): State<App>, Json(b): Json<LineSpeedBody>) -> Response {
    match h.cur().set_line_speed(&b.dialogues, b.speed) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(err) => fail(StatusCode::BAD_REQUEST, format!("{err:#}")),
    }
}

async fn set_timeline(State(h): State<App>, Json(t): Json<sidecar::Timeline>) -> Response {
    match h.cur().set_timeline(t) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(err) => fail(StatusCode::BAD_REQUEST, format!("{err:#}")),
    }
}

#[derive(Deserialize)]
struct MediaQuery {
    f: String,
}

async fn media_file(State(h): State<App>, Query(q): Query<MediaQuery>, req: axum::extract::Request) -> Response {
    let Some(path) = h.cur().media_path(&q.f) else { return StatusCode::NOT_FOUND.into_response() };
    match tower_http::services::ServeFile::new_with_mime(path, &"audio/wav".parse().unwrap()).try_call(req).await {
        Ok(r) => r.into_response(),
        Err(_) => StatusCode::NOT_FOUND.into_response(),
    }
}

async fn video_file(State(h): State<App>, req: axum::extract::Request) -> Response {
    let Some(path) = h.cur().video_path() else { return StatusCode::NOT_FOUND.into_response() };
    match tower_http::services::ServeFile::new(path).try_call(req).await {
        Ok(r) => r.into_response(),
        Err(err) => fail(StatusCode::INTERNAL_SERVER_ERROR, err),
    }
}

#[derive(Deserialize)]
struct ExportAsk {
    /// The files apart, to `dir`, rather than one file.
    #[serde(default)]
    split: bool,
    dir: Option<String>,
    /// What is written may take the place of a file or a folder of its name in the folder chosen.
    #[serde(default)]
    replace: bool,
}

/// The folder the open script is written out to: the one chosen for it last, else
/// `<台本>.export/` beside it. Each script has its own, so two never write over each other.
fn export_dir_of(h: &App) -> PathBuf {
    let own = h.cur().export_dir();
    read_settings(&h.set.data)["export"]["dirs"][own.to_string_lossy().as_ref()].as_str().map(PathBuf::from).unwrap_or(own)
}

/// What the export window shows before anything is written: the last choice and its folder.
async fn export_info(State(h): State<App>) -> Response {
    let saved = read_settings(&h.set.data)["export"].clone();
    Json(serde_json::json!({ "split": saved["split"].as_bool().unwrap_or(false), "dir": export_dir_of(&h) })).into_response()
}

/// Asked with nothing (null), as an agent does: everything, to `<台本>.export/`, and the choice of the window stays as it was.
async fn export_wav(State(h): State<App>, ask: Option<Json<Option<ExportAsk>>>) -> Response {
    let e = h.cur();
    let e2 = e.clone();
    let ask = ask.and_then(|Json(a)| a);
    let split = ask.as_ref().is_some_and(|a| a.split);
    let dir = if let Some(ask) = &ask {
        // Typed as on the settings page; a folder not there yet is made, inside one that is.
        let typed = ask.dir.clone().unwrap_or_default();
        let d = match typed.trim() {
            "" => export_dir_of(&h),
            t => match typed_dir(t) {
                Ok(d) => d,
                // A file of that name is there: opened as a folder later, it would be run.
                Err(err) if std::path::Path::new(t).exists() => return fail(StatusCode::BAD_REQUEST, err),
                Err(err) => match std::path::Path::new(t).parent().map(|p| typed_dir(&p.to_string_lossy())) {
                    Some(Ok(p)) => p.join(std::path::Path::new(t).file_name().unwrap_or_default()),
                    _ => return fail(StatusCode::BAD_REQUEST, err),
                },
            },
        };
        // In a folder of the owner's own, a file or a folder of that name may be anything: asked first.
        let made = if split { e.export_into(true, &d) } else { d.join(e.export_name()) };
        if !ask.replace && d != e.export_dir() && made.exists() {
            let name = made.file_name().unwrap_or_default().to_string_lossy().into_owned();
            return fail(StatusCode::CONFLICT, if split { format!("「{name}」というフォルダはすでにあります") } else { format!("「{name}」はすでにあります") });
        }
        Some(d)
    } else {
        None
    };
    let to = dir.clone();
    let made = match tokio::task::spawn_blocking(move || e2.export(to.as_deref().map(|d| (split, d)))).await.unwrap() {
        Ok(x) => x,
        Err(err) => return fail(StatusCode::BAD_REQUEST, format!("{err:#}")),
    };
    // The choice is kept once something was written there.
    if ask.is_some() {
        let mut keep = read_settings(&h.set.data)["export"].clone();
        if !keep.is_object() {
            keep = serde_json::json!({});
        }
        keep["split"] = serde_json::json!(split);
        if let Some(d) = &dir {
            if !keep["dirs"].is_object() {
                keep["dirs"] = serde_json::json!({});
            }
            keep["dirs"][e.export_dir().to_string_lossy().as_ref()] = serde_json::json!(d);
        }
        if let Err(err) = write_setting(&h.set.data, "export", keep) {
            return fail(StatusCode::INTERNAL_SERVER_ERROR, err);
        }
    }
    Json(made).into_response()
}

#[derive(serde::Serialize)]
struct ScriptList {
    /// The root folder.
    root: String,
    current: String,
    scripts: Vec<String>,
    /// When each was last changed, in milliseconds.
    changed: std::collections::HashMap<String, u64>,
    /// Every folder, empty ones too.
    dirs: Vec<String>,
    /// The order the hand left things in, per folder.
    order: library::Order,
    /// The three last changed, newest first, for the home page.
    recent: Vec<Recent>,
}

#[derive(serde::Serialize)]
struct Recent {
    path: String,
    /// The first lines of dialogue, as (speaker, words).
    lines: Vec<(String, String)>,
    /// Lines of dialogue without a voice under the conditions of now.
    pending: Option<usize>,
}

/// Every script under the root, as paths relative to it.
async fn scripts(State(h): State<App>) -> Response {
    let e = h.cur();
    let root = h.set.root();
    let path = e.script_path().to_path_buf();
    let current = library::rel(&root, &path).unwrap_or_default();
    let open_pending = {
        let s = e.state();
        s.lines_waiting + s.lines_generating
    };
    let cur = current.clone();
    let personas = h.set.personas().dir.clone();
    let eng = e.clone();
    let list = tokio::task::spawn_blocking(move || {
        let names = library::list(&root);
        let changed: std::collections::HashMap<_, _> = names.iter().filter_map(|n| Some((n.clone(), library::changed(&root.join(n))?))).collect();
        let mut by_time: Vec<(u64, String)> = changed.iter().map(|(n, t)| (*t, n.clone())).collect();
        by_time.sort_by(|a, b| b.cmp(a));
        let recent = by_time
            .into_iter()
            .take(4)
            .map(|(_, n)| {
                let text = engine::read_script(&root.join(&n)).unwrap_or_default();
                let lines = script::parse(&text)
                    .into_iter()
                    .filter_map(|l| {
                        let who = l.speaker.clone()?;
                        let words = script::written_words(&l.body);
                        (!words.is_empty()).then_some((who, words))
                    })
                    .take(3)
                    .collect();
                let pending = if n == cur { Some(open_pending) } else { eng.pending_in(&root.join(&n)) };
                Recent { path: n, lines, pending }
            })
            .collect();
        // The personas' own folder may sit in the root: it is not a folder of scripts.
        let dirs = match library::rel(&root, &personas) {
            Some(pr) => library::dirs(&root).into_iter().filter(|d| d != &pr && !d.starts_with(&format!("{pr}/"))).collect(),
            None => library::dirs(&root),
        };
        let order = library::order(&root);
        ScriptList { root: root.display().to_string(), current: cur, scripts: names, changed, dirs, order, recent }
    })
    .await
    .unwrap();
    Json(list).into_response()
}

#[derive(Deserialize)]
struct SearchQuery {
    q: String,
}

async fn search(State(h): State<App>, Query(q): Query<SearchQuery>) -> Response {
    let root = h.set.root();
    let hits = tokio::task::spawn_blocking(move || library::search(&root, &q.q, 30)).await.unwrap();
    Json(hits).into_response()
}

/// Rename the open script, with its takes, and keep working on it under the new name.
async fn rename_script(State(h): State<App>, Json(b): Json<NameBody>) -> Response {
    let stem = b.name.trim().trim_end_matches(".txt").to_string();
    if !library::valid_file_name(&stem) {
        return fail(StatusCode::BAD_REQUEST, "この名前は使えません（/ や : などの記号は使えません）");
    }
    let old = h.cur();
    let from = old.script_path().to_path_buf();
    if from.file_stem().is_some_and(|s| s.to_string_lossy() == stem) {
        return StatusCode::NO_CONTENT.into_response();
    }
    old.close();
    let (path, err) = match Engine::rename_files(&from, &stem) {
        Ok(to) => (to, None),
        Err(e) => (from, Some(format!("{e:#}"))),
    };
    match h.set.start(path) {
        Ok(new) => {
            *h.cur.write().unwrap() = new;
            let _ = old.changed.send(());
            match err {
                None => StatusCode::NO_CONTENT.into_response(),
                Some(e) => fail(StatusCode::CONFLICT, e),
            }
        }
        Err(e) => fail(StatusCode::INTERNAL_SERVER_ERROR, format!("{e:#}")),
    }
}

/// A copy of a script (a path relative to the root), just under it in the sidebar's order.
async fn duplicate_script(State(h): State<App>, Json(b): Json<NameBody>) -> Response {
    let root = h.set.root();
    let from = match library::resolve(&root, &b.name) {
        Ok(p) if p.is_file() => p,
        _ => return fail(StatusCode::NOT_FOUND, format!("「{}」が見つかりません", b.name)),
    };
    let src = from.clone();
    match tokio::task::spawn_blocking(move || Engine::copy_files(&src)).await.map_err(anyhow::Error::from).and_then(|r| r) {
        Ok(to) => Json(serde_json::json!({ "name": library::rel(&root, &to) })).into_response(),
        Err(e) => fail(StatusCode::INTERNAL_SERVER_ERROR, format!("{e:#}")),
    }
}

#[derive(Deserialize)]
struct MoveBody {
    /// Scripts, as paths relative to the root.
    items: Vec<String>,
    /// The folder they go into, relative to the root ("" the root).
    to: String,
}

/// Move scripts, with their takes, into another folder. The open script goes on being worked on
/// where it now is. Those that cannot move (the name taken there) stay, and are said.
async fn move_scripts(State(h): State<App>, Json(b): Json<MoveBody>) -> Response {
    let to = match library::resolve_dir(&h.set.root(), &b.to) {
        Ok(p) if p.is_dir() => p,
        Ok(_) => return fail(StatusCode::NOT_FOUND, "フォルダが見つかりません"),
        Err(e) => return fail(StatusCode::BAD_REQUEST, e),
    };
    let mut errs = Vec::new();
    for item in &b.items {
        let from = match library::resolve(&h.set.root(), item) {
            Ok(p) if p.is_file() => p,
            _ => {
                errs.push(format!("「{item}」が見つかりません"));
                continue;
            }
        };
        let old = h.cur();
        if from == old.script_path() {
            old.close();
            let (path, err) = match Engine::move_files(&from, &to) {
                Ok(p) => (p, None),
                Err(e) => (from, Some(format!("{e:#}"))),
            };
            match h.set.start(path) {
                Ok(new) => {
                    *h.cur.write().unwrap() = new;
                    let _ = old.changed.send(());
                }
                Err(e) => return fail(StatusCode::INTERNAL_SERVER_ERROR, format!("{e:#}")),
            }
            errs.extend(err);
        } else if let Err(e) = Engine::move_files(&from, &to) {
            errs.push(format!("{e:#}"));
        }
    }
    if errs.is_empty() { StatusCode::NO_CONTENT.into_response() } else { fail(StatusCode::CONFLICT, errs.join("\n")) }
}

/// A new folder under the root (a path relative to it), for scripts to be put in.
async fn new_folder(State(h): State<App>, Json(b): Json<NameBody>) -> Response {
    let p = match library::resolve_dir(&h.set.root(), &b.name) {
        Ok(p) => p,
        Err(e) => return fail(StatusCode::BAD_REQUEST, e),
    };
    if p == h.set.root() || p.exists() {
        return fail(StatusCode::CONFLICT, "同じ名前のものがすでにあります");
    }
    match std::fs::create_dir_all(&p) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => fail(StatusCode::INTERNAL_SERVER_ERROR, format!("{e:#}")),
    }
}

/// Work goes on with another script: the one open now is let go, pages listening are told.
fn switch_to(h: &App, old: &Arc<Engine>, path: PathBuf) -> Result<(), String> {
    let new = h.set.start(path).map_err(|e| format!("{e:#}"))?;
    *h.cur.write().unwrap() = new;
    let _ = old.changed.send(());
    Ok(())
}

#[derive(Deserialize)]
struct RenameBody {
    /// A script ("a/b.txt") or a folder ("a/b"), relative to the root.
    from: String,
    /// Its new name, in the same folder.
    name: String,
    #[serde(default)]
    dir: bool,
}

/// Rename any script or folder under the root. The open script goes on being worked on under its
/// new name (or in its folder's new name). The order kept for the sidebar follows.
async fn rename_any(State(h): State<App>, Json(b): Json<RenameBody>) -> Response {
    let root = h.set.root();
    let name = b.name.trim().trim_end_matches(".txt").to_string();
    if !library::valid_file_name(&name) {
        return fail(StatusCode::BAD_REQUEST, "この名前は使えません（/ や : などの記号は使えません）");
    }
    let old = h.cur();
    let cur = old.script_path().to_path_buf();
    if b.dir {
        let from = match library::resolve_dir(&root, &b.from) {
            Ok(p) if p.is_dir() && p != root => p,
            _ => return fail(StatusCode::NOT_FOUND, "フォルダが見つかりません"),
        };
        let to = from.with_file_name(&name);
        if to == from {
            return StatusCode::NO_CONTENT.into_response();
        }
        if to.exists() {
            return fail(StatusCode::CONFLICT, format!("「{name}」はすでにあります"));
        }
        let inside = cur.starts_with(&from);
        if inside {
            old.close();
        }
        if let Err(e) = std::fs::rename(&from, &to) {
            if inside {
                let _ = switch_to(&h, &old, cur);
            }
            return fail(StatusCode::CONFLICT, format!("名前を変更できません: {e}"));
        }
        let (fr, tr) = (library::rel(&root, &from).unwrap_or_default(), library::rel(&root, &to).unwrap_or_default());
        library::order_moved_dir(&root, &fr, &tr);
        if inside {
            let moved = to.join(cur.strip_prefix(&from).unwrap());
            if let Err(e) = switch_to(&h, &old, moved) {
                return fail(StatusCode::INTERNAL_SERVER_ERROR, e);
            }
        }
        return StatusCode::NO_CONTENT.into_response();
    }
    let from = match library::resolve(&root, &b.from) {
        Ok(p) if p.is_file() => p,
        _ => return fail(StatusCode::NOT_FOUND, "台本が見つかりません"),
    };
    let is_cur = from == cur;
    if is_cur {
        old.close();
    }
    let (path, err) = match Engine::rename_files(&from, &name) {
        Ok(to) => (to, None),
        Err(e) => (from.clone(), Some(format!("{e:#}"))),
    };
    if err.is_none() {
        let dir = library::rel(&root, from.parent().unwrap_or(&root)).unwrap_or_default();
        let old_name = from.file_name().unwrap().to_string_lossy().into_owned();
        library::order_renamed(&root, &dir, &old_name, &format!("{name}.txt"));
    }
    if is_cur && let Err(e) = switch_to(&h, &old, path) {
        return fail(StatusCode::INTERNAL_SERVER_ERROR, e);
    }
    match err {
        None => StatusCode::NO_CONTENT.into_response(),
        Some(e) => fail(StatusCode::CONFLICT, e),
    }
}

#[derive(Deserialize)]
struct FolderMove {
    from: String,
    to: String,
}

/// A folder, with all in it, put into another folder. The open script goes on where it now is.
async fn move_folder(State(h): State<App>, Json(b): Json<FolderMove>) -> Response {
    let root = h.set.root();
    let (from, to_dir) = match (library::resolve_dir(&root, &b.from), library::resolve_dir(&root, &b.to)) {
        (Ok(f), Ok(t)) if f.is_dir() && t.is_dir() && f != root => (f, t),
        _ => return fail(StatusCode::NOT_FOUND, "フォルダが見つかりません"),
    };
    if to_dir.starts_with(&from) {
        return fail(StatusCode::BAD_REQUEST, "フォルダをそのフォルダ自身の中には移動できません");
    }
    let to = to_dir.join(from.file_name().unwrap());
    if to == from {
        return StatusCode::NO_CONTENT.into_response();
    }
    if to.exists() {
        return fail(StatusCode::CONFLICT, "移動先に同じ名前のものがすでにあります");
    }
    let old = h.cur();
    let cur = old.script_path().to_path_buf();
    let inside = cur.starts_with(&from);
    if inside {
        old.close();
    }
    if let Err(e) = std::fs::rename(&from, &to) {
        if inside {
            let _ = switch_to(&h, &old, cur);
        }
        return fail(StatusCode::CONFLICT, format!("移動できません: {e}"));
    }
    library::order_moved_dir(&root, &library::rel(&root, &from).unwrap_or_default(), &library::rel(&root, &to).unwrap_or_default());
    if inside && let Err(e) = switch_to(&h, &old, to.join(cur.strip_prefix(&from).unwrap())) {
        return fail(StatusCode::INTERNAL_SERVER_ERROR, e);
    }
    StatusCode::NO_CONTENT.into_response()
}

#[derive(Deserialize)]
struct TrashBody {
    /// Scripts ("a/b.txt") and folders ("a/b/", with the slash), relative to the root.
    items: Vec<String>,
    /// The name of the script made when none is left.
    untitled: Option<String>,
}

/// Scripts and folders taken out of the sidebar: moved, with their takes, to a folder in the root
/// the sidebar does not show, so they can be put back. When the open script goes, work goes on
/// with another (a new empty one if none is left).
async fn trash_items(State(h): State<App>, Json(b): Json<TrashBody>) -> Response {
    let root = h.set.root();
    let old = h.cur();
    let cur = old.script_path().to_path_buf();
    let mut paths = Vec::new();
    for it in &b.items {
        let p = if it.ends_with('/') { library::resolve_dir(&root, it) } else { library::resolve(&root, it) };
        match p {
            Ok(p) if p.exists() && p != root => paths.push((it.clone(), p)),
            _ => return fail(StatusCode::NOT_FOUND, format!("「{it}」が見つかりません")),
        }
    }
    let id = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0).to_string();
    let bin = library::trash_dir(&root).join(&id);
    // What is taken out is written down before anything moves: without it nothing could be put back.
    let note = |items: &[String]| engine::write_atomic(&bin.join("items.json"), serde_json::to_string(items).unwrap_or_default().as_bytes());
    if let Err(e) = own_folder(&bin).map_err(anyhow::Error::from).and_then(|_| note(&b.items)) {
        return fail(StatusCode::INTERNAL_SERVER_ERROR, format!("ゴミ箱へ移動できません：{e:#}"));
    }
    let hits_cur = paths.iter().any(|(_, p)| cur == *p || (p.is_dir() && cur.starts_with(p)));
    if hits_cur {
        old.close();
    }
    let mut done = Vec::new();
    let mut errs = Vec::new();
    for (it, p) in &paths {
        let to = bin.join(p.strip_prefix(&root).unwrap_or(p));
        let r = (|| -> anyhow::Result<()> {
            anyhow::ensure!(to.starts_with(&bin), "ゴミ箱へ移動できません");
            std::fs::create_dir_all(to.parent().unwrap())?;
            if p.is_dir() { std::fs::rename(p, &to)?; } else { Engine::move_files(p, to.parent().unwrap())?; }
            Ok(())
        })();
        match r {
            Ok(()) => done.push(it.clone()),
            Err(e) => errs.push(format!("{it}: {e:#}")),
        }
    }
    if !errs.is_empty() {
        let _ = note(&done);
    }
    if hits_cur {
        let next = if cur.exists() {
            cur
        } else {
            match library::list(&root).first() {
                Some(f) => root.join(f),
                None => {
                    // Not the name of what was just taken out: it could not be put back.
                    let untitled = b.untitled.as_deref().filter(|n| !n.contains('/') && library::resolve(&root, n).is_ok()).unwrap_or(UNTITLED);
                    let name = (1..).map(|k| if k == 1 { format!("{untitled}.txt") } else { format!("{untitled}{k}.txt") }).find(|n| !bin.join(n).exists() && !root.join(n).exists()).unwrap();
                    let p = root.join(name);
                    let _ = std::fs::write(&p, "");
                    p
                }
            }
        };
        if let Err(e) = switch_to(&h, &old, next) {
            return fail(StatusCode::INTERNAL_SERVER_ERROR, e);
        }
    }
    if errs.is_empty() {
        Json(serde_json::json!({ "id": id })).into_response()
    } else {
        fail(StatusCode::CONFLICT, errs.join("\n"))
    }
}

#[derive(Deserialize)]
struct RestoreBody {
    id: String,
}

/// What one taking-out took, put back where it was (what has a namesake there now stays out).
async fn restore_trash(State(h): State<App>, Json(b): Json<RestoreBody>) -> Response {
    let root = h.set.root();
    if b.id.is_empty() || !b.id.chars().all(|c| c.is_ascii_digit()) {
        return fail(StatusCode::BAD_REQUEST, "id");
    }
    let bin = library::trash_dir(&root).join(&b.id);
    let items: Vec<String> = std::fs::read_to_string(bin.join("items.json")).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
    // Not "all put back": the folder would be deleted with what is in it.
    if items.is_empty() {
        return fail(StatusCode::CONFLICT, format!("元の場所が分からないので、戻せません。中身は残っています：{}", bin.display()));
    }
    let mut errs = Vec::new();
    for it in &items {
        let rel = it.trim_end_matches('/');
        let r = (|| -> anyhow::Result<()> {
            let to = if it.ends_with('/') { library::resolve_dir(&root, it)? } else { library::resolve(&root, it)? };
            let from = bin.join(to.strip_prefix(&root)?);
            std::fs::create_dir_all(to.parent().unwrap())?;
            if it.ends_with('/') {
                if to.exists() { anyhow::bail!("「{rel}」はすでにあります"); }
                std::fs::rename(&from, &to)?;
            } else {
                Engine::move_files(&from, to.parent().unwrap())?;
            }
            Ok(())
        })();
        if let Err(e) = r { errs.push(format!("{e:#}")); }
    }
    if errs.is_empty() {
        let _ = std::fs::remove_dir_all(&bin);
        StatusCode::NO_CONTENT.into_response()
    } else {
        fail(StatusCode::CONFLICT, errs.join("\n"))
    }
}

#[derive(Deserialize)]
struct OrderBody {
    dir: String,
    names: Vec<String>,
}

/// The order the hand left one folder's scripts in.
async fn put_order(State(h): State<App>, Json(b): Json<OrderBody>) -> Response {
    if let Err(e) = library::resolve_dir(&h.set.root(), &b.dir) {
        return fail(StatusCode::BAD_REQUEST, e);
    }
    match library::set_order(&h.set.root(), &b.dir, b.names) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => fail(StatusCode::INTERNAL_SERVER_ERROR, format!("{e:#}")),
    }
}

/// Open another script under the root (a path relative to it), creating it if it does not exist.
async fn open_script(State(h): State<App>, Json(b): Json<NameBody>) -> Response {
    let path = match library::resolve(&h.set.root(), &b.name) {
        Ok(p) => p,
        Err(e) => return fail(StatusCode::BAD_REQUEST, e),
    };
    let [ja, en] = SAMPLES;
    let (sample, other) = if path.ends_with(en.0) { (en, ja) } else { (ja, en) };
    if b.sample && let Err(err) = put_sample(&h.set.root(), &h.set.personas().dir, sample) {
        return fail(StatusCode::INTERNAL_SERVER_ERROR, format!("{err:#}"));
    }
    let old = h.cur();
    if path == old.script_path() {
        return StatusCode::NO_CONTENT.into_response();
    }
    match h.set.start(path) {
        Ok(new) => {
            *h.cur.write().unwrap() = new;
            old.close();
            // Pages listening to the old script reload and listen to the new one.
            let _ = old.changed.send(());
        }
        Err(err) => return fail(StatusCode::INTERNAL_SERVER_ERROR, format!("{err:#}")),
    }
    // The first start puts a sample before any page has told its language. While its guide is still
    // on, the one in the other language, still as it was put, goes to the bin.
    if b.sample
        && read_settings(&h.set.data)["guide"] == true
        && untouched(&h.set.root(), other)
    {
        // The script asked for is open already: one that cannot be moved just now (a take being read) stays.
        let _ = trash_items(State(h), Json(TrashBody { items: vec![other.0.into()], untitled: None })).await;
    }
    StatusCode::NO_CONTENT.into_response()
}

/// A take, served as a file: the player can ask for a part of it (Range) and ask whether it changed
/// (Last-Modified), so playing a take again does not read and send the whole file again.
/// A persona's voice, candidate or picture, from the folder the personas are in now.
/// Sounds and pictures only, and none that a link in the folder leads out to: that folder can be any.
async fn persona_file(State(h): State<App>, Path(path): Path<String>, req: axum::extract::Request) -> Response {
    let Some(file) = persona_path(&h.set.personas().dir, &path) else { return StatusCode::NOT_FOUND.into_response() };
    match tower_http::services::ServeFile::new(file).try_call(req).await {
        Ok(r) => r.into_response(),
        Err(_) => StatusCode::NOT_FOUND.into_response(),
    }
}
fn persona_path(dir: &std::path::Path, path: &str) -> Option<PathBuf> {
    let ext = path.rsplit_once('.')?.1.to_ascii_lowercase();
    if !path.split('/').all(persona::plain_file) || !(ext == "wav" || persona::IMAGE_EXTS.contains(&ext.as_str())) {
        return None;
    }
    let file = dir.join(path).canonicalize().ok()?;
    (file.starts_with(dir.canonicalize().ok()?) && file.is_file()).then_some(file)
}

async fn take_file(State(h): State<App>, Path(path): Path<String>, req: axum::extract::Request) -> Response {
    let Some(file) = path.strip_suffix(".wav").and_then(|id| h.cur().take_path(id)).filter(|p| p.is_file()) else {
        return StatusCode::NOT_FOUND.into_response();
    };
    match tower_http::services::ServeFile::new_with_mime(file, &"audio/wav".parse().unwrap()).try_call(req).await {
        Ok(r) => {
            let mut r = r.into_response();
            // Asked again each time, answered "not changed" when it is the same file.
            r.headers_mut().insert(header::CACHE_CONTROL, header::HeaderValue::from_static("no-cache"));
            r
        }
        Err(_) => StatusCode::NOT_FOUND.into_response(),
    }
}

#[derive(Deserialize)]
struct ActingQuery {
    #[serde(default)]
    q: String,
    /// `acting` (a direction or a range) or `sound` (a point).
    #[serde(default)]
    want: String,
}

/// Candidates for the acting menu and ⊕: palette entries closest to the typed words.
async fn acting_candidates(State(h): State<App>, Query(q): Query<ActingQuery>) -> Response {
    let a = h.acting.clone();
    let want = if q.want == "sound" { acting::Want::Sound } else { acting::Want::Acting };
    let all = q.q.trim().is_empty();
    let items = tokio::task::spawn_blocking(move || if all { a.palette(want) } else { a.candidates(&q.q, want, 6) })
        .await
        .unwrap();
    Json(serde_json::json!({ "status": h.acting.status(), "groups": h.acting.groups(want), "items": items })).into_response()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The page's files are read as one script: of two functions with one name, the first is lost without a word.
    #[test]
    fn every_word_shown_has_its_english() {
        let check = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tools/words_check.mjs");
        let run = std::process::Command::new("node").arg(check).output().expect("node is needed to check the page's words");
        assert!(run.status.success(), "{}", String::from_utf8_lossy(&run.stderr));
        // The guide looks for the sample by the name the page has for it.
        assert!(APP_JS.contains(&format!("\"321CUEへようこそ！\": \"{}\"", SAMPLES[1].0.trim_end_matches(".txt"))));
    }

    #[test]
    fn a_pasted_script_is_split_by_who_speaks() {
        let check = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tools/paste_check.mjs");
        let run = std::process::Command::new("node").arg(check).output().expect("node is needed to check what is pasted");
        assert!(run.status.success(), "{}", String::from_utf8_lossy(&run.stderr));
    }

    #[test]
    fn no_two_functions_of_the_page_have_one_name() {
        let mut seen = std::collections::HashSet::new();
        for line in APP_JS.lines() {
            if let Some(rest) = line.strip_prefix("async ").unwrap_or(line).strip_prefix("function ") {
                let name = rest.split('(').next().unwrap_or(rest);
                assert!(seen.insert(name), "{name} is written twice");
            }
        }
        assert!(seen.len() > 100);
    }

    #[test]
    fn settings_that_cannot_be_read_are_not_written_over() {
        let dir = std::env::temp_dir().join(format!("321cue-settings-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        write_setting(&dir, "takes", 3.into()).unwrap();
        write_setting(&dir, "nsfw", false.into()).unwrap();
        assert_eq!(read_settings(&dir), serde_json::json!({ "takes": 3, "nsfw": false }));
        let p = dir.join("settings.json");
        std::fs::write(&p, "\u{feff}{ \"takes\": 2 }").unwrap();
        write_setting(&dir, "nsfw", true.into()).unwrap();
        assert_eq!(read_settings(&dir), serde_json::json!({ "takes": 2, "nsfw": true }));
        std::fs::write(&p, "{ \"takes\": 2, }").unwrap();
        assert!(write_setting(&dir, "nsfw", true.into()).is_err());
        assert_eq!(std::fs::read_to_string(&p).unwrap(), "{ \"takes\": 2, }");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn only_this_computers_pages_are_answered() {
        let ask = |host: &str, origin: Option<&str>| {
            let mut h = axum::http::HeaderMap::new();
            h.insert(header::HOST, host.parse().unwrap());
            if let Some(o) = origin {
                h.insert(header::ORIGIN, o.parse().unwrap());
            }
            from_here(&h, false)
        };
        assert!(is_here("http://127.0.0.1:8088/") && is_here(" http://LOCALHOST:1") && is_here("http://[::1]"));
        for u in ["http://127.0.0.1.evil.example", "http://evil.example/127.0.0.1", "http://evil.example?http://localhost", "http://localhost@evil.example", "localhost", ""] {
            assert!(!is_here(u), "{u}");
        }
        for u in ["http://127.0.0.1:3210/api/quit#", "http://127.0.0.1/?a=", "http://a@b/", "ftp://a"] {
            assert!(make_backend("irodori", u, std::path::Path::new("")).is_err(), "{u}");
        }
        assert!(ask("127.0.0.1:3210", None));
        assert!(ask("localhost:3210", Some("http://localhost:3210")));
        assert!(!ask("localhost:3210", Some("http://localhost:8080")), "another program's page");
        assert!(!ask("localhost:3210", Some("http://127.0.0.1:3210")));
        assert!(ask("[::1]:3210", Some("http://[::1]:3210")));
        assert!(!ask("evil.example:3210", None));
        assert!(!ask("localhost.evil.example", None));
        assert!(!ask("127.0.0.1:3210", Some("https://evil.example")));
        assert!(!ask("127.0.0.1:3210", Some("http://localhost.evil.example")));
        assert!(!ask("127.0.0.1:3210", Some("http://localhost:1@evil.example")));
        assert!(!ask("127.0.0.1:3210", Some("null")));
        let fetch = |site: &str, mode: &str, dest: &str| {
            let h = [("host", "127.0.0.1:3210"), ("sec-fetch-site", site), ("sec-fetch-mode", mode), ("sec-fetch-dest", dest)];
            from_here(&h.into_iter().map(|(k, v)| (k.parse::<header::HeaderName>().unwrap(), v.parse().unwrap())).collect(), true)
        };
        assert!(fetch("same-origin", "cors", "empty") && fetch("none", "navigate", "document"));
        assert!(fetch("cross-site", "navigate", "document"), "a link to here");
        assert!(!fetch("cross-site", "no-cors", "image") && !fetch("same-site", "no-cors", "script"));
        assert!(!fetch("cross-site", "navigate", "iframe"));
    }

    /// The folder of the personas can be any the settings say: only sounds and pictures in it are shown.
    #[test]
    fn only_sounds_and_pictures_of_the_personas_folder_are_served() {
        let dir = std::env::temp_dir().join(format!("321cue-served-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let own = dir.join("personas");
        std::fs::create_dir_all(own.join("ニナ.candidates")).unwrap();
        for f in ["ニナ.wav", "ニナ.json", "ニナ.candidates/12.wav", "絵.PNG", "名簿.xlsx", ".env", "../外.wav"] {
            std::fs::write(own.join(f), "x").unwrap();
        }
        for f in ["ニナ.wav", "ニナ.candidates/12.wav", "絵.PNG"] {
            assert!(persona_path(&own, f).is_some(), "{f}");
        }
        for f in ["ニナ.json", "名簿.xlsx", ".env", "../外.wav", "/etc/hostname", "無い.wav", r"..\外.wav", "", "ニナ.candidates/../ニナ.wav"] {
            assert_eq!(persona_path(&own, f), None, "{f}");
        }
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(dir.join("外.wav"), own.join("道.wav")).unwrap();
            assert_eq!(persona_path(&own, "道.wav"), None, "a link out of the folder");
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A change to how acting is said to the voice moves the keys: the sample's takes are then made anew.
    #[test]
    fn a_script_that_cannot_be_read_is_not_the_one_opened() {
        let dir = std::env::temp_dir().join(format!("321cue-sjis-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let old = dir.join("昔.txt");
        std::fs::write(&old, [0x8d, 0x81, 0x93, 0xfa]).unwrap();
        assert_eq!(script_in(&dir, UNTITLED), dir.join("無題.txt"));
        std::fs::copy(&old, dir.join("無題.txt")).unwrap();
        assert_eq!(script_in(&dir, UNTITLED), dir.join("無題2.txt"));
        std::fs::write(dir.join("新.txt"), "@ニナ 今日").unwrap();
        std::fs::File::options().append(true).open(&old).unwrap().set_modified(std::time::SystemTime::now() + Duration::from_secs(60)).unwrap();
        library::set_last(&dir, &old);
        assert_eq!(script_in(&dir, UNTITLED), dir.join("新.txt"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn the_samples_takes_are_the_ones_its_lines_look_for() {
        for sample in SAMPLES {
            takes_are_found(sample);
        }
    }
    fn takes_are_found(sample: (&str, &str)) {
        let dir = std::env::temp_dir().join(format!("321cue-sample-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        put_sample(&dir, &dir, sample).unwrap();
        let acting = acting::Acting::new(embed::Embeddings::off());
        let keys: Vec<String> = script::parse(sample.1)
            .iter()
            .filter(|l| l.kind == script::Kind::Dialogue)
            .map(|l| {
                let wav = std::fs::read(dir.join(format!("{}.wav", l.speaker.as_deref().unwrap()))).unwrap();
                Engine::key_of(&backend::Request {
                    input: engine::compose(&acting, l).unwrap(),
                    style_caption: None,
                    voice_caption: None,
                    ref_wav: None,
                    ref_sha256: Some(<sha2::Sha256 as sha2::Digest>::digest(&wav).iter().map(|b| format!("{b:02x}")).collect()),
                    model: speech::MODELS[0].name.into(),
                    params: serde_json::json!({}),
                })
            })
            .collect();
        assert_eq!(keys, SAMPLE_TAKES.map(|(k, _)| k));
        assert!(dir.join(sample.0).with_extension("takes").join(&keys[0]).join("1.wav").exists());
        assert!(untouched(&dir, sample));
        let json = dir.join(sample.0).with_extension("json");
        std::fs::write(&json, "{}").unwrap();
        assert!(!untouched(&dir, sample), "a clip was moved");
        std::fs::remove_file(json).unwrap();
        std::fs::write(dir.join(sample.0).with_extension("takes").join(&keys[0]).join("2.wav"), "").unwrap();
        assert!(!untouched(&dir, sample), "a take was made");
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
