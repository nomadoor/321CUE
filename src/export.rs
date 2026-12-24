//! Writing a script out: the chosen takes joined into one wav, and the files a video editor
//! reads (subtitles, timelines) with each line at its time on a track of its speaker.

use anyhow::{Result, bail};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Format {
    pub tag: u16,
    pub channels: u16,
    pub rate: u32,
    pub bits: u16,
}

impl Format {
    fn block(&self) -> usize {
        self.channels as usize * self.bits as usize / 8
    }
}

/// The format and the sample bytes of a wav file.
pub fn read_wav(bytes: &[u8]) -> Result<(Format, &[u8])> {
    if bytes.len() < 12 || &bytes[0..4] != b"RIFF" || &bytes[8..12] != b"WAVE" {
        bail!("WAV ファイルではありません");
    }
    let mut pos = 12;
    let mut fmt = None;
    while pos + 8 <= bytes.len() {
        let id = &bytes[pos..pos + 4];
        let size = u32::from_le_bytes(bytes[pos + 4..pos + 8].try_into()?) as usize;
        let body = pos + 8;
        if id == b"fmt " && body + 16 <= bytes.len() {
            let u16at = |o: usize| u16::from_le_bytes([bytes[body + o], bytes[body + o + 1]]);
            fmt = Some(Format {
                tag: u16at(0),
                channels: u16at(2),
                rate: u32::from_le_bytes(bytes[body + 4..body + 8].try_into()?),
                bits: u16at(14),
            });
        } else if id == b"data" {
            let Some(f) = fmt.filter(|f| f.rate > 0 && f.block() > 0) else { bail!("WAV ファイルに形式の情報がありません") };
            let end = (body + size).min(bytes.len());
            return Ok((f, &bytes[body..end]));
        }
        pos = body + size + (size & 1);
    }
    bail!("WAV ファイルに音声が入っていません")
}

pub fn write_wav(f: Format, data: &[u8]) -> Vec<u8> {
    let mut w = Vec::with_capacity(44 + data.len());
    let block = f.block() as u16;
    w.extend_from_slice(b"RIFF");
    w.extend_from_slice(&(36 + data.len() as u32).to_le_bytes());
    w.extend_from_slice(b"WAVEfmt ");
    w.extend_from_slice(&16u32.to_le_bytes());
    w.extend_from_slice(&f.tag.to_le_bytes());
    w.extend_from_slice(&f.channels.to_le_bytes());
    w.extend_from_slice(&f.rate.to_le_bytes());
    w.extend_from_slice(&(f.rate * block as u32).to_le_bytes());
    w.extend_from_slice(&block.to_le_bytes());
    w.extend_from_slice(&f.bits.to_le_bytes());
    w.extend_from_slice(b"data");
    w.extend_from_slice(&(data.len() as u32).to_le_bytes());
    w.extend_from_slice(data);
    w
}

/// Put wavs of one format at their start times (seconds) on one track. Where two overlap they
/// are added together, which needs 16-bit PCM; other formats can only follow one another.
#[cfg(test)]
pub fn place(parts: &[(Vec<u8>, f64)]) -> Result<Vec<u8>> {
    let mut fmt: Option<Format> = None;
    let mut out: Vec<u8> = Vec::new();
    for (bytes, start) in parts {
        let (f, data) = read_wav(bytes)?;
        match fmt {
            None => fmt = Some(f),
            Some(g) if g != f => bail!("テイクの音声形式が揃っていません（{}Hz と {}Hz）", g.rate, f.rate),
            _ => {}
        }
        let block = f.block().max(1);
        let data = &data[..data.len() - data.len() % block];
        let at = (start.max(0.0) * f.rate as f64).round() as usize * block;
        let silence = if f.tag == 1 && f.bits == 8 { 128 } else { 0 };
        if at >= out.len() {
            out.resize(at, silence);
            out.extend_from_slice(data);
            continue;
        }
        if !(f.tag == 1 && f.bits == 16) {
            bail!("重なったセリフをまとめられるのは、16bit の WAV だけです（この音声は {}bit）", f.bits);
        }
        if out.len() < at + data.len() {
            out.resize(at + data.len(), 0);
        }
        for (k, s) in data.chunks_exact(2).enumerate() {
            let o = at + k * 2;
            let a = i16::from_le_bytes([out[o], out[o + 1]]) as i32;
            let b = i16::from_le_bytes([s[0], s[1]]) as i32;
            out[o..o + 2].copy_from_slice(&((a + b).clamp(i16::MIN as i32, i16::MAX as i32) as i16).to_le_bytes());
        }
    }
    let Some(f) = fmt else { bail!("書き出せるテイクがありません") };
    Ok(write_wav(f, &out))
}

