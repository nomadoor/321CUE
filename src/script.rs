//! The script format: one plain .txt, one line per row.
//!
//! `# 柱`, `@名前 本文`, `// メモ`. Full-width `＃ ＠ ／／` mean the same. Any other line is read
//! as a memo too: words for people, sent to no voice (an old `> …` line as well). A dialogue line
//! carries its own acting: `@名前(演技) セリフ`.
//!
//! Marks in a dialogue body, each with its start and its end written:
//! - `[でも、楽しいかも](笑いながら)`: say the words in `[ ]` as the acting in `( )` says. The
//!   form of a Markdown link. The base comes back after the range.
//! - `(あくび)`, standing alone: a sound at that point, as subtitles write `(laughs)`.
//! - `[秋葉原 =あきはばら]`: the reading of the words (kept from before; readings are not settled).
//!
//! Full-width `（ ）` mean the same as `( )`. `\[ \] \( \) \（ \） \\` write the character itself.
//! Every other character is just text.

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Heading,
    Dialogue,
    Memo,
    Blank,
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct Line {
    pub kind: Kind,
    /// Speaker name for dialogue lines.
    pub speaker: Option<String>,
    /// Text after the line marker (and after the speaker name).
    pub body: String,
    /// The line exactly as written in the file.
    pub raw: String,
    /// For dialogue: its own acting, written `@名前(演技)`: the base of the whole line.
    pub acting: Option<String>,
}

/// A piece of a dialogue body.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Seg {
    /// Words to say, escapes undone.
    Text(String),
    /// `[秋葉原 =あきはばら]`: `text` is written, `reading` is said.
    Reading { text: String, reading: String },
    /// `[消えた](呆然と)`: say `words` as `acting` says. `words` holds only text and readings.
    Range { acting: String, words: Vec<Seg> },
    /// `(あくび)`: a sound that is not a word.
    Point(String),
}

impl Seg {
    /// The words as said: readings read, points and acting taken out.
    pub fn spoken(&self) -> String {
        match self {
            Seg::Text(t) => t.clone(),
            Seg::Reading { reading, .. } => reading.clone(),
            Seg::Range { words, .. } => words.iter().map(Seg::spoken).collect(),
            Seg::Point(_) => String::new(),
        }
    }
    /// The words as written: readings dropped, points and acting taken out.
    pub fn written(&self) -> String {
        match self {
            Seg::Text(t) => t.clone(),
            Seg::Reading { text, .. } => text.clone(),
            Seg::Range { words, .. } => words.iter().map(Seg::written).collect(),
            Seg::Point(_) => String::new(),
        }
    }
}

/// The separator between the words and the reading of a reading mark.
pub fn is_mark_space(c: char) -> bool {
    c == ' ' || c == '\u{3000}'
}

fn is_open_paren(c: char) -> bool {
    c == '(' || c == '（'
}
fn is_close_paren(c: char) -> bool {
    c == ')' || c == '）'
}

/// Characters `\` writes as themselves.
fn escapable(c: char) -> bool {
    matches!(c, '[' | ']' | '\\') || is_open_paren(c) || is_close_paren(c)
}

/// Escapes undone.
fn unescape(cs: &[char]) -> String {
    let mut out = String::new();
    let mut i = 0;
    while i < cs.len() {
        if cs[i] == '\\' && i + 1 < cs.len() && escapable(cs[i + 1]) {
            i += 1;
        }
        out.push(cs[i]);
        i += 1;
    }
    out
}

/// Where the `]` closing the `[` at `open` is, minding escapes and nested brackets. None where they
/// stand three deep: no mark is written so, and a line of nothing but `[` is read in no time.
fn closing(cs: &[char], open: usize) -> Option<usize> {
    let mut depth = 0;
    let mut j = open + 1;
    while j < cs.len() {
        match cs[j] {
            '\\' if j + 1 < cs.len() && escapable(cs[j + 1]) => j += 1,
            '[' if depth == 1 => return None,
            '[' => depth += 1,
            ']' if depth == 0 => return Some(j),
            ']' => depth -= 1,
            _ => {}
        }
        j += 1;
    }
    None
}

