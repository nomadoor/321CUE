//! Acting is written in the writer's own words: `@名前(演技)` is the base of a line, `[範囲](演技)`
//! adds to it for a stretch, and `(あくび)` is a sound at one point. A backend reads its own
//! vocabulary, so each word is turned into the closest entry of the backend's palette.
//!
//! A word that is exactly one of an entry's Japanese names, or its English one, needs no model.
//! Anything else is matched by sentence embeddings, so it waits until the model is loaded.
//! Both languages are read always, whatever the page is shown in, and make the same tag.

use crate::embed::{Embeddings, Status};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, RwLock};

const PALETTE: &str = include_str!("../presets/irodori_v5.json");

#[derive(Deserialize, Clone, Copy, PartialEq, Eq, Hash, Debug)]
#[serde(rename_all = "lowercase")]
enum Kind {
    /// `[cheerful, animated]`: colours what follows, up to the next delivery tag.
    Delivery,
    /// `<whisper>…</whisper>`: applies up to its closing tag.
    Scoped,
    /// `[yawning]`: a sound at one point.
    Event,
}

#[derive(Deserialize)]
struct Entry {
    kind: Kind,
    /// Where the editor shows it: one of the palette's groups.
    group: String,
    tag: String,
    ja: Vec<String>,
}

impl Entry {
    /// The English name: the words of the tag itself.
    fn en(&self) -> &str {
        self.tag.trim_matches(['[', ']', '<', '>'])
    }
}

#[derive(Deserialize)]
struct Palette {
    entries: Vec<Entry>,
    groups: serde_json::Value,
}

/// What a word is wanted for.
#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub enum Want {
    /// A direction or a range: how the words are said.
    Acting,
    /// A point: a sound that is not a word.
    Sound,
}

impl Want {
    fn takes(self, k: Kind) -> bool {
        match self {
            Want::Acting => k != Kind::Event,
            Want::Sound => k == Kind::Event,
        }
    }
}

/// One palette entry, as the editor shows it and as the backend reads it.
#[derive(Serialize, Clone, PartialEq, Debug)]
pub struct Choice {
    /// What the backend reads: `[hushed, tense]`, `<whisper>`, `[yawning]`.
    pub tag: String,
    /// The entry's Japanese name.
    pub label: String,
    /// Its English name.
    pub en: String,
    /// `<whisper>` and the like: they close after the range instead of the base coming back.
    pub scoped: bool,
    /// The group it is shown in (喜, 怒, … for acting; 笑う, 息, … for sounds).
    pub group: String,
}

impl Choice {
    pub fn open(&self) -> String {
        self.tag.clone()
    }
    pub fn close(&self) -> String {
        // Put together, the scoped tag comes after the plain ones: only it is closed.
        if self.scoped { self.tag[self.tag.find('<').unwrap_or(0)..].replacen('<', "</", 1) } else { String::new() }
    }
}

pub struct Acting {
    emb: Arc<Embeddings>,
    entries: Vec<Entry>,
    /// The English names that hold a comma, taken apart: (its words in small letters, the name).
    whole: Vec<(Vec<String>, String)>,
    groups: serde_json::Value,
    /// One vector for each Japanese name: (entry, vector).
    index: RwLock<Option<Vec<(usize, Vec<f32>)>>>,
    memo: Mutex<HashMap<(Want, String), Choice>>,
    /// Whether the adult entries (group `nsfw`) are shown in the menus. Turning a written
    /// script into tags uses every entry either way: what a file says must not depend on a
    /// setting of the screen.
    nsfw: AtomicBool,
}

/// The group of the adult entries.
const NSFW: &str = "nsfw";

/// Vectors as a file: which names they belong to (`key`, 16 letters), then the numbers.
fn pack(v: &[Vec<f32>], key: &str) -> Vec<u8> {
    key.bytes().chain(v.iter().flatten().flat_map(|x| x.to_le_bytes())).collect()
}