/// The samples of a wav, one list for each channel, from -1 to 1.
pub fn decode(bytes: &[u8]) -> Result<(u32, Vec<Vec<f32>>)> {
    let (f, data) = read_wav(bytes)?;
    let ch = f.channels.max(1) as usize;
    let bps = (f.bits as usize).div_ceil(8);
    if bps == 0 {
        bail!("WAV ファイルの形式を読み取れません");
    }
    let n = data.len() / (bps * ch);
    let mut out = vec![Vec::with_capacity(n); ch];
    // 0xFFFE (extensible) is read as what its bits say: PCM, or float at 32 bits.
    let float = f.tag == 3;
    for i in 0..n {
        for (c, o) in out.iter_mut().enumerate() {
            let p = (i * ch + c) * bps;
            let b = &data[p..p + bps];
            let v = match (float, f.bits) {
                (true, 32) => f32::from_le_bytes([b[0], b[1], b[2], b[3]]),
                (true, 64) => f64::from_le_bytes(b[..8].try_into()?) as f32,
                (false, 8) => (b[0] as f32 - 128.0) / 128.0,
                (false, 16) => i16::from_le_bytes([b[0], b[1]]) as f32 / 32768.0,
                (false, 24) => (i32::from_le_bytes([0, b[0], b[1], b[2]]) >> 8) as f32 / 8_388_608.0,
                (false, 32) => i32::from_le_bytes([b[0], b[1], b[2], b[3]]) as f32 / 2_147_483_648.0,
                _ => bail!("この WAV ファイル（{}bit）は読み込めません", f.bits),
            };
            o.push(v);
        }
    }
    Ok((f.rate, out))
}

/// One sound put in the mix: a wav, the part of it played, where, and how loud.
pub struct Part {
    pub wav: Vec<u8>,
    pub start: f64,
    pub from: f64,
    /// None: to the end of the file.
    pub len: Option<f64>,
    /// As a factor (1: as it is).
    pub gain: f32,
    pub fade_in: f64,
    pub fade_out: f64,
}

/// Everything played together, at 48 kHz in stereo, 16-bit: other rates are converted, one
/// channel is put on both sides. Where it would go past full scale the whole is turned down to
/// fit, rather than cut, so it does not crackle. Returns the wav and how much it was turned down
/// (1: not at all).
pub fn mix(parts: &[Part]) -> Result<(Vec<u8>, f32)> {
    const RATE: f64 = 48_000.0;
    let mut l: Vec<f32> = Vec::new();
    let mut r: Vec<f32> = Vec::new();
    for p in parts {
        let (rate, chans) = decode(&p.wav)?;
        let total = chans[0].len() as f64 / rate as f64;
        let from = p.from.clamp(0.0, total);
        let len = p.len.unwrap_or(total - from).min(total - from).max(0.0);
        // The whole is held in memory: three hours are 4 GB.
        if p.start + len > 3.0 * 3600.0 {
            bail!("1つの音声にまとめられるのは、3時間までです");
        }
        let a = (p.start.max(0.0) * RATE).round() as usize;
        let n = (len * RATE).round() as usize;
        if l.len() < a + n {
            l.resize(a + n, 0.0);
            r.resize(a + n, 0.0);
        }
        let (cl, cr) = (&chans[0], chans.get(1).unwrap_or(&chans[0]));
        let at = |v: &Vec<f32>, x: f64| {
            let i = x.floor() as usize;
            let t = (x - i as f64) as f32;
            let s0 = v.get(i).copied().unwrap_or(0.0);
            let s1 = v.get(i + 1).copied().unwrap_or(s0);
            s0 + (s1 - s0) * t
        };
        for k in 0..n {
            let t = k as f64 / RATE;
            let mut g = p.gain;
            if p.fade_in > 0.0 && t < p.fade_in { g *= (t / p.fade_in) as f32; }
            if p.fade_out > 0.0 && t > len - p.fade_out { g *= ((len - t) / p.fade_out).max(0.0) as f32; }
            let x = (from + t) * rate as f64;
            l[a + k] += at(cl, x) * g;
            r[a + k] += at(cr, x) * g;
        }
    }
    if l.is_empty() {
        bail!("書き出せる音声がありません");
    }
    let peak = l.iter().chain(r.iter()).fold(0.0f32, |m, v| m.max(v.abs()));
    let down = if peak > 0.99 { 0.99 / peak } else { 1.0 };
    let mut data = Vec::with_capacity(l.len() * 4);
    for (a, b) in l.iter().zip(r.iter()) {
        for v in [a, b] {
            data.extend_from_slice(&(((v * down).clamp(-1.0, 1.0) * 32767.0).round() as i16).to_le_bytes());
        }
    }
    Ok((write_wav(Format { tag: 1, channels: 2, rate: RATE as u32, bits: 16 }, &data), down))
}