/// Where the `)` (or `）`) closing the paren at `open` is. A paren cannot hold another.
fn closing_paren(cs: &[char], open: usize) -> Option<usize> {
    let mut j = open + 1;
    while j < cs.len() {
        match cs[j] {
            '\\' if j + 1 < cs.len() && escapable(cs[j + 1]) => j += 1,
            c if is_close_paren(c) => return Some(j),
            c if is_open_paren(c) => return None,
            _ => {}
        }
        j += 1;
    }
    None
}

/// Whether an unescaped bracket or paren is in `cs`.
fn has_mark_char(cs: &[char]) -> bool {
    let mut i = 0;
    while i < cs.len() {
        match cs[i] {
            '\\' if i + 1 < cs.len() && escapable(cs[i + 1]) => i += 1,
            c if matches!(c, '[' | ']') || is_open_paren(c) || is_close_paren(c) => return true,
            _ => {}
        }
        i += 1;
    }
    false
}

fn blank(cs: &[char]) -> bool {
    cs.iter().all(|&c| is_mark_space(c))
}

/// The note of a paren or a reading: something written, holding no mark.
fn note(cs: &[char]) -> Option<String> {
    if blank(cs) || has_mark_char(cs) {
        return None;
    }
    Some(unescape(cs).trim_matches(is_mark_space).to_string())
}

/// `[秋葉原 =あきはばら]`: split at the last space; the right starts with `=` or `＝`.
fn reading(inner: &[char]) -> Option<Seg> {
    let sp = inner.iter().rposition(|&c| is_mark_space(c))?;
    let (target, rest) = (&inner[..sp], &inner[sp + 1..]);
    let y = rest.strip_prefix(&['='][..]).or_else(|| rest.strip_prefix(&['＝'][..]))?;
    if blank(target) || has_mark_char(target) || y.is_empty() || has_mark_char(y) {
        return None;
    }
    Some(Seg::Reading { text: unescape(target), reading: unescape(y) })
}

/// The words of a range: text and readings, nothing else.
fn range_words(cs: &[char]) -> Option<Vec<Seg>> {
    if blank(cs) {
        return None;
    }
    let mut out = Vec::new();
    let mut text = String::new();
    let mut i = 0;
    while i < cs.len() {
        let c = cs[i];
        if c == '\\' && i + 1 < cs.len() && escapable(cs[i + 1]) {
            text.push(cs[i + 1]);
            i += 2;
            continue;
        }
        if c == '[' {
            let j = closing(cs, i)?;
            let r = reading(&cs[i + 1..j])?;
            if !text.is_empty() {
                out.push(Seg::Text(std::mem::take(&mut text)));
            }
            out.push(r);
            i = j + 1;
            continue;
        }
        if c == ']' || is_open_paren(c) || is_close_paren(c) {
            return None;
        }
        text.push(c);
        i += 1;
    }
    if !text.is_empty() {
        out.push(Seg::Text(text));
    }
    Some(out)
}

/// Split a dialogue body into words, ranges, points and readings.
///
/// `[words](acting)` is a range: the words in the brackets, the acting in the paren right after
/// them. A paren standing alone, `(sound)`, is a point. `[words =よみ]` is a reading. Each has its
/// start and its end written; what does not close, or is empty, is text.
pub fn segments(body: &str) -> Vec<Seg> {
    let cs: Vec<char> = body.chars().collect();
    let mut out = Vec::new();
    let mut text = String::new();
    let put = |out: &mut Vec<Seg>, text: &mut String, seg: Seg| {
        if !text.is_empty() {
            out.push(Seg::Text(std::mem::take(text)));
        }
        out.push(seg);
    };
    let mut i = 0;
    while i < cs.len() {
        let c = cs[i];
        if c == '\\' && i + 1 < cs.len() && escapable(cs[i + 1]) {
            text.push(cs[i + 1]);
            i += 2;
            continue;
        }
        if c == '[' {
            if let Some(j) = closing(&cs, i) {
                // [words](acting)
                if j + 1 < cs.len() && is_open_paren(cs[j + 1]) {
                    if let Some(k) = closing_paren(&cs, j + 1) {
                        if let (Some(words), Some(acting)) = (range_words(&cs[i + 1..j]), note(&cs[j + 2..k])) {
                            put(&mut out, &mut text, Seg::Range { acting, words });
                            i = k + 1;
                            continue;
                        }
                    }
                }
                if let Some(r) = reading(&cs[i + 1..j]) {
                    put(&mut out, &mut text, r);
                    i = j + 1;
                    continue;
                }
            }
        }
        if is_open_paren(c) {
            if let Some(k) = closing_paren(&cs, i) {
                if let Some(w) = note(&cs[i + 1..k]) {
                    put(&mut out, &mut text, Seg::Point(w));
                    i = k + 1;
                    continue;
                }
            }
        }
        text.push(c);
        i += 1;
    }
    if !text.is_empty() {
        out.push(Seg::Text(text));
    }
    out
}