/// None for the vectors of other names, or a file cut short.
fn unpack(b: &[u8], key: &str, n: usize) -> Option<Vec<Vec<f32>>> {
    let b = b.strip_prefix(key.as_bytes())?;
    if n == 0 || b.is_empty() || b.len() % (4 * n) != 0 {
        return None;
    }
    Some(b.chunks(b.len() / n).map(|v| v.chunks(4).map(|x| f32::from_le_bytes(x.try_into().unwrap())).collect()).collect())
}

fn clean(s: &str) -> String {
    s.trim().trim_end_matches(['。', '、', '.', ',', ' ', '　']).trim().to_string()
}

fn apart(s: &str) -> impl Iterator<Item = &str> {
    s.split([',', '、', '，']).map(str::trim).filter(|p| !p.is_empty())
}

impl Acting {
    pub fn new(emb: Arc<Embeddings>) -> Arc<Self> {
        let p: Palette = serde_json::from_str(PALETTE).expect("presets/irodori_v5.json");
        let commas = p.entries.iter().filter(|e| Want::Acting.takes(e.kind) && e.en().contains(','));
        Arc::new(Self {
            emb,
            whole: commas.map(|e| (apart(e.en()).map(str::to_lowercase).collect(), e.en().into())).collect(),
            entries: p.entries,
            groups: p.groups,
            index: RwLock::new(None),
            memo: Mutex::new(HashMap::new()),
            nsfw: AtomicBool::new(false),
        })
    }

    fn choice(&self, i: usize) -> Choice {
        let e = &self.entries[i];
        Choice { tag: e.tag.clone(), label: e.ja[0].clone(), en: e.en().into(), scoped: e.kind == Kind::Scoped, group: e.group.clone() }
    }

    pub fn set_nsfw(&self, on: bool) {
        self.nsfw.store(on, Ordering::Relaxed);
    }

    pub fn nsfw(&self) -> bool {
        self.nsfw.load(Ordering::Relaxed)
    }

    /// Whether entry `i` may be offered in a menu now.
    fn shown(&self, i: usize) -> bool {
        self.nsfw() || self.entries[i].group != NSFW
    }

    /// The groups, in the order they are shown: [[key, name], …]. The same for acting and sounds.
    pub fn groups(&self, _want: Want) -> serde_json::Value {
        let all = self.groups.as_array().cloned().unwrap_or_default();
        serde_json::Value::Array(all.into_iter().filter(|g| self.nsfw() || g[0] != NSFW).collect())
    }

    /// Every entry for `want` the menus show, in palette order: the list shown at ⊕.
    pub fn palette(&self, want: Want) -> Vec<Choice> {
        (0..self.entries.len()).filter(|&i| want.takes(self.entries[i].kind) && self.shown(i)).map(|i| self.choice(i)).collect()
    }

    /// True when words that are not a palette name can be turned too.
    pub fn ready(&self) -> bool {
        self.status() == Status::Ready
    }

    /// Ready once the model is loaded and the names have their vectors.
    pub fn status(&self) -> Status {
        match self.emb.status() {
            Status::Ready if self.index.read().unwrap().is_none() => Status::Loading("言葉の一覧を準備中".into()),
            s => s,
        }
    }

    fn exact(&self, word: &str, want: Want) -> Option<usize> {
        (0..self.entries.len()).find(|&i| want.takes(self.entries[i].kind) && (self.entries[i].ja.iter().any(|j| j == word) || self.entries[i].en().eq_ignore_ascii_case(word)))
    }

    /// Actings put together, each on its own: 得意げに,早口で (、 and ， too, as the IME types them).
    /// An English name may hold a comma itself (`cheerful, animated`): the longest one is taken whole.
    /// Not a Japanese one (大声で、怒って): 0.1.0 took them apart, and another reading would part the lines from their takes.
    pub fn parts(&self, w: &str) -> Vec<String> {
        let ps: Vec<&str> = apart(w).collect();
        let low: Vec<String> = ps.iter().map(|p| p.to_lowercase()).collect();
        let (mut out, mut i) = (Vec::new(), 0);
        while i < ps.len() {
            let (n, name) = self.whole.iter().filter(|(p, _)| low[i..].starts_with(p)).map(|(p, name)| (p.len(), name.as_str())).max_by_key(|x| x.0).unwrap_or((1, ps[i]));
            out.push(name.to_string());
            i += n;
        }
        out
    }