/// One line as it is written out: where it starts on the timeline and the file of its take.
#[derive(Debug, Clone)]
pub struct Clip {
    pub speaker: String,
    pub text: String,
    /// The line's own wav in the export folder.
    pub file: std::path::PathBuf,
    pub start: f64,
    pub seconds: f64,
    pub rate: u32,
    /// The part of the file used starts this far into it (a sound cut at its head).
    pub from: f64,
    /// The file's whole length.
    pub total: f64,
    pub channels: u16,
}

/// A reference video, placed at 0.
#[derive(Debug, Clone)]
pub struct Video {
    pub file: std::path::PathBuf,
    pub seconds: f64,
}

fn srt_time(t: f64) -> String {
    let ms = (t.max(0.0) * 1000.0).round() as u64;
    format!("{:02}:{:02}:{:02},{:03}", ms / 3_600_000, ms / 60_000 % 60, ms / 1000 % 60, ms % 1000)
}

/// Subtitles: one cue for each line, from its start to its end.
pub fn srt(clips: &[Clip]) -> String {
    let mut v: Vec<&Clip> = clips.iter().collect();
    v.sort_by(|a, b| a.start.total_cmp(&b.start));
    let mut out = String::new();
    for (i, c) in v.iter().enumerate() {
        out.push_str(&format!("{}\r\n{} --> {}\r\n{}\r\n\r\n", i + 1, srt_time(c.start), srt_time(c.start + c.seconds), c.text));
    }
    out
}

/// The URL a video editor opens a file by. Under WSL, the Windows side reads it: a file on a
/// Windows drive by its drive letter, any other through \\wsl.localhost.
pub fn file_url(path: &std::path::Path) -> String {
    let p = path.to_string_lossy().replace('\\', "/");
    let enc = |s: &str| {
        s.bytes()
            .map(|b| match b {
                b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' | b'/' | b':' => (b as char).to_string(),
                _ => format!("%{b:02X}"),
            })
            .collect::<String>()
    };
    if let Ok(distro) = std::env::var("WSL_DISTRO_NAME") {
        let parts: Vec<&str> = p.splitn(4, '/').collect();
        if parts.len() == 4 && parts[1] == "mnt" && parts[2].len() == 1 {
            return format!("file:///{}:/{}", parts[2].to_uppercase(), enc(parts[3]));
        }
        return format!("file://wsl.localhost/{}{}", enc(&distro), enc(&p));
    }
    // Windows: C:/… has no slash of its own before it, and //server/… names its host.
    match p.as_bytes() {
        [b'/', b'/', ..] => format!("file:{}", enc(&p)),
        [_, b':', ..] => format!("file:///{}", enc(&p)),
        _ => format!("file://{}", enc(&p)),
    }
}