fn strip_any<'a>(s: &'a str, prefixes: &[&str]) -> Option<&'a str> {
    prefixes.iter().find_map(|p| s.strip_prefix(p))
}

fn is_space(c: char) -> bool {
    c == ' ' || c == '\u{3000}' || c == '\t'
}

/// The line with its speaker renamed, if it is a dialogue line of `old`.
pub fn rename_speaker(raw: &str, old: &str, new: &str) -> Option<String> {
    let l = parse(raw).pop()?;
    if l.kind != Kind::Dialogue || l.speaker.as_deref() != Some(old) {
        return None;
    }
    let lead = raw.len() - raw.trim_start_matches(is_space).len();
    let marker = raw[lead..].chars().next()?.len_utf8();
    let at = lead + marker;
    Some(format!("{}{}{}", &raw[..at], new, &raw[at + old.len()..]))
}

pub fn parse(text: &str) -> Vec<Line> {
    let mut out = Vec::new();
    for raw in text.lines() {
        let trimmed = raw.trim_start_matches(is_space);
        let mut line = Line { kind: Kind::Memo, speaker: None, body: String::new(), raw: raw.to_string(), acting: None };
        if trimmed.is_empty() {
            line.kind = Kind::Blank;
        }
        if trimmed.is_empty() {
        } else if let Some(rest) = strip_any(trimmed, &["//", "／／"]) {
            line.kind = Kind::Memo;
            line.body = rest.trim_start_matches(is_space).to_string();
        } else if let Some(rest) = strip_any(trimmed, &["#", "＃"]) {
            line.kind = Kind::Heading;
            line.body = rest.trim_start_matches(is_space).to_string();
        } else if let Some(rest) = strip_any(trimmed, &["@", "＠"]) {
            line.kind = Kind::Dialogue;
            // `@名前(演技) セリフ`: the line's own acting, right after the name with no space.
            let space = rest.find(is_space).unwrap_or(rest.len());
            let paren = rest[..space].find(['(', '（']);
            let (name, acting, body) = match paren {
                Some(i) => {
                    let cs: Vec<char> = rest[i..].chars().collect();
                    match closing_paren(&cs, 0) {
                        Some(j) => {
                            let end = i + cs[..=j].iter().map(|c| c.len_utf8()).sum::<usize>();
                            let w = rest[i..end].chars().skip(1).collect::<String>();
                            let w: String = w.chars().take(w.chars().count() - 1).collect();
                            (&rest[..i], Some(w.trim().to_string()).filter(|w| !w.is_empty()), &rest[end..])
                        }
                        None => (&rest[..space], None, &rest[space..]),
                    }
                }
                None => (&rest[..space], None, &rest[space..]),
            };
            line.speaker = Some(name.to_string());
            line.body = body.trim_start_matches(is_space).to_string();
            line.acting = acting;
        } else {
            let rest = strip_any(trimmed, &[">", "＞"]).unwrap_or(trimmed);
            line.body = rest.trim_start_matches(is_space).to_string();
            // A plain line is a memo: for people to read, sent to no voice.
        }
        out.push(line);
    }
    out
}

/// The words of a body as said: acting and points taken out, readings read.
pub fn plain_words(body: &str) -> String {
    segments(body).iter().map(Seg::spoken).collect::<String>().trim().to_string()
}

/// The words as written, for showing: acting and points taken out, readings dropped.
pub fn written_words(body: &str) -> String {
    segments(body).iter().map(Seg::written).collect::<String>().trim().to_string()
}

/// What one side did to a script: for each of its lines, what it is now (None: taken away), and
/// what was put in before it (the last place: at the end).
fn edits<'a>(was: &[&'a str], now: &[&'a str]) -> (Vec<Option<&'a str>>, Vec<Vec<&'a str>>) {
    let mut lines: Vec<Option<&str>> = was.iter().copied().map(Some).collect();
    let mut put = vec![Vec::new(); was.len() + 1];
    let mut same = crate::sidecar::meet(was, now, |a, b| a == b);
    same.push((was.len(), now.len()));
    let (mut i, mut j) = (0, 0);
    for (si, sj) in same {
        // Between two lines that stayed: rewritten in place as far as both go, then taken away or put in.
        while i < si {
            lines[i] = (j < sj).then(|| now[j]);
            i += 1;
            j = (j + 1).min(sj);
        }
        put[si].extend(&now[j..sj]);
        (i, j) = (si + 1, sj + 1);
    }
    (lines, put)
}

