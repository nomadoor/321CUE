//! `<台本>.json`: for each dialogue line, in line order, which take is adopted and how long
//! the pause before it is (negative: it starts before the line above ends).
//!
//! Entries remember the raw line they belong to. When the script changes (in the
//! UI or in another editor), entries are carried to the new lines by a longest
//! common subsequence over the raw text, like a line diff. A line moved word for word keeps its
//! adoption and starts at the default gap, as does the line after it; a line rewritten starts
//! without an adoption.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Entry {
    pub line: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub take: Option<String>,
    /// Seconds from the end of the line above to the start of this one. None: the default.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gap: Option<f64>,
    /// The take adopted before one made under the line's present conditions was chosen,
    /// kept so the line can go back to it. Shown as 旧 while its conditions no longer hold.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub old: Option<String>,
    /// Pinned: the line starts at this second, whatever the length of the lines above.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub at: Option<f64>,
    /// Louder or quieter than the take, in dB. None: as it is.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gain: Option<f64>,
    /// Spoken faster or slower than its persona usually speaks: times that. None: as usual.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub speed: Option<f64>,
}

/// A sound that is not in the script (music, an effect), at a time on a lane of its own.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Sound {
    pub id: String,
    /// The file, relative to the script's folder (in `<台本>.media/`).
    pub file: String,
    pub name: String,
    /// The file's whole length, in seconds.
    pub seconds: f64,
    /// Which sound lane, from 0.
    pub lane: u32,
    /// Where it starts on the timeline.
    pub start: f64,
    /// The part of the file played: from this second, for this long.
    pub from: f64,
    pub len: f64,
    /// In dB.
    #[serde(default)]
    pub gain: f64,
    #[serde(default)]
    pub fade_in: f64,
    #[serde(default)]
    pub fade_out: f64,
}

/// A lane's level: a speaker's (`@名前`) or a sound lane's (`s0`, `s1`…).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Lane {
    #[serde(default)]
    pub gain: f64,
    #[serde(default)]
    pub mute: bool,
    #[serde(default)]
    pub solo: bool,
}

/// What the timeline holds besides the script's words: every line's entry, the sounds and the
/// lanes. Sent to the page whole, and taken back whole to undo.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Timeline {
    pub lines: Vec<Entry>,
    #[serde(default)]
    pub sounds: Vec<Sound>,
    #[serde(default)]
    pub lanes: std::collections::BTreeMap<String, Lane>,
}

/// The pause between lines when none was set.
pub const DEFAULT_GAP: f64 = 0.0;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Sidecar {
    pub version: u32,
    /// A reference video played beside the timeline: a path, relative to the script's folder.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub video: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub video_seconds: Option<f64>,
    pub lines: Vec<Entry>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub sounds: Vec<Sound>,
    #[serde(default, skip_serializing_if = "std::collections::BTreeMap::is_empty")]
    pub lanes: std::collections::BTreeMap<String, Lane>,
}

impl Sidecar {
    /// A file written by hand or by someone else: times no timeline has (over a day) would have
    /// the page and the export make room for them.
    pub fn sane(mut self) -> Self {
        const DAY: f64 = 86_400.0;
        for e in &mut self.lines {
            e.at = e.at.map(|x| x.clamp(0.0, DAY));
            e.gap = e.gap.map(|x| x.clamp(-DAY, DAY));
            // Times the persona's own, which has the same range.
            let (min, max) = crate::backend::SPEED;
            e.speed = e.speed.map(|x| x.clamp(min / max, max / min));
        }
        for s in &mut self.sounds {
            for x in [&mut s.start, &mut s.from, &mut s.len, &mut s.seconds, &mut s.fade_in, &mut s.fade_out] {
                *x = x.clamp(0.0, DAY);
            }
            // The page draws every lane down to the last one with a sound.
            s.lane = s.lane.min(63);
        }
        self
    }
}

/// Where two lists hold the same things in the same order: the longest such run of (place in a, place in b).
pub fn meet<A, B>(a: &[A], b: &[B], eq: impl Fn(&A, &B) -> bool) -> Vec<(usize, usize)> {
    // What is the same from the top and from the bottom needs no table: an edit is small, a script may not be.
    let head = a.iter().zip(b).take_while(|(x, y)| eq(x, y)).count();
    let (ra, rb) = (&a[head..], &b[head..]);
    let tail = ra.iter().rev().zip(rb.iter().rev()).take_while(|(x, y)| eq(x, y)).count();
    let mut same: Vec<_> = (0..head).map(|i| (i, i)).collect();
    same.extend(meet_between(&ra[..ra.len() - tail], &rb[..rb.len() - tail], eq).into_iter().map(|(i, j)| (head + i, head + j)));
    same.extend((0..tail).rev().map(|k| (a.len() - 1 - k, b.len() - 1 - k)));
    same
}

