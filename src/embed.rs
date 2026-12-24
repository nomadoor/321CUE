//! A small Japanese sentence-embedding model, run on the CPU, for turning the words a writer
//! uses for acting into the vocabulary of a backend (see `acting`).
//!
//! The model is cl-nagoya/ruri-v3-130m (ModernBERT), loaded with candle. It is taken from the
//! Hugging Face cache when it is there, otherwise downloaded once into the app's data folder.

use anyhow::{Result, anyhow};
use candle_core::{DType, Device, Tensor};
use candle_nn::VarBuilder;
use candle_transformers::models::modernbert::{Config, ModernBert};
use serde::Serialize;
use sha2::Digest;
use std::path::{Path, PathBuf};
use std::sync::{Arc, RwLock};

pub const REPO: &str = "cl-nagoya/ruri-v3-130m";
/// The version downloaded, and the SHA-256 each file is checked against as it comes.
const REVISION: &str = "e3114c6ee10dbab8b4b235fbc6dcf9dd4d5ac1a6";
const FILES: [(&str, &str); 3] = [
    ("config.json", "d1dd6fc1235582f38e4d6820d4ca5b4e8e7a118320a9e346dffec162c2793284"),
    ("tokenizer.json", "0a94ac9a0a02c067bdef25b72ae9f4ee33f48f552e55988d444f6d25eeb1d062"),
    ("model.safetensors", "1c342581efc23d0b50b92fb11ac1eeb02719691bcc59bdc0dc0b09a36b4fc6d1"),
];

#[derive(Serialize, Clone, PartialEq)]
#[serde(tag = "state", content = "detail", rename_all = "lowercase")]
pub enum Status {
    Loading(String),
    Ready,
    Off(String),
}

struct Model {
    model: ModernBert,
    tok: tokenizers::Tokenizer,
    dev: Device,
}

impl Model {
    fn load(dir: &Path) -> Result<Self> {
        let dev = Device::Cpu;
        let cfg: Config = serde_json::from_str(&std::fs::read_to_string(dir.join("config.json"))?)?;
        let vb = unsafe { VarBuilder::from_mmaped_safetensors(&[dir.join("model.safetensors")], DType::F32, &dev)? }
            .rename_f(|s: &str| s.strip_prefix("model.").unwrap_or(s).to_string());
        let model = ModernBert::load(vb, &cfg)?;
        let mut tok = tokenizers::Tokenizer::from_file(dir.join("tokenizer.json")).map_err(|e| anyhow!("{e}"))?;
        tok.with_padding(Some(tokenizers::PaddingParams { pad_id: cfg.pad_token_id, ..Default::default() }));
        tok.with_truncation(Some(tokenizers::TruncationParams { max_length: 256, ..Default::default() }))
            .map_err(|e| anyhow!("{e}"))?;
        Ok(Self { model, tok, dev })
    }

    /// Unit vectors, mean-pooled, as sentence-transformers does for this model.
    fn embed(&self, texts: &[String]) -> Result<Vec<Vec<f32>>> {
        let mut out = Vec::with_capacity(texts.len());
        for chunk in texts.chunks(64) {
            let enc = self.tok.encode_batch(chunk.to_vec(), true).map_err(|e| anyhow!("{e}"))?;
            let ids: Vec<Vec<u32>> = enc.iter().map(|e| e.get_ids().to_vec()).collect();
            let mask: Vec<Vec<u32>> = enc.iter().map(|e| e.get_attention_mask().to_vec()).collect();
            let ids = Tensor::new(ids, &self.dev)?;
            let mask = Tensor::new(mask, &self.dev)?;
            let h = self.model.forward(&ids, &mask)?;
            let m = mask.to_dtype(DType::F32)?.unsqueeze(2)?;
            let pooled = h.broadcast_mul(&m)?.sum(1)?.broadcast_div(&m.sum(1)?)?;
            let unit = pooled.broadcast_div(&pooled.sqr()?.sum_keepdim(1)?.sqrt()?)?;
            out.extend(unit.to_vec2::<f32>()?);
        }
        Ok(out)
    }
}