fn xml(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

/// The speakers in the order they first speak: one track each.
fn speakers(clips: &[Clip]) -> Vec<String> {
    let mut v: Vec<&Clip> = clips.iter().collect();
    v.sort_by(|a, b| a.start.total_cmp(&b.start));
    let mut out: Vec<String> = Vec::new();
    for c in v {
        if !out.contains(&c.speaker) {
            out.push(c.speaker.clone());
        }
    }
    out
}

/// Final Cut Pro XML (1.9, which DaVinci Resolve and Premiere read too). Times are in frames of
/// a 30 fps sequence; each speaker is one lane under a gap as long as the whole.
pub fn fcpxml(name: &str, clips: &[Clip], video: Option<&Video>) -> String {
    const FPS: f64 = 30.0;
    let fr = |t: f64| (t.max(0.0) * FPS).round() as i64;
    let tm = |f: i64| format!("{}/{}s", f * 100, (FPS as i64) * 100);
    let total = clips.iter().map(|c| fr(c.start) + fr(c.seconds)).chain(video.map(|v| fr(v.seconds))).max().unwrap_or(1).max(1);
    let lanes = speakers(clips);
    let mut res = String::from("    <format id=\"r0\" name=\"FFVideoFormat1080p30\" frameDuration=\"100/3000s\" width=\"1920\" height=\"1080\"/>\n");
    let mut spine = String::new();
    if let Some(v) = video {
        res.push_str(&format!(
            "    <asset id=\"v0\" name=\"{}\" start=\"0s\" duration=\"{}\" hasVideo=\"1\" hasAudio=\"1\" format=\"r0\"><media-rep kind=\"original-media\" src=\"{}\"/></asset>\n",
            xml(&v.file.file_name().unwrap_or_default().to_string_lossy()),
            tm(fr(v.seconds)),
            xml(&file_url(&v.file))
        ));
    }
    let mut inner = String::new();
    for (i, c) in clips.iter().enumerate() {
        let id = format!("a{}", i + 1);
        let fname = c.file.file_name().unwrap_or_default().to_string_lossy().into_owned();
        res.push_str(&format!(
            "    <asset id=\"{id}\" name=\"{}\" start=\"0s\" duration=\"{}/{}s\" hasAudio=\"1\" audioSources=\"1\" audioChannels=\"{}\" audioRate=\"{}\"><media-rep kind=\"original-media\" src=\"{}\"/></asset>\n",
            xml(&fname),
            (c.total.max(c.seconds) * c.rate as f64).round() as i64,
            c.rate,
            c.channels.max(1),
            c.rate,
            xml(&file_url(&c.file))
        ));
        let lane = lanes.iter().position(|s| s == &c.speaker).unwrap_or(0) as i64 + 1;
        // A clip is never longer than its file: the length is rounded down to a frame.
        let dur = ((c.seconds * FPS).floor() as i64).max(1);
        inner.push_str(&format!(
            "              <asset-clip ref=\"{id}\" lane=\"-{lane}\" offset=\"{}\" start=\"{}\" duration=\"{}\" name=\"{}\" role=\"dialogue.{}\"/>\n",
            tm(fr(c.start)),
            tm(fr(c.from)),
            tm(dur),
            xml(&format!("{}：{}", c.speaker, c.text)),
            xml(&c.speaker)
        ));
    }
    if let Some(v) = video {
        // The video sits above the gap, the lines below it.
        inner.insert_str(0, &format!("              <asset-clip ref=\"v0\" lane=\"1\" offset=\"0s\" start=\"0s\" duration=\"{}\" name=\"参照映像\"/>\n", tm(fr(v.seconds).max(1))));
    }
    spine.push_str(&format!("            <gap name=\"{}\" offset=\"0s\" start=\"0s\" duration=\"{}\">\n{inner}            </gap>\n", xml(name), tm(total)));
    format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!DOCTYPE fcpxml>\n<fcpxml version=\"1.9\">\n  <resources>\n{res}  </resources>\n  <library>\n    <event name=\"321CUE\">\n      <project name=\"{}\">\n        <sequence format=\"r0\" duration=\"{}\" tcStart=\"0s\" tcFormat=\"NDF\" audioLayout=\"stereo\" audioRate=\"48k\">\n          <spine>\n{spine}          </spine>\n        </sequence>\n      </project>\n    </event>\n  </library>\n</fcpxml>\n",
        xml(name),
        tm(total)
    )
}