fn meet_between<A, B>(a: &[A], b: &[B], eq: impl Fn(&A, &B) -> bool) -> Vec<(usize, usize)> {
    let (n, m) = (a.len(), b.len());
    // shortcut: over 4000 lines rewritten at once into 4000 others, none is taken for the same (64 MB of table); a linear-space diff if that is ever met.
    if n.saturating_mul(m) > 16_000_000 {
        return Vec::new();
    }
    // dp[i][j] = length of the longest run of a[i..] and b[j..]
    let mut dp = vec![vec![0u32; m + 1]; n + 1];
    for i in (0..n).rev() {
        for j in (0..m).rev() {
            dp[i][j] = if eq(&a[i], &b[j]) { dp[i + 1][j + 1] + 1 } else { dp[i + 1][j].max(dp[i][j + 1]) };
        }
    }
    let mut same = Vec::new();
    let (mut i, mut j) = (0, 0);
    while i < n && j < m {
        if eq(&a[i], &b[j]) {
            same.push((i, j));
            i += 1;
            j += 1;
        } else if dp[i + 1][j] >= dp[i][j + 1] {
            i += 1;
        } else {
            j += 1;
        }
    }
    same
}

/// Carry entries from `old` to the dialogue lines `new_lines` (raw text, in order).
pub fn carry(old: &[Entry], new_lines: &[String]) -> Vec<Entry> {
    let n = old.len();
    let m = new_lines.len();
    let mut out: Vec<Entry> = new_lines
        .iter()
        .map(|l| Entry { line: l.clone(), ..Default::default() })
        .collect();
    // Where the same lines meet; between two of them, the lines that changed.
    let mut same = meet(old, new_lines, |o, l| o.line == *l);
    for &(i, j) in &same {
        out[j].take = old[i].take.clone();
        out[j].gap = old[i].gap;
        out[j].old = old[i].old.clone();
        out[j].at = old[i].at;
        out[j].gain = old[i].gain;
        out[j].speed = old[i].speed;
    }
    // A line rewritten in its place (as many lines out as came in between the same ones) keeps
    // where it stands, its level and its speed. Its voice is made again, for its words are new.
    same.push((n, m));
    let (mut oi, mut nj) = (0, 0);
    for &(si, sj) in &same {
        if si - oi == sj - nj {
            for k in 0..si - oi {
                out[nj + k].gap = old[oi + k].gap;
                out[nj + k].at = old[oi + k].at;
                out[nj + k].gain = old[oi + k].gain;
                out[nj + k].speed = old[oi + k].speed;
            }
        }
        oi = si + 1;
        nj = sj + 1;
    }
    // A line moved elsewhere, word for word the same, keeps its adoption, its old take, its level,
    // its speed and its pin; it starts at the default gap, and so does the line that now comes after it.
    let matched_old: std::collections::HashSet<usize> = same.iter().map(|p| p.0).collect();
    let matched_new: std::collections::HashSet<usize> = same.iter().map(|p| p.1).collect();
    let mut free: Vec<usize> = (0..n).filter(|i| !matched_old.contains(i)).collect();
    let mut moved = Vec::new();
    for j in (0..m).filter(|j| !matched_new.contains(j)) {
        let Some(k) = free.iter().position(|&i| old[i].line == new_lines[j]) else { continue };
        let i = free.remove(k);
        out[j] = Entry { line: new_lines[j].clone(), gap: None, ..old[i].clone() };
        moved.push(j);
    }
    for j in moved {
        if let Some(next) = out.get_mut(j + 1) {
            next.gap = None;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn e(line: &str, take: Option<&str>) -> Entry {
        Entry { line: line.into(), take: take.map(Into::into), ..Default::default() }
    }
    fn s(v: &[&str]) -> Vec<String> {
        v.iter().map(|x| x.to_string()).collect()
    }

    #[test]
    fn times_no_timeline_has_are_brought_in() {
        let s: Sidecar = serde_json::from_str(r#"{"version":1,"lines":[{"line":"@a 1","at":1e300,"gap":-1e300}],"sounds":[{"id":"1","file":"x","name":"x","seconds":-5,"lane":4294967295,"start":1e300,"from":0,"len":2}]}"#).unwrap();
        let s = s.sane();
        assert_eq!((s.lines[0].at, s.lines[0].gap, s.sounds[0].start, s.sounds[0].seconds, s.sounds[0].len, s.sounds[0].lane), (Some(86_400.0), Some(-86_400.0), 86_400.0, 0.0, 2.0, 63));
    }

    #[test]
    fn a_long_script_is_compared_without_a_table_of_all_its_lines() {
        let a: Vec<u32> = (0..200_000).collect();
        let mut b = a.clone();
        b[100_000] = 7;
        b.insert(100_001, 8);
        let same = meet(&a, &b, |x, y| x == y);
        assert_eq!((same.len(), same[99_999], same[100_000]), (199_999, (99_999, 99_999), (100_001, 100_002)));
        assert_eq!(meet(&[1, 1], &[1], |x, y| x == y), [(0, 0)]);
        assert_eq!(meet(&[2, 1, 3], &[1, 3, 4, 3], |x, y| x == y), [(1, 0), (2, 3)]);
        assert!(meet(&a, &a.iter().map(|x| x + 1_000_000).collect::<Vec<_>>(), |x, y| x == y).is_empty());
    }

    #[test]
    fn inserted_line_keeps_others() {
        let old = vec![e("@a 1", Some("t1")), e("@b 2", Some("t2"))];
        let got = carry(&old, &s(&["@a 1", "@c new", "@b 2"]));
        assert_eq!(got, vec![e("@a 1", Some("t1")), e("@c new", None), e("@b 2", Some("t2"))]);
    }

    #[test]
    fn edited_line_loses_adoption_only_for_itself() {
        let old = vec![e("@a 1", Some("t1")), e("@b 2", Some("t2")), e("@a 3", Some("t3"))];
        let got = carry(&old, &s(&["@a 1", "@b 2!", "@a 3"]));
        assert_eq!(got[0].take.as_deref(), Some("t1"));
        assert_eq!(got[1].take, None);
        assert_eq!(got[2].take.as_deref(), Some("t3"));
    }

    #[test]
    fn same_line_twice_keeps_separate_adoptions() {
        let old = vec![e("@a うん", Some("x")), e("@b え?", Some("y")), e("@a うん", Some("z"))];
        let got = carry(&old, &s(&["@a うん", "@b え?", "@a うん"]));
        assert_eq!(got[0].take.as_deref(), Some("x"));
        assert_eq!(got[2].take.as_deref(), Some("z"));
    }

    #[test]
    fn a_line_rewritten_in_its_place_keeps_its_gap_and_pin_but_not_its_take() {
        let mut changed = e("@b [うん 楽しげに]", Some("t2"));
        changed.gap = Some(1.2);
        changed.at = Some(4.75);
        changed.speed = Some(1.2);
        let old = vec![e("@a いた", Some("t1")), changed, e("@a 帰る", Some("t3"))];
        let new = vec!["@a いた".to_string(), "@b [うん 優しく]".to_string(), "@a 帰る".to_string()];
        let out = carry(&old, &new);
        assert_eq!(out[1].take, None);
        assert_eq!(out[1].gap, Some(1.2));
        assert_eq!((out[1].at, out[1].speed), (Some(4.75), Some(1.2)));
        assert_eq!(out[2].take.as_deref(), Some("t3"));
        // A line put in between is new; it takes nothing from its neighbours.
        let new = vec!["@a いた".to_string(), "@c 新しい".to_string(), "@b [うん 楽しげに]".to_string(), "@a 帰る".to_string()];
        let out = carry(&old, &new);
        assert_eq!(out[1].at, None);
        assert_eq!(out[2].at, Some(4.75));
    }

    #[test]
    fn a_moved_line_keeps_its_take_and_starts_at_the_usual_gap() {
        let g = |x: Entry, gap: f64| Entry { gap: Some(gap), ..x };
        let old = vec![g(e("@a 1", Some("t1")), 0.5), g(e("@b 2", Some("t2")), 0.7), g(e("@a 3", Some("t3")), 0.9), g(e("@b 4", Some("t4")), 1.1)];
        // 2 goes after 3.
        let out = carry(&old, &s(&["@a 1", "@a 3", "@b 2", "@b 4"]));
        assert_eq!(out.iter().map(|x| x.take.as_deref()).collect::<Vec<_>>(), vec![Some("t1"), Some("t3"), Some("t2"), Some("t4")]);
        assert_eq!(out[0].gap, Some(0.5));
        assert_eq!(out[2].gap, None, "the moved line");
        assert_eq!(out[3].gap, None, "the line now after it");
    }

    #[test]
    fn a_pin_stays_with_its_line() {
        let old = vec![e("a", None), Entry { at: Some(12.0), ..e("b", Some("t")) }];
        let new = carry(&old, &s(&["x", "a", "b"]));
        assert_eq!(new[2].at, Some(12.0));
        assert_eq!(new[1].at, None);
    }
}