    /// Gives every name its vector, once the model is loaded: many seconds of the CPU, so it is
    /// done before anyone searches and kept in `file` for the next start.
    pub fn prepare(self: &Arc<Self>, file: PathBuf) {
        let me = self.clone();
        std::thread::spawn(move || {
            while matches!(me.emb.status(), Status::Loading(_)) {
                std::thread::sleep(std::time::Duration::from_millis(100));
            }
            if me.emb.status() == Status::Ready
                && let Err(e) = me.build_index(&file)
            {
                eprintln!("演技の変換: {e}");
                me.emb.fail(e);
            }
        });
    }

    fn build_index(&self, file: &Path) -> Result<(), String> {
        let mut owner = Vec::new();
        let mut texts = Vec::new();
        for (i, e) in self.entries.iter().enumerate() {
            for j in &e.ja {
                owner.push(i);
                texts.push(j.clone());
            }
        }
        let key = crate::engine::version_of(&format!("{}\n{}", crate::embed::REPO, texts.join("\n")));
        let kept = std::fs::read(file).ok().and_then(|b| unpack(&b, &key, texts.len()));
        let v = match kept {
            Some(v) => v,
            None => {
                let v = self.emb.embed(&texts, false).map_err(|e| e.to_string())?;
                // Not kept, it is only made again at the next start.
                let _ = crate::engine::write_atomic(file, &pack(&v, &key));
                v
            }
        };
        *self.index.write().unwrap() = Some(owner.into_iter().zip(v).collect());
        Ok(())
    }