/// What differs in `now`, in order: a line as it was and as it is (null: put in, or taken away).
pub fn changes(was: &str, now: &str) -> Vec<serde_json::Value> {
    let split = |t| str::split(t, '\n').collect::<Vec<_>>();
    let was = split(was);
    let now = split(now);
    let (lines, put) = edits(&was, &now);
    let mut out = Vec::new();
    for i in 0..=was.len() {
        out.extend(put[i].iter().map(|l| serde_json::json!({ "was": null, "now": l })));
        if i < was.len() && lines[i] != Some(was[i]) {
            out.push(serde_json::json!({ "was": was[i], "now": lines[i] }));
        }
    }
    out
}

/// Two people's changes to one script, put together line by line. Where both changed the same line
/// the first one's stands; the other's are told, so nothing is lost unsaid.
pub fn merge(was: &str, first: &str, other: &str) -> (String, Vec<String>) {
    let split = |t| str::split(t, '\n').collect::<Vec<_>>();
    let was = split(was);
    let ((a, a_put), (b, b_put)) = (edits(&was, &split(first)), edits(&was, &split(other)));
    let (mut out, mut lost) = (Vec::new(), Vec::new());
    for i in 0..=was.len() {
        out.extend(&a_put[i]);
        if a_put[i] != b_put[i] {
            out.extend(&b_put[i]);
        }
        if i == was.len() {
            break;
        }
        let old = Some(was[i]);
        if a[i] != old && b[i] != old && a[i] != b[i] {
            lost.push(b[i].unwrap_or(was[i]).to_string());
        }
        out.extend(if a[i] == old { b[i] } else { a[i] });
    }
    (out.join("\n"), lost)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_was_changed_is_told_line_by_line() {
        let c = changes("# 駅\n@A 一\n@B 二\n@A 三\n", "# 駅\n@A 一、直した\n@A 三\n@B 足した\n");
        assert_eq!(serde_json::json!(c), serde_json::json!([{ "was": "@A 一", "now": "@A 一、直した" }, { "was": "@B 二", "now": null }, { "was": null, "now": "@B 足した" }]));
        assert!(changes("@A 一\n", "@A 一\n").is_empty());
    }

    #[test]
    fn two_people_change_one_script() {
        let was = "# 駅\n@A 一\n@B 二\n@A 三\n";
        let m = |a: &str, b: &str| merge(was, a, b);
        let none: Vec<String> = Vec::new();
        // Different lines, next to each other too: both stand.
        assert_eq!(m("# 駅\n@A 一\n@B 人\n@A 三\n", "# 駅\n@A AI\n@B 二\n@A 三\n"), ("# 駅\n@A AI\n@B 人\n@A 三\n".into(), none.clone()));
        // Written on at the end while the last line is changed.
        assert_eq!(m("# 駅\n@A 一\n@B 二\n@A 人\n", "# 駅\n@A 一\n@B 二\n@A 三\n@B 四\n@A 五\n"), ("# 駅\n@A 一\n@B 二\n@A 人\n@B 四\n@A 五\n".into(), none.clone()));
        // A line taken away, another put in.
        assert_eq!(m("# 駅\n@B 二\n@A 三\n", "# 駅\n@A 一\n@B 二\n@B 間\n@A 三\n"), ("# 駅\n@B 二\n@B 間\n@A 三\n".into(), none.clone()));
        // The same line: the first one's stands, the other's is told, taken away or rewritten.
        assert_eq!(m("# 駅\n@A 人\n@B 二\n@A 三\n", "# 駅\n@A AI\n@B 二\n@A 三\n"), ("# 駅\n@A 人\n@B 二\n@A 三\n".into(), vec!["@A AI".into()]));
        assert_eq!(m("# 駅\n@A 人\n@B 二\n@A 三\n", "# 駅\n@B 二\n@A 三\n"), ("# 駅\n@A 人\n@B 二\n@A 三\n".into(), vec!["@A 一".into()]));
        // The same change made by both is made once; one side alone is taken as it is.
        let both = "# 駅\n@A 一\n@B 二\n@A 三\n@B 四\n";
        assert_eq!(m(both, both), (both.into(), none.clone()));
        assert_eq!(m(was, ""), (String::new(), none.clone()));
        assert_eq!(m("@A 全部違う", was), ("@A 全部違う".into(), none));
    }

    /// The page reads the notation with its own parser (web/js/base.js), to draw a line as it is typed.
    /// Both read tests/notation.txt here; any line they read differently fails. Needs `node`.
    #[test]
    fn the_page_reads_the_notation_as_the_server_does() {
        fn marks(segs: &[Seg]) -> Vec<String> {
            segs.iter().flat_map(|s| match s {
                Seg::Range { acting, words } => std::iter::once(format!("range:{acting}")).chain(marks(words)).collect(),
                Seg::Point(w) => vec![format!("point:{w}")],
                Seg::Reading { text, reading } => vec![format!("reading:{text}={reading}")],
                Seg::Text(_) => vec![],
            }).collect()
        }
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR"));
        let text = std::fs::read_to_string(dir.join("tests/notation.txt")).unwrap();
        let ours: Vec<serde_json::Value> = parse(&text).iter().map(|l| {
            let dialogue = l.kind == Kind::Dialogue;
            let segs = if dialogue { segments(&l.body) } else { vec![] };
            serde_json::json!({
                "kind": l.kind, "speaker": l.speaker, "acting": l.acting, "body": l.body,
                "said": if dialogue { plain_words(&l.body) } else { String::new() },
                "shown": if dialogue { written_words(&l.body) } else { String::new() },
                "marks": marks(&segs),
            })
        }).collect();
        let run = std::process::Command::new("node").arg(dir.join("tools/notation_check.mjs")).output();
        let Ok(run) = run else { panic!("node is needed to check the page's parser") };
        assert!(run.status.success(), "{}", String::from_utf8_lossy(&run.stderr));
        let page: Vec<serde_json::Value> = serde_json::from_slice(&run.stdout).unwrap();
        assert_eq!(ours.len(), page.len(), "line count");
        for (i, (a, b)) in ours.iter().zip(&page).enumerate() {
            assert_eq!(a, b, "line {} of tests/notation.txt: server (left) and page (right) differ", i + 1);
        }
    }

    #[test]
    fn renaming_keeps_the_rest_of_the_line() {
        assert_eq!(rename_speaker("＠あいこ　こんにちは", "あいこ", "愛子").as_deref(), Some("＠愛子　こんにちは"));
        assert_eq!(rename_speaker("  @あいこ やあ", "あいこ", "愛子").as_deref(), Some("  @愛子 やあ"));
        assert_eq!(rename_speaker("@あいこさん やあ", "あいこ", "愛子"), None);
        assert_eq!(rename_speaker("> @あいこ やあ", "あいこ", "愛子"), None);
        assert_eq!(rename_speaker("声をひそめて @あいこ", "あいこ", "愛子"), None);
    }

    #[test]
    fn parses_each_kind() {
        let l = parse("# 夜の駅\n声をひそめて\n @あいこ 誰もいないね\n ＠みけ　うん\n// メモ\n\n> 古いト書き");
        assert_eq!(l[0].kind, Kind::Heading);
        assert_eq!(l[1].kind, Kind::Memo);
        assert_eq!(l[1].body, "声をひそめて");
        assert_eq!((l[2].speaker.as_deref(), l[2].body.as_str()), (Some("あいこ"), "誰もいないね"));
        assert_eq!((l[3].speaker.as_deref(), l[3].body.as_str()), (Some("みけ"), "うん"));
        assert_eq!(l[4].kind, Kind::Memo);
        assert_eq!(l[5].kind, Kind::Blank);
        assert_eq!((l[6].kind.clone(), l[6].body.as_str()), (Kind::Memo, "古いト書き"));
    }

    #[test]
    fn a_line_carries_its_own_acting_after_the_name() {
        let l = parse("@あいこ(声をひそめて) 誰もいないね\n@みけ（小声で）うん\n@あいこ (あくび)ふう\n声をひそめて\n @みけ そう");
        assert_eq!((l[0].speaker.as_deref(), l[0].acting.as_deref(), l[0].body.as_str()), (Some("あいこ"), Some("声をひそめて"), "誰もいないね"));
        assert_eq!((l[1].speaker.as_deref(), l[1].acting.as_deref(), l[1].body.as_str()), (Some("みけ"), Some("小声で"), "うん"));
        // With a space it is the first sound of the line, not the line's acting.
        assert_eq!((l[2].acting.as_deref(), l[2].body.as_str()), (None, "(あくび)ふう"));
        // A plain line reaches nothing.
        assert_eq!(l[4].acting, None);
    }

    #[test]
    fn ranges_points_and_readings() {
        use Seg::*;
        assert_eq!(segments("おはよ(あくび)…眠い"), vec![Text("おはよ".into()), Point("あくび".into()), Text("…眠い".into())]);
        assert_eq!(segments("うん（あくび）"), vec![Text("うん".into()), Point("あくび".into())]);
        assert_eq!(
            segments("うん…[でも、ちょっと楽しいかも](笑いながら)。帰ろっか"),
            vec![
                Text("うん…".into()),
                Range { acting: "笑いながら".into(), words: vec![Text("でも、ちょっと楽しいかも".into())] },
                Text("。帰ろっか".into())
            ]
        );
        assert_eq!(segments("[I can't believe it](whispering)"), vec![Range { acting: "whispering".into(), words: vec![Text("I can't believe it".into())] }]);
        assert_eq!(segments("[消えた]（呆然と）")[0], Range { acting: "呆然と".into(), words: vec![Text("消えた".into())] });
        assert_eq!(segments("[秋葉原 =あきはばら]行き"), vec![Reading { text: "秋葉原".into(), reading: "あきはばら".into() }, Text("行き".into())]);
        assert_eq!(plain_words("[秋葉原 =あきはばら]行き(あくび)"), "あきはばら行き");
        assert_eq!(written_words("[[秋葉原 =あきはばら]行き](呆然と)"), "秋葉原行き");
        assert_eq!(plain_words("[[秋葉原 =あきはばら]行き](呆然と)"), "あきはばら行き");
    }

    #[test]
    fn what_does_not_close_or_is_empty_is_text() {
        use Seg::*;
        assert_eq!(segments("[書きかけ](笑"), vec![Text("[書きかけ](笑".into())]);
        assert_eq!(segments("(書きかけ"), vec![Text("(書きかけ".into())]);
        assert_eq!(segments("()"), vec![Text("()".into())]);
        assert_eq!(segments("[](笑って)"), vec![Text("[]".into()), Point("笑って".into())]);
        assert_eq!(segments("[字]( )"), vec![Text("[字]( )".into())]);
        // A bracket not followed by a paren is text; a paren after a space stands alone.
        assert_eq!(segments("[字] (笑)"), vec![Text("[字] ".into()), Point("笑".into())]);
        assert_eq!(segments("[あくび]"), vec![Text("[あくび]".into())]);
        assert_eq!(segments("[[[字]]](笑)"), vec![Text("[[[字]]]".into()), Point("笑".into())]);
        assert_eq!(segments(&"[".repeat(400_000)).len(), 1, "read at once");
        // A range holds no point: the brackets are text and the paren is a point of its own.
        assert_eq!(segments("[a(b)c](d)"), vec![Text("[a".into()), Point("b".into()), Text("c]".into()), Point("d".into())]);
        assert_eq!(segments("閉じ]だけ)"), vec![Text("閉じ]だけ)".into())]);
    }

    #[test]
    fn escapes() {
        use Seg::*;
        assert_eq!(segments("\\(そのまま\\)"), vec![Text("(そのまま)".into())]);
        assert_eq!(segments("\\[そのまま\\]"), vec![Text("[そのまま]".into())]);
        assert_eq!(segments("a\\\\b"), vec![Text("a\\b".into())]);
        assert_eq!(segments("\\n"), vec![Text("\\n".into())]);
        assert_eq!(segments("[a\\]b](笑って)"), vec![Range { acting: "笑って".into(), words: vec![Text("a]b".into())] }]);
        assert_eq!(segments("[a\\(b\\)](笑って)"), vec![Range { acting: "笑って".into(), words: vec![Text("a(b)".into())] }]);
    }

    #[test]
    fn speaker_without_body() {
        let l = parse("@あいこ");
        assert_eq!(l[0].speaker.as_deref(), Some("あいこ"));
        assert_eq!(l[0].body, "");
    }
}