/// OpenTimelineIO: one audio track for each speaker, gaps between the clips; the video, if
/// there is one, on a video track.
pub fn otio(name: &str, clips: &[Clip], video: Option<&Video>) -> String {
    use serde_json::json;
    let rt = |v: f64, rate: f64| json!({ "OTIO_SCHEMA": "RationalTime.1", "rate": rate, "value": v });
    let range = |start: f64, dur: f64, rate: f64| json!({ "OTIO_SCHEMA": "TimeRange.1", "start_time": rt(start, rate), "duration": rt(dur, rate) });
    let clip = |nm: &str, file: &std::path::Path, from: f64, seconds: f64, total: f64, rate: f64| {
        json!({
            "OTIO_SCHEMA": "Clip.2",
            "name": nm,
            "source_range": range((from * rate).round(), (seconds * rate).round(), rate),
            "media_references": { "DEFAULT_MEDIA": {
                "OTIO_SCHEMA": "ExternalReference.1",
                "target_url": file_url(file),
                "available_range": range(0.0, (total.max(from + seconds) * rate).round(), rate),
            }},
            "active_media_reference_key": "DEFAULT_MEDIA",
            "metadata": {},
        })
    };
    let gap = |seconds: f64, rate: f64| json!({ "OTIO_SCHEMA": "Gap.1", "name": "", "source_range": range(0.0, (seconds * rate).round(), rate), "metadata": {} });
    let mut tracks = Vec::new();
    if let Some(v) = video {
        tracks.push(json!({ "OTIO_SCHEMA": "Track.1", "name": "参照映像", "kind": "Video", "children": [clip("参照映像", &v.file, 0.0, v.seconds, v.seconds, 30.0)], "metadata": {} }));
    }
    for sp in speakers(clips) {
        let mut v: Vec<&Clip> = clips.iter().filter(|c| c.speaker == sp).collect();
        v.sort_by(|a, b| a.start.total_cmp(&b.start));
        // Two clips of one track that overlap: the later one goes on a further track of its own,
        // so none is moved from its time.
        let mut rows: Vec<(f64, Vec<serde_json::Value>)> = Vec::new();
        for c in v {
            let rate = c.rate as f64;
            let k = match rows.iter().position(|(at, _)| *at <= c.start + 1e-9) {
                Some(k) => k,
                None => { rows.push((0.0, Vec::new())); rows.len() - 1 }
            };
            let (at, children) = &mut rows[k];
            if c.start > *at + 1e-9 {
                children.push(gap(c.start - *at, rate));
            }
            children.push(clip(&format!("{}：{}", c.speaker, c.text), &c.file, c.from, c.seconds, c.total, rate));
            *at = c.start + (c.seconds * rate).round() / rate;
        }
        for (k, (_, children)) in rows.into_iter().enumerate() {
            let name = if k == 0 { sp.clone() } else { format!("{sp} {}", k + 1) };
            tracks.push(json!({ "OTIO_SCHEMA": "Track.1", "name": name, "kind": "Audio", "children": children, "metadata": {} }));
        }
    }
    let t = json!({
        "OTIO_SCHEMA": "Timeline.1",
        "name": name,
        "global_start_time": null,
        "tracks": { "OTIO_SCHEMA": "Stack.1", "name": "tracks", "children": tracks, "metadata": {} },
        "metadata": { "made_by": "321CUE" },
    });
    serde_json::to_string_pretty(&t).unwrap() + "\n"
}