    /// Entries for `want`, closest to `words` first.
    fn ranked(&self, words: &str, want: Want) -> Result<Vec<(usize, f32)>, String> {
        let q = self.emb.embed(&[words.to_string()], true).map_err(|e| e.to_string())?;
        let q = &q[0];
        let index = self.index.read().unwrap();
        let index = index.as_ref().ok_or("まだ準備中です")?;
        let mut best: HashMap<usize, f32> = HashMap::new();
        for (i, v) in index {
            if !want.takes(self.entries[*i].kind) {
                continue;
            }
            let s: f32 = v.iter().zip(q).map(|(a, b)| a * b).sum();
            let b = best.entry(*i).or_insert(f32::MIN);
            if s > *b {
                *b = s;
            }
        }
        let mut v: Vec<(usize, f32)> = best.into_iter().collect();
        v.sort_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));
        Ok(v)
    }

    /// The entry `words` turn into. Err while the model is needed and not loaded.
    pub fn convert(&self, words: &str, want: Want) -> Result<Choice, String> {
        let w = clean(words);
        if let Some(i) = self.exact(&w, want) {
            return Ok(self.choice(i));
        }
        // Put together, each is turned on its own and they are read as one description, the scoped
        // one (<whisper>) last.
        let parts = self.parts(&w);
        if want == Want::Acting && parts.len() == 1 && parts[0] != w {
            return self.convert(&parts[0], want);
        }
        if want == Want::Acting && parts.len() > 1 {
            let cs = parts.iter().map(|p| self.convert(p, want)).collect::<Result<Vec<_>, _>>()?;
            let plain: Vec<&str> = cs.iter().filter(|c| !c.scoped).map(|c| c.tag.trim_matches(['[', ']'])).collect();
            let scoped = cs.iter().find(|c| c.scoped);
            let mut tag = if plain.is_empty() { String::new() } else { format!("[{}]", plain.join(", ")) };
            if let Some(c) = scoped {
                tag += &c.tag;
            }
            return Ok(Choice {
                tag,
                label: cs.iter().map(|c| c.label.as_str()).collect::<Vec<_>>().join("、"),
                en: cs.iter().map(|c| c.en.as_str()).collect::<Vec<_>>().join(", "),
                scoped: scoped.is_some(),
                group: cs[0].group.clone(),
            });
        }
        if let Some(c) = self.memo.lock().unwrap().get(&(want, w.clone())) {
            return Ok(c.clone());
        }
        if !self.ready() {
            return Err(match self.status() {
                Status::Loading(d) => format!("演技の言葉を変換する準備をしています（{d}）"),
                Status::Off(d) => format!("演技の言葉を変換できません（{d}）。メニューにある言葉は使えます"),
                Status::Ready => unreachable!(),
            });
        }
        let r = self.ranked(&w, want)?;
        let c = self.choice(r.first().ok_or("演技の言葉の一覧が空です")?.0);
        self.memo.lock().unwrap().insert((want, w), c.clone());
        Ok(c)
    }

    /// Up to `k` entries for the words typed into the acting menu, closest first. Without the
    /// model, the names that contain the words.
    pub fn candidates(&self, words: &str, want: Want, k: usize) -> Vec<Choice> {
        let w = clean(words);
        if w.is_empty() {
            return self.palette(want).into_iter().take(k).collect();
        }
        // English names that hold the letters typed come before those near in meaning.
        let en = w.to_ascii_lowercase();
        if self.ready()
            && let Ok(mut r) = self.ranked(&w, want)
        {
            r.sort_by_key(|(i, _)| (self.entries[*i].en() != en, !self.entries[*i].en().contains(&en)));
            return r.into_iter().filter(|(i, _)| self.shown(*i)).take(k).map(|(i, _)| self.choice(i)).collect();
        }
        (0..self.entries.len())
            .filter(|&i| {
                want.takes(self.entries[i].kind) && self.shown(i) && (self.entries[i].en().contains(&en) || self.entries[i].ja.iter().any(|j| j.contains(&w) || w.contains(j.as_str())))
            })
            .take(k)
            .map(|i| self.choice(i))
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn off() -> Arc<Acting> {
        Acting::new(Embeddings::off())
    }

    #[test]
    fn kept_vectors_are_read_back_only_for_the_same_names() {
        let key = "0123456789abcdef";
        let v = vec![vec![0.5, -1.0], vec![0.25, 3.0]];
        let b = pack(&v, key);
        assert_eq!(unpack(&b, key, 2), Some(v));
        assert_eq!(unpack(&b, "fedcba9876543210", 2), None);
        assert_eq!(unpack(&b[..b.len() - 3], key, 2), None);
        assert_eq!(unpack(b"", key, 2), None);
    }

    #[test]
    fn palette_parses_and_names_are_unique_per_want() {
        let a = off();
        assert!(a.palette(Want::Acting).len() > 20);
        assert!(a.palette(Want::Sound).iter().any(|c| c.tag == "[yawning]"));
        // Every entry sits in one of the groups its list shows.
        for want in [Want::Acting, Want::Sound] {
            let keys: Vec<String> = a.groups(want).as_array().unwrap().iter().map(|g| g[0].as_str().unwrap().to_string()).collect();
            for c in a.palette(want) {
                assert!(keys.contains(&c.group), "{} is in {}, which is not a group", c.label, c.group);
            }
        }
        for want in [Want::Acting, Want::Sound] {
            let mut seen = std::collections::HashSet::new();
            for e in a.entries.iter().filter(|e| want.takes(e.kind)) {
                for j in &e.ja {
                    assert!(seen.insert(j.clone()), "同じ名前が2つ: {j}");
                }
            }
        }
    }

    #[test]
    fn exact_names_convert_without_the_model() {
        let a = off();
        assert_eq!(a.convert("あくび", Want::Sound).unwrap().tag, "[yawning]");
        assert_eq!(a.convert("声をひそめて。", Want::Acting).unwrap().tag, "[hushed, tense]");
        let w = a.convert("ささやいて", Want::Acting).unwrap();
        assert_eq!((w.open(), w.close()), ("<whisper>".to_string(), "</whisper>".to_string()));
        assert!(a.convert("宇宙人のように", Want::Acting).is_err());
        assert!(a.candidates("笑", Want::Sound, 5).iter().any(|c| c.tag == "[laughing]"));
        assert_eq!(a.candidates("Yawn", Want::Sound, 5)[0].tag, "[yawning]");
    }

    /// A line says the same to the voice in either language, so its takes are found under one key.
    #[test]
    fn english_names_make_the_same_tags_as_japanese_ones() {
        let a = off();
        for want in [Want::Acting, Want::Sound] {
            for e in a.entries.iter().filter(|e| want.takes(e.kind)) {
                assert_eq!(a.convert(e.en(), want).unwrap().tag, e.tag, "{}", e.en());
                assert_eq!(a.convert(&e.ja[0], want).unwrap().tag, e.tag, "{}", e.ja[0]);
            }
        }
        for (ja, en) in [
            ("明るく、声をひそめて", "cheerful, animated, hushed, tense"),
            ("慌てて、恥ずかしそうに", "Flustered, stammering, hesitant, shy"),
            ("声をひそめて、ささやいて", "whisper, hushed, tense"),
            ("感心して、明るく", "Admiring，cheerful,animated"),
        ] {
            assert_eq!(a.convert(ja, Want::Acting).unwrap().tag, a.convert(en, Want::Acting).unwrap().tag);
        }
    }

    /// Lines voiced by 0.1.0 keep their takes: the tags are part of a take's key.
    #[test]
    fn japanese_names_put_together_are_read_as_in_0_1_0() {
        let tag = |w: &str| off().convert(w, Want::Acting).unwrap().tag;
        assert_eq!(tag("大声で、怒って"), "[furious, shouting]");
        assert_eq!(tag("大声で,怒って"), "[loud, furious, shouting]");
        assert_eq!(tag("明るく,普段の声で"), "[cheerful, animated, calm, matter-of-fact]");
        assert_eq!(tag("優しく、明るく、普段の声で"), "[gentle, reassuring, cheerful, animated, calm, matter-of-fact]");
    }

    #[test]
    fn adult_entries_show_only_when_turned_on_but_always_convert() {
        let a = off();
        let shown = |a: &Acting| a.palette(Want::Sound).iter().any(|c| c.group == NSFW);
        assert!(!shown(&a));
        assert!(a.candidates("喘ぎ", Want::Sound, 5).iter().all(|c| c.group != NSFW));
        assert!(!a.groups(Want::Acting).as_array().unwrap().iter().any(|g| g[0] == NSFW));
        // A script that says it is read the same, whatever the menus show.
        assert_eq!(a.convert("喘ぎ", Want::Sound).unwrap().tag, "[breathy moan]");
        assert_eq!(a.convert("誘うように", Want::Acting).unwrap().tag, "[seductive, breathy]");
        // Put together with , or the IME's 、: one description, a scoped one after it.
        assert_eq!(a.convert("誘うように、声をひそめて", Want::Acting).unwrap().tag, "[seductive, breathy, hushed, tense]");
        assert_eq!(a.convert("誘うように,声をひそめて", Want::Acting).unwrap().tag, "[seductive, breathy, hushed, tense]");
        let both = a.convert("声をひそめて，ささやいて", Want::Acting).unwrap();
        assert!(both.scoped && both.tag.starts_with("[hushed, tense]<") && both.close() == "</whisper>", "{both:?}");
        a.set_nsfw(true);
        assert!(shown(&a));
        assert!(a.candidates("喘ぎ", Want::Sound, 5).iter().any(|c| c.tag == "[breathy moan]"));
        assert!(a.groups(Want::Acting).as_array().unwrap().iter().any(|g| g[0] == NSFW));
    }
}