pub struct Embeddings {
    status: RwLock<Status>,
    model: RwLock<Option<Arc<Model>>>,
    data: PathBuf,
}

impl Embeddings {
    /// Starts loading in the background. `data` is the app's data folder.
    pub fn start(data: PathBuf, enabled: bool) -> Arc<Self> {
        let s = Arc::new(Self {
            status: RwLock::new(if enabled { Status::Loading("準備中".into()) } else { Status::Off("オフ".into()) }),
            model: RwLock::new(None),
            data,
        });
        if enabled {
            let s2 = s.clone();
            tokio::spawn(async move {
                // Not reached (no network yet): asked again after a while, each time a longer one.
                let mut wait = 15;
                while let Err(e) = s2.load().await {
                    eprintln!("演技の変換: {e:#}");
                    if !e.is::<reqwest::Error>() {
                        return s2.fail(format!("{e:#}"));
                    }
                    s2.set(&format!("ダウンロードできなかったため、しばらくしてからもう一度試します（{e:#}）"));
                    tokio::time::sleep(std::time::Duration::from_secs(wait)).await;
                    wait = (wait * 2).min(300);
                }
            });
        }
        s
    }

    /// Never loads: only the palette's own names can be turned.
    #[cfg(test)]
    pub fn off() -> Arc<Self> {
        Arc::new(Self { status: RwLock::new(Status::Off("試験".into())), model: RwLock::new(None), data: PathBuf::new() })
    }

    pub fn status(&self) -> Status {
        self.status.read().unwrap().clone()
    }

    /// Unit vectors of `texts`. `query` marks them as search queries (Ruri's prefixes).
    pub fn embed(&self, texts: &[String], query: bool) -> Result<Vec<Vec<f32>>> {
        let m = self.model.read().unwrap().clone().ok_or_else(|| anyhow!("まだ準備中です"))?;
        let pre = if query { "検索クエリ: " } else { "検索文書: " };
        let t: Vec<String> = texts.iter().map(|s| format!("{pre}{s}")).collect();
        m.embed(&t)
    }

    pub fn fail(&self, msg: String) {
        *self.status.write().unwrap() = Status::Off(msg);
    }

    fn set(&self, msg: &str) {
        *self.status.write().unwrap() = Status::Loading(msg.into());
    }

    async fn load(self: &Arc<Self>) -> Result<()> {
        let dir = self.model_dir().await?;
        self.set("モデルを読み込み中");
        let me = self.clone();
        tokio::task::spawn_blocking(move || -> Result<()> {
            let m = Arc::new(Model::load(&dir)?);
            *me.model.write().unwrap() = Some(m);
            *me.status.write().unwrap() = Status::Ready;
            Ok(())
        })
        .await??;
        Ok(())
    }

    async fn model_dir(&self) -> Result<PathBuf> {
        let hf = std::env::var_os("HF_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| crate::home().join(".cache/huggingface"))
            .join("hub")
            .join(format!("models--{}", REPO.replace('/', "--")))
            .join("snapshots");
        if let Ok(rd) = std::fs::read_dir(&hf) {
            for d in rd.flatten() {
                if FILES.iter().all(|(f, _)| d.path().join(f).exists()) {
                    return Ok(d.path());
                }
            }
        }
        let own = self.data.join("models").join(REPO.split('/').next_back().unwrap());
        std::fs::create_dir_all(&own)?;
        for (f, want) in FILES {
            let path = own.join(f);
            if path.exists() {
                continue;
            }
            let url = format!("https://huggingface.co/{REPO}/resolve/{REVISION}/{f}");
            let bytes = crate::update::fetch(&url, |p| self.set(&format!("モデルをダウンロードしています（初回のみ）　{p}%"))).await?;
            if crate::speech::hex(&sha2::Sha256::digest(&bytes)) != want {
                return Err(anyhow!("ダウンロードしたモデルが壊れています（{f} の SHA-256 が一致しません）"));
            }
            let tmp = path.with_extension("part");
            std::fs::write(&tmp, &bytes)?;
            std::fs::rename(&tmp, &path)?;
        }
        Ok(own)
    }
}