/// Join wavs of one format, with `gap_ms` of silence between them.
#[cfg(test)]
pub fn join(parts: &[Vec<u8>], gap_ms: u32) -> Result<Vec<u8>> {
    let mut fmt: Option<Format> = None;
    let mut out = Vec::new();
    for (i, p) in parts.iter().enumerate() {
        let (f, data) = read_wav(p)?;
        match fmt {
            None => fmt = Some(f),
            Some(g) if g != f => bail!("テイクの音声形式が揃っていません（{}Hz と {}Hz）", g.rate, f.rate),
            _ => {}
        }
        if i > 0 {
            let n = f.rate as usize * gap_ms as usize / 1000 * f.block();
            // 8-bit PCM is unsigned: its silence is 128.
            let silence = if f.tag == 1 && f.bits == 8 { 128 } else { 0 };
            out.resize(out.len() + n, silence);
        }
        out.extend_from_slice(&data[..data.len() - data.len() % f.block().max(1)]);
    }
    let Some(f) = fmt else { bail!("書き出せるテイクがありません") };
    Ok(write_wav(f, &out))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::backend::{wav_bytes, wav_seconds};

    #[test]
    fn joined_length_is_the_parts_and_the_gaps() {
        let a = wav_bytes(&vec![1u8; 24_000 * 2], 24_000); // 1.0 s
        let b = wav_bytes(&vec![2u8; 12_000 * 2], 24_000); // 0.5 s
        let j = join(&[a, b], 300).unwrap();
        assert!((wav_seconds(&j).unwrap() - 1.8).abs() < 1e-9);
    }

    #[test]
    fn a_broken_sound_is_refused_and_no_mix_is_endless() {
        let part = |wav, start| Part { wav, start, from: 0.0, len: None, gain: 1.0, fade_in: 0.0, fade_out: 0.0 };
        let wav = |rate, channels, n: usize| write_wav(Format { tag: 1, channels, rate, bits: 16 }, &vec![0; n]);
        assert!(mix(&[part(wav(0, 1, 0), 0.0)]).is_err() && mix(&[part(wav(0, 1, 100), 0.0)]).is_err() && mix(&[part(wav(24_000, 0, 100), 0.0)]).is_err());
        assert_eq!(wav_seconds(&wav(0, 1, 100)), None);
        assert!(mix(&[part(wav(24_000, 1, 100), 1e300)]).is_err());
    }

    #[test]
    fn mixed_parts_are_48k_stereo_and_never_past_full_scale() {
        // Two loud mono 24 kHz tones on top of each other, one cut and faded.
        let tone = |v: i16, n: usize| write_wav(Format { tag: 1, channels: 1, rate: 24_000, bits: 16 }, &v.to_le_bytes().repeat(n));
        let parts = [
            Part { wav: tone(30_000, 24_000), start: 0.0, from: 0.0, len: None, gain: 1.0, fade_in: 0.0, fade_out: 0.0 },
            Part { wav: tone(30_000, 24_000), start: 0.5, from: 0.25, len: Some(0.5), gain: 1.0, fade_in: 0.1, fade_out: 0.1 },
        ];
        let (wav, down) = mix(&parts).unwrap();
        let (f, data) = read_wav(&wav).unwrap();
        assert_eq!((f.rate, f.channels, f.bits), (48_000, 2, 16));
        assert_eq!(data.len(), 48_000 * 4);
        assert!(down < 1.0);
        let peak = data.chunks_exact(2).map(|s| i16::from_le_bytes([s[0], s[1]]).unsigned_abs()).max().unwrap();
        assert!(peak <= 32_767 && peak > 32_000);
    }

    #[test]
    fn placed_parts_overlap_by_adding() {
        let one = |v: i16, n: usize| wav_bytes(&v.to_le_bytes().repeat(n), 1000);
        let j = place(&[(one(100, 1000), 0.0), (one(50, 1000), 0.5)]).unwrap();
        assert!((wav_seconds(&j).unwrap() - 1.5).abs() < 1e-9);
        let (_, d) = read_wav(&j).unwrap();
        let at = |k: usize| i16::from_le_bytes([d[k * 2], d[k * 2 + 1]]);
        assert_eq!((at(100), at(700), at(1200)), (100, 150, 50));
    }

    fn clip(sp: &str, start: f64, seconds: f64) -> Clip {
        Clip { speaker: sp.into(), text: format!("{sp}の行"), file: format!("/x/{sp}.wav").into(), start, seconds, rate: 24_000, from: 0.0, total: seconds, channels: 1 }
    }

    #[test]
    fn srt_lists_lines_by_start_with_their_times() {
        let s = srt(&[clip("みけ", 2.5, 1.0), clip("あいこ", 0.0, 1.25)]);
        assert!(s.starts_with("1\r\n00:00:00,000 --> 00:00:01,250\r\nあいこの行\r\n\r\n2\r\n00:00:02,500 --> 00:00:03,500\r\nみけの行"));
    }

    #[test]
    fn timelines_put_each_speaker_on_a_track() {
        let clips = [clip("あいこ", 0.0, 1.0), clip("みけ", 1.3, 1.0), clip("あいこ", 2.6, 1.0)];
        let f = fcpxml("駅", &clips, None);
        assert_eq!(f.matches("lane=\"-1\"").count(), 2);
        assert_eq!(f.matches("lane=\"-2\"").count(), 1);
        assert!(f.contains("offset=\"7800/3000s\""), "2.6 s is frame 78");
        let o: serde_json::Value = serde_json::from_str(&otio("駅", &clips, None)).unwrap();
        let tracks = o["tracks"]["children"].as_array().unwrap();
        assert_eq!(tracks.len(), 2);
        // あいこ: clip, gap of 1.6 s, clip.
        let a = tracks[0]["children"].as_array().unwrap();
        assert_eq!(a[1]["OTIO_SCHEMA"], "Gap.1");
        assert_eq!(a[1]["source_range"]["duration"]["value"], 1.6 * 24_000.0);
    }

    #[test]
    fn different_rates_are_refused() {
        let a = wav_bytes(&[0u8; 4], 24_000);
        let b = wav_bytes(&[0u8; 4], 48_000);
        assert!(join(&[a, b], 300).is_err());
    }
}
