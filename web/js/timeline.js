// ---------- timeline: lanes per persona, clips at their times, the gap dragged ----------
// Pixels per second: the ends of the timeline's scrollbar, or the wheel with Ctrl over the lanes.
// Kept in this browser. 4 to 256.
let PPS = Math.min(256, Math.max(4, Number(localStorage.getItem("cue.pps")) || 25));
// Zoomed around a time that stays where it is on the screen (the playhead, or where the hand is).
function zoomTo(pps, about) {
  pps = Math.min(256, Math.max(4, pps));
  if (pps === PPS) return;
  const sc = $("tl-scroll");
  const t = about ?? tlTime;
  const x = t * PPS - sc.scrollLeft;
  PPS = pps;
  localStorage.setItem("cue.pps", String(Math.round(PPS * 100) / 100));
  paintTimeline();
  sc.scrollLeft = Math.max(0, t * PPS - x);
  paintZoomBar();
}
// The thumb: as wide as the part in view, where that part is. The bar spans the lanes only.
function paintZoomBar() {
  const sc = $("tl-scroll"), bar = $("tl-bar"), th = $("tl-thumb");
  if (!sc.clientWidth) return;
  const tr = $("timeline").getBoundingClientRect(), sr = sc.getBoundingClientRect();
  const pad = parseFloat(getComputedStyle($("timeline")).paddingLeft), lead = parseFloat(getComputedStyle($("tl-canvas")).marginLeft);
  bar.style.marginLeft = `${sr.left - tr.left - pad + lead}px`;   // from where 0s stands
  bar.style.marginRight = `${tr.right - sr.right - pad}px`;
  const cw = $("tl-canvas").offsetWidth, vis = sc.clientWidth, bw = bar.clientWidth;
  const w = Math.min(bw, Math.max(28, vis / cw * bw));
  const room = cw - vis;
  th.style.width = `${w}px`;
  th.style.left = `${room > 0 ? sc.scrollLeft / room * (bw - w) : 0}px`;
  $("tl-zs").style.setProperty("--v", String(Math.log(PPS / 4) / Math.log(64)));
}
// The slider and the magnifiers beside it: zoomed about the playhead while it is in view, else
// about the middle of the view.
{
  const zs = $("tl-zs");
  const about = () => {
    const sc = $("tl-scroll"), x = tlTime * PPS - sc.scrollLeft;
    return x >= 0 && x <= sc.clientWidth ? tlTime : (sc.scrollLeft + sc.clientWidth / 2) / PPS;
  };
  const at = ev => { const r = zs.getBoundingClientRect(); return Math.min(1, Math.max(0, (ev.clientX - r.left - 6) / (r.width - 12))); };
  zs.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    e.preventDefault();
    try { zs.setPointerCapture(e.pointerId); } catch {}
    zs.classList.add("held");
    const t = about();
    const to = ev => zoomTo(4 * Math.pow(64, at(ev)), t);
    to(e);
    const up = () => { zs.removeEventListener("pointermove", to); zs.removeEventListener("pointerup", up); zs.classList.remove("held"); };
    zs.addEventListener("pointermove", to);
    zs.addEventListener("pointerup", up);
  });
  $("tl-zin").onclick = () => zoomTo(PPS * 1.5, about());
  $("tl-zout").onclick = () => zoomTo(PPS / 1.5, about());
}
// How loud everything plays here, apart from each clip's level: heard only, not written out.
// Squared, so the slider moves evenly to the ear.
let hearVol = Math.min(1, Math.max(0, parseFloat(localStorage.getItem("cue.vol") ?? "1") || 0));
const hearLevel = () => hearVol * hearVol;
audio.volume = hearLevel();
// It waits behind its button: resting on it raises an upright slider over it, gone when the hand
// leaves the two (not while the knob is held). A press on the button silences, and again brings back
// the level there was. The icon has two waves, one below half, a cross at 0.
{
  const btn = $("tl-master");
  let box = null, held = false, timer = null;
  let back = parseFloat(localStorage.getItem("cue.vol.back")) || hearVol || 1;   // the level before 0
  const stay = () => { clearTimeout(timer); if (box) box.classList.remove("out"); };
  const later = (f, ms) => { stay(); timer = setTimeout(f, ms); };
  const leave = () => later(() => {
    if (!box || held) return;
    box.classList.add("out");
    timer = setTimeout(() => box.remove(), 180);
  }, 200);
  const show = () => {
    const name = hearVol === 0 ? "vol-x" : hearVol < 0.5 ? "vol-1" : "vol", pc = `${Math.round(hearVol * 100)}%`;
    btn.querySelector("use").setAttribute("href", `#i-${name}`);
    btn.setAttribute("aria-label", hearVol === 0 ? "再生音量、消音中。クリックで解除" : `再生音量 ${pc}。クリックで消音`);
    if (box) { box.querySelector(".slider").style.setProperty("--v", String(hearVol)); box.querySelector(".n").textContent = pc; }
    audio.volume = hearLevel();
    if (scene && scene.master) scene.master.gain.value = MUTED ? 0 : hearLevel();
  };
  const keep = () => {
    if (hearVol > 0) { back = hearVol; localStorage.setItem("cue.vol.back", String(back)); }
    localStorage.setItem("cue.vol", String(Math.round(hearVol * 1000) / 1000));
  };
  show();
  const open = () => {
    stay();
    if (box && box.isConnected) return;
    const ms = el("div", "slider up");
    ms.setAttribute("role", "slider");
    ms.setAttribute("aria-label", "再生音量");
    ms.setAttribute("aria-orientation", "vertical");
    ms.innerHTML = '<i class="track"></i><i class="knob"></i>';
    const n = el("span", "n");
    showMenu(btn.getBoundingClientRect(), menu => { box = menu; box.classList.add("vol"); box.append(n, ms); show(); }, { side: "above", align: "center", gap: 6 });
    const at = ev => { const r = ms.getBoundingClientRect(); return Math.min(1, Math.max(0, (r.bottom - 6 - ev.clientY) / (r.height - 12))); };
    ms.addEventListener("pointerdown", e => {
      if (e.button !== 0) return;
      e.preventDefault();
      try { ms.setPointerCapture(e.pointerId); } catch {}
      held = true;
      ms.classList.add("held");
      const to = ev => { hearVol = at(ev); show(); };
      to(e);
      ms.addEventListener("pointermove", to);
      ms.addEventListener("lostpointercapture", () => {
        ms.removeEventListener("pointermove", to);
        ms.classList.remove("held");
        held = false;
        keep();
        if (!box.matches(":hover")) leave();
      }, { once: true });
    });
    box.addEventListener("mouseenter", stay);
    box.addEventListener("mouseleave", leave);
  };
  btn.onclick = () => { open(); keep(); hearVol = hearVol > 0 ? 0 : back; show(); keep(); };
  // Another window open is not shut by a hand passing over.
  btn.addEventListener("mouseenter", () => later(() => { if (!floating()) open(); }, box && box.isConnected ? 0 : 120));
  btn.addEventListener("mouseleave", leave);
}
{
  const bar = $("tl-bar"), th = $("tl-thumb");
  // The part in view, from a to b seconds, fills the lanes.
  const showSpan = (a, b) => {
    const sc = $("tl-scroll");
    PPS = Math.min(256, Math.max(4, sc.clientWidth / Math.max(0.05, b - a)));
    localStorage.setItem("cue.pps", String(Math.round(PPS * 100) / 100));
    paintTimeline();
    sc.scrollLeft = Math.max(0, a * PPS);
    paintZoomBar();
  };
  bar.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    e.preventDefault();
    const sc = $("tl-scroll");
    const bw = bar.clientWidth, cw = $("tl-canvas").offsetWidth, vis = sc.clientWidth;
    const D = cw / PPS;
    if (!th.contains(e.target)) {
      // Pressed beside the thumb: the view centres there.
      const x = e.clientX - bar.getBoundingClientRect().left;
      sc.scrollLeft = x / bw * cw - vis / 2;
      return;
    }
    const which = e.target.classList.contains("l") ? "l" : e.target.classList.contains("r") ? "r" : "m";
    const a0 = sc.scrollLeft / PPS, b0 = (sc.scrollLeft + vis) / PPS, x0 = e.clientX;
    th.classList.add("held");
    try { bar.setPointerCapture(e.pointerId); } catch {}
    const move = ev => {
      const dt = (ev.clientX - x0) / bw * D;
      if (which === "m") sc.scrollLeft = (a0 + dt) * PPS;
      else if (which === "l") showSpan(Math.max(0, Math.min(b0 - 0.2, a0 + dt)), b0);
      else showSpan(a0, Math.max(a0 + 0.2, b0 + dt));
    };
    const up = () => {
      th.classList.remove("held");
      bar.removeEventListener("pointermove", move);
      bar.removeEventListener("pointerup", up);
    };
    bar.addEventListener("pointermove", move);
    bar.addEventListener("pointerup", up);
  });
  $("tl-scroll").addEventListener("scroll", paintZoomBar, { passive: true });
  addEventListener("resize", paintZoomBar);
}
// The step between two marked seconds: wide enough that the figures do not touch.
function tickStep() {
  for (const s of [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300]) if (s * PPS >= 56) return s;
  return 600;
}
const tickLabel = t => t >= 60 ? `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, "0")}` : `${t}s`;
let tlTime = 0;               // the playhead, in seconds
// IN and OUT: the part played, kept for each script. Either may be unset (null). Loop: played again
// and again from IN while on.
let inoutFor = null;
// IN and OUT: a stretch that playing keeps to. Set where the playhead stands with the IN and OUT
// buttons (on a long timeline, go there and press), then fine-tuned by dragging their marks on the
// ruler. × takes them away. Kept for each script in this browser.
let tlIn = null, tlOut = null, tlLoop = localStorage.getItem("cue.loop") === "1";
const inoutKey = () => state ? `cue.inout:${state.path}` : null;
const areaIn = () => tlIn;
const areaOut = () => tlOut;
const tlEnd = () => Math.max(1, ...tlItems.map(x => x.end), ...TL().sounds.map(s => s.start + s.len));
function loadInOut() {
  const k = inoutKey();
  let v = null;
  try { v = k && JSON.parse(localStorage.getItem(k) || "null"); } catch {}
  if (v && !Array.isArray(v)) v = v.on ? [v.a, v.b] : null;
  tlIn = v && v[0] != null ? v[0] : null;
  tlOut = v && v[1] != null ? v[1] : null;
}
function saveInOut() {
  const k = inoutKey();
  if (!k) return;
  if (tlIn === null && tlOut === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify([tlIn, tlOut]));
  paintInOut();
}
function paintInOut() {
  const set = tlIn !== null || tlOut !== null;
  $("tl-in").classList.toggle("on", tlIn !== null);
  $("tl-out").classList.toggle("on", tlOut !== null);
  $("tl-in").dataset.tip = tlIn !== null ? `IN ${fmt(tlIn)} · 今の位置に (I)` : "今の位置を IN にする (I)";
  $("tl-out").dataset.tip = tlOut !== null ? `OUT ${fmt(tlOut)} · 今の位置に (O)` : "今の位置を OUT にする (O)";
  $("tl-inout-x").toggleAttribute("aria-disabled", !set);
  $("tl-inout-x").dataset.tip = set ? "IN と OUT を外す" : "IN と OUT は設定されていません";
  const lp = $("tl-loop");
  lp.querySelector("use").setAttribute("href", tlLoop ? "#i-repeat" : "#i-repeat-off");
  lp.setAttribute("aria-checked", tlLoop ? "true" : "false");
  lp.dataset.tip = tlLoop ? "くり返し：オン" : "くり返し：オフ";
  const cv = $("tl-canvas");
  let band = $("tl-range");
  if (!set) { if (band) band.remove(); return; }
  if (!band) {
    band = el("div", "tl-range");
    band.id = "tl-range";
    const grab = el("i", "wa-bar");
    grab.addEventListener("pointerdown", e => dragArea(e, grab));
    band.appendChild(grab);
    for (const side of ["l", "r"]) {
      const h = el("i", `wa-h ${side}`);
      h.addEventListener("pointerdown", e => dragAreaEnd(e, side, h));
      band.appendChild(h);
    }
  }
  if (band.parentNode !== cv) cv.prepend(band);
  const a = tlIn ?? 0, b2 = tlOut ?? tlEnd();
  band.classList.toggle("no-in", tlIn === null);
  band.classList.toggle("no-out", tlOut === null);
  band.style.left = `${a * PPS}px`;
  band.style.width = `${Math.max(2, (b2 - a) * PPS)}px`;
}
// The stretch between IN and OUT, held on the ruler and dragged: both move together, the start
// catching on the playhead and the clips' ends. Let go without moving, the playhead goes there.
function dragArea(e, grab) {
  if (e.button !== 0) return;
  e.preventDefault(); e.stopPropagation();
  try { grab.setPointerCapture(e.pointerId); } catch {}
  const x0 = e.clientX, a0 = tlIn ?? 0, b0 = tlOut ?? tlEnd();
  let moved = false;
  const move = ev => {
    const dx = ev.clientX - x0;
    if (!moved && Math.abs(dx) < 3) return;
    moved = true;
    grab.classList.add("moving");
    let a = snapTime(a0 + dx / PPS, new Set());
    const bEnd = snapTime(b0 + dx / PPS, new Set());
    if (Math.abs(bEnd - (b0 + dx / PPS)) < Math.abs(a - (a0 + dx / PPS))) a = bEnd - (b0 - a0);
    a = Math.max(0, Math.round(a * 100) / 100);
    tlIn = a; tlOut = Math.round((a + b0 - a0) * 100) / 100;
    paintInOut();
    badge(ev, `${fmt(tlIn)} 〜 ${fmt(tlOut)}`);
  };
  const up = ev => {
    grab.removeEventListener("pointermove", move);
    grab.removeEventListener("pointerup", up);
    grab.classList.remove("moving");
    badge(null);
    if (moved) { saveInOut(); return; }
    if (scene) stopAll();
    tlTime = Math.max(0, (ev.clientX - $("tl-canvas").getBoundingClientRect().left) / PPS);
    paintPlayhead();
  };
  grab.addEventListener("pointermove", move);
  grab.addEventListener("pointerup", up);
}
// An end of the work area dragged along the ruler; it catches on the playhead and the clips' ends.
function dragAreaEnd(e, side, h) {
  if (e.button !== 0) return;
  e.preventDefault(); e.stopPropagation();
  try { h.setPointerCapture(e.pointerId); } catch {}
  const x0 = e.clientX, t0 = side === "l" ? tlIn ?? 0 : tlOut ?? tlEnd();
  const move = ev => {
    let t = Math.max(0, snapTime(t0 + (ev.clientX - x0) / PPS, new Set()));
    t = Math.round(t * 100) / 100;
    if (side === "l") tlIn = Math.min(t, (tlOut ?? tlEnd()) - 0.1); else tlOut = Math.max(t, (tlIn ?? 0) + 0.1);
    paintInOut();
    badge(ev, `${side === "l" ? "IN" : "OUT"} ${fmt(side === "l" ? tlIn : tlOut)}`);
  };
  const up = () => { h.removeEventListener("pointermove", move); h.removeEventListener("pointerup", up); badge(null); saveInOut(); };
  h.addEventListener("pointermove", move);
  h.addEventListener("pointerup", up);
}
$("tl-in").onclick = () => { const t = scene ? sceneTime() : tlTime; tlIn = Math.round(t * 100) / 100; if (tlOut !== null && tlOut <= tlIn) tlOut = null; saveInOut(); };
$("tl-out").onclick = () => { const t = scene ? sceneTime() : tlTime; tlOut = Math.round(t * 100) / 100; if (tlIn !== null && tlIn >= tlOut) tlIn = null; saveInOut(); };
$("tl-inout-x").onclick = () => { if (tlIn === null && tlOut === null) return; tlIn = tlOut = null; saveInOut(); };
$("tl-loop").onclick = () => { tlLoop = !tlLoop; localStorage.setItem("cue.loop", tlLoop ? "1" : "0"); paintInOut(); };
$("tl-stop").onclick = () => { stopAll(); tlTime = areaIn() ?? 0; paintPlayhead(); };
let tlItems = [];             // [{i, start, dur, end, speaker, url, cls}]
function durOf(ls, body) {
  if (ls) {
    const all = [...ls.takes, ...(ls.old_takes || [])];
    const take = (ls.adopted && all.find(t => t && t.id === ls.adopted)) || ls.takes.find(Boolean);
    if (take && take.seconds) return { dur: take.seconds, url: take.url };
  }
  return { dur: 0.4 + [...plainWords(body)].length * 0.11, url: null };
}
const fmt = s => {
  const m = Math.floor(s / 60), r = s - m * 60;
  return `${String(m).padStart(2, "0")}:${r.toFixed(1).padStart(4, "0")}`;
};
// Drawn again only when what it shows changed: the clips, the scene headings, the personas'
// colours or the width it has. Typing in a line, saving it, a take arriving for another line, all
// leave it as it is.
// What the timeline holds besides the words: every line's entry (in dialogue order), the sounds
// that are not in the script, and the lanes' levels.
const TL = () => (state && state.timeline) || { lines: [], sounds: [], lanes: {} };
const dbf = x => Math.pow(10, (x || 0) / 20);
const laneOf = key => TL().lanes[key] || { gain: 0, mute: false, solo: false };
// A lane's level as a factor: silent when muted, or when another lane is soloed and it is not.
function laneLevel(key) {
  const solo = Object.values(TL().lanes).some(l => l.solo);
  const l = laneOf(key);
  return l.mute || (solo && !l.solo) ? 0 : dbf(l.gain);
}
const lineGainOf = it => (it.dialogue != null && TL().lines[it.dialogue] && TL().lines[it.dialogue].gain) || 0;
const mediaUrl = f => `/media?f=${encodeURIComponent(f)}`;
// Chosen on the timeline: "l<row>" for a line, "s<id>" for a sound, "L<lane key>" for a lane.
let tlSel = new Set();
let tlLanes = [];             // [{key, name, speaker?, sound?}], top to bottom
const LANE_TOP = 40, LANE_H = 44, CLIP_H = 36, CLIP_IN = (LANE_H - CLIP_H) / 2;

// ---------- waveforms: drawn inside the clips, from the sound itself ----------
const peakCache = new Map();  // url → Promise<{rate, p}>: the loudest sample of each 1/200 s
function peaksOf(url) {
  if (!peakCache.has(url)) {
    actx = actx || new AudioContext();
    peakCache.set(url, bufferOf(url).then(b => {
      if (!b) return null;
      const rate = 200, step = b.sampleRate / rate, n = Math.ceil(b.length / step);
      const p = new Float32Array(n);
      for (let c = 0; c < b.numberOfChannels; c++) {
        const d = b.getChannelData(c);
        for (let k = 0; k < n; k++) {
          let m = p[k];
          const e = Math.min(d.length, Math.floor((k + 1) * step));
          for (let j = Math.floor(k * step); j < e; j += 4) { const v = Math.abs(d[j]); if (v > m) m = v; }
          p[k] = m;
        }
      }
      return { rate, p };
    }));
    if (peakCache.size > 400) peakCache.delete(peakCache.keys().next().value);
  }
  return peakCache.get(url);
}
function drawWave(c, url, from, len, gain = 0) {
  const cvs = el("canvas", "wave");
  c.prepend(cvs);
  peaksOf(url).then(pk => {
    if (!pk || !cvs.isConnected) return;
    const w = c.offsetWidth, h = cvs.offsetHeight, r = devicePixelRatio || 1;
    if (!w || !h) { timelineKey = ""; return; }   // another page is shown: drawn when this one is back
    cvs.width = Math.round(w * r);
    cvs.height = Math.round(h * r);
    const g = cvs.getContext("2d");
    g.scale(r, r);
    g.fillStyle = getComputedStyle(c).color;
    const per = len / w, k0 = dbf(gain);
    for (let x = 0; x < w; x++) {
      const a = Math.floor((from + x * per) * pk.rate), b = Math.max(a + 1, Math.floor((from + (x + 1) * per) * pk.rate));
      let m = 0;
      for (let k = a; k < b && k < pk.p.length; k++) if (pk.p[k] > m) m = pk.p[k];
      const y = Math.max(0.5, Math.min(1, m * k0) * h / 2);
      g.fillRect(x, h / 2 - y, 1, y * 2);
    }
  });
}

// ---------- drawing ----------
let timelineKey = "";
function paintTimeline() {
  if (!state || $("view-script").hidden) return;
  const items = layoutTimeline();
  const T = TL();
  const headings = rows.map((r, i) => /^[ 　\t]*[#＃]/.test(r.raw) ? [i, parseRaw(r.raw).body] : null).filter(Boolean);
  const key = JSON.stringify([items, headings, state.personas, T.sounds, T.lanes, T.lines.map(l => l.gain || 0), [...tlSel], $("tl-scroll").clientWidth, PPS, isDark()]);
  if (key === timelineKey && $("playhead")) { paintPlayhead(); paintZoomBar(); applyLanes(); return; }
  timelineKey = key;
  tlItems = items;
  const total = Math.max(0, ...tlItems.map(x => x.end), ...T.sounds.map(s => s.start + s.len));
  $("tl-total").textContent = `/ ${fmt(total)}`;
  const speakers = [...new Set(tlItems.map(x => x.speaker))];
  // The speakers' lanes, then the sounds' lanes, as many as are used. A sound dropped under them
  // makes the next one.
  const nSound = Math.max(0, ...T.sounds.map(s => s.lane + 1));
  tlLanes = [
    ...speakers.map(s => ({ key: `@${s}`, name: s, speaker: s })),
    ...Array.from({ length: nSound }, (_, k) => ({ key: `s${k}`, name: `音${k + 1}`, sound: k })),
  ];
  const laneY = key => LANE_TOP + tlLanes.findIndex(l => l.key === key) * LANE_H;
  const names = $("tl-names");
  names.textContent = "";
  for (const ln of tlLanes) names.appendChild(laneName(ln));
  const cv = $("tl-canvas");
  const w = Math.max($("tl-scroll").clientWidth - parseFloat(getComputedStyle(cv).marginLeft), (total + 4) * PPS);
  cv.style.width = `${w}px`;
  cv.style.height = `${LANE_TOP + (tlLanes.length + 1) * LANE_H}px`;
  cv.textContent = "";
  const step = tickStep();
  for (let t = 0; t * PPS < w; t += step) {
    const k = el("span", "tl-tick", tickLabel(t));
    k.style.left = `${t * PPS}px`;
    cv.appendChild(k);
  }
  // Scene headings, where the scene's first line starts.
  let lastHeading = null;
  rows.forEach((row, i) => {
    const p = parseRaw(row.raw);
    if (p.kind === "heading") lastHeading = p.body;
    const it = tlItems.find(x => x.i === i);
    if (it && lastHeading !== null) {
      const lab = el("span", "tl-scene");
      lab.innerHTML = `<span>#</span> ${esc(lastHeading)}`;
      lab.style.left = `${it.start * PPS}px`;
      lab.dataset.i = it.i;
      cv.appendChild(lab);
      lastHeading = null;
    }
  });
  for (const it of tlItems) {
    const silent = laneLevel(`@${it.speaker}`) === 0;
    const c = el("div", `clip ${it.cls}` + (it.at !== null ? " pinned" : "") + (it.overlap ? " overlap" : "") + (tlSel.has(`l${it.i}`) ? " sel" : "") + (silent ? " silent" : ""));
    const [bg, fg] = colorOf(it.speaker);
    c.appendChild(el("span", "clip-t", it.body));
    c.style.background = bg;
    c.style.color = fg;
    c.style.left = `${it.start * PPS}px`;
    c.style.top = `${laneY(`@${it.speaker}`) + CLIP_IN}px`;
    c.style.width = `${Math.max(14, it.dur * PPS - 2)}px`;
    // Said only when something is off.
    c.title = it.overlap ? "前のセリフと重なっています" : it.url ? "" : "音声がまだないため、長さは目安です";
    c.dataset.i = it.i;
    c.addEventListener("pointerdown", e => dragClip(e, it, c));
    cv.appendChild(c);
    if (it.url) drawWave(c, it.url, 0, it.dur, lineGainOf(it));
    // Fixed at its time: its top left corner turned red (.pinned). Nothing to press on the clip (it
    // is fixed and let go from the bar, or with P), so a press on the clip is always a drag.
  }
  for (const s of T.sounds) {
    const c = el("div", "clip snd" + (tlSel.has(`s${s.id}`) ? " sel" : "") + (laneLevel(`s${s.lane}`) === 0 ? " silent" : ""));
    c.dataset.s = s.id;
    c.appendChild(el("span", "clip-t", s.name));
    for (const k of ["fade in", "fade out", "cut l", "cut r", "fh in", "fh out"]) c.appendChild(el("i", k));
    placeSound(c, s, laneY(`s${s.lane}`));
    c.addEventListener("pointerdown", e => dragSound(e, s, c));
    cv.appendChild(c);
    drawWave(c, mediaUrl(s.file), s.from, s.len, s.gain);
    for (const [k, f] of [["in", "fade_in"], ["out", "fade_out"]]) {
      c.querySelector(`.fh.${k}`).addEventListener("dblclick", e => { e.stopPropagation(); if (s[f]) tlEdit(() => api("PATCH", `/api/sounds/${s.id}`, { [f]: 0 })); });
    }
  }
  // In the row under the lanes, where a dropped sound makes a new one; kept at the left of the view.
  const hint = el("div", "tl-drop-hint");
  hint.id = "tl-drop-hint";
  hint.append(icon("vol"), el("span", "", "音声ファイルをここにドロップ"));
  hint.style.top = `${LANE_TOP + tlLanes.length * LANE_H + CLIP_IN}px`;
  cv.appendChild(hint);
  keepDropHint();
  const ph = el("div", "playhead");
  ph.id = "playhead";
  cv.appendChild(ph);
  paintInOut();
  paintPlayhead();
  paintZoomBar();
  paintSelTools();
  applyLanes();
}
function keepDropHint() {
  const h = $("tl-drop-hint");
  if (h) h.style.left = `${$("tl-scroll").scrollLeft + 4}px`;
}
$("tl-scroll").addEventListener("scroll", keepDropHint);
// A sound clip's box, its fades and the handles of the fades, where `s` says.
function placeSound(c, s, top) {
  c.style.left = `${s.start * PPS}px`;
  c.style.width = `${Math.max(8, s.len * PPS)}px`;
  if (top != null) c.style.top = `${top + CLIP_IN}px`;
  c.querySelector(".fade.in").style.width = `${s.fade_in * PPS}px`;
  c.querySelector(".fade.out").style.width = `${s.fade_out * PPS}px`;
  c.querySelector(".fh.in").style.left = `${s.fade_in * PPS}px`;
  c.querySelector(".fh.out").style.right = `${s.fade_out * PPS}px`;
}
// A lane's name: who speaks on it, or which sound lane. Mute and solo beside it, seen while the
// hand is on it or while they are on.
function laneName(ln) {
  const l = laneOf(ln.key);
  const d = el("div", "lane");
  if (ln.speaker) d.appendChild(avatar(ln.speaker));
  else { const av = el("span", "av"); av.appendChild(icon("vol")); d.appendChild(av); }
  d.appendChild(el("span", "lane-n", ln.name));
  d.appendChild(laneLevelField(ln.key));
  for (const [k, label, title] of [["mute", "M", "消音"], ["solo", "S", "このトラックだけ再生"]]) {
    const b = el("button", "lane-b" + (l[k] ? " on" : ""), label);
    b.dataset.tip = `${title}：${l[k] ? "オン" : "オフ"}`;
    b.setAttribute("role", "switch");
    b.setAttribute("aria-checked", l[k] ? "true" : "false");
    b.onclick = e => { e.stopPropagation(); setLane(ln.key, { [k]: !l[k] }); };
    d.appendChild(b);
  }
  return d;
}
function setLane(key, change) {
  const l = { ...laneOf(key), ...change };
  return tlEdit(() => api("POST", "/api/lane", { key, gain: l.gain || 0, mute: !!l.mute, solo: !!l.solo }));
}

// ---------- what is chosen: its level, and taking sounds away ----------
// In the bar, in seats of their own: the pin, the trash and, last, the chosen clips' level (dragged
// sideways, Shift finer, pressed to type, double-clicked back to 0dB). Greyed while nothing is chosen.
// Several chosen take the same level.
function chosenClips() {
  const T = TL();
  const lines = tlItems.filter(x => tlSel.has(`l${x.i}`) && x.dialogue !== null);
  const sounds = T.sounds.filter(s => tlSel.has(`s${s.id}`));
  return { lines, sounds };
}
function paintSelTools() {
  const { lines, sounds } = chosenClips();
  const pl = lines.filter(x => x.dialogue !== null), fixed = pl.length > 0 && pl.every(x => x.at !== null);
  const pin = $("tl-pin");
  pin.toggleAttribute("aria-disabled", !pl.length);
  pin.classList.toggle("on", fixed);
  pin.setAttribute("aria-pressed", fixed ? "true" : "false");
  pin.dataset.tip = !pl.length ? "位置を固定 · セリフを選ぶと使えます" : fixed ? "固定を解除 (P)" : "位置を固定 (P)";
  const b = $("tl-trash");
  b.toggleAttribute("aria-disabled", !lines.length && !sounds.length);
  b.dataset.tip = lines.length || sounds.length ? "選択中のクリップを削除 (Del)" : "削除 · クリップを選ぶと使えます";
  const seat = $("tl-vol");
  seat.textContent = "";
  const gains = [...lines.map(lineGainOf), ...sounds.map(s => s.gain || 0)];
  const none = !gains.length;
  const same = gains.every(g => Math.abs(g - gains[0]) < 1e-6);
  const g0 = none ? 0 : same ? gains[0] : 0;
  seat.classList.toggle("idle", none);
  seat.appendChild(icon("vol"));
  const waves = () => [...lines.map(x => $("tl-canvas").querySelector(`.clip[data-i="${x.i}"] .wave`)), ...sounds.map(s => $("tl-canvas").querySelector(`.clip.snd[data-s="${s.id}"] .wave`))];
  const before = [...lines.map(lineGainOf), ...sounds.map(s => s.gain || 0)];
  const live = v => waves().forEach((w, k) => { if (w) w.style.transform = `scaleY(${Math.min(4, dbf(v) / dbf(before[k]))})`; });
  const commit = v => tlEdit(async () => {
    for (const x of lines) await api("POST", "/api/linegain", { dialogue: x.dialogue, gain: v || null });
    for (const s of sounds) await api("PATCH", `/api/sounds/${s.id}`, { gain: v });
  });
  const f = numField({ k: "vol", value: g0, min: LV_MIN, max: LV_MAX, step: 0.1, dec: 1, unit: "dB", off: none }, live, commit);
  if (!none && !same) f.querySelector(".fld-v").textContent = "—";
  f.dataset.tip = none ? "音量 · クリップを選ぶと使えます" : "選択中のクリップの音量 · 左右にドラッグで変更（Shift で微調整）、クリックで入力、ダブルクリックで 0dB";
  // Back to 0dB as a lane's level is: a double-click on the figure, not a button of its own.
  f.addEventListener("dblclick", e => { e.stopPropagation(); if (!none && gains.some(g => Math.abs(g) > 1e-6)) commit(0); });
  seat.appendChild(f);
}
$("tl-pin").onclick = () => { if (!$("tl-pin").hasAttribute("aria-disabled")) togglePin(); };
$("tl-trash").onclick = () => removeChosen();

const LV_MIN = -24, LV_MAX = 12;
// ---------- the figure beside the hand while dragging ----------
// Floats over everything, so nothing else moves while it changes.
const badgeEl = el("div", "badge");
badgeEl.id = "badge";
badgeEl.hidden = true;
document.body.appendChild(badgeEl);
function badge(ev, text) {
  if (!ev) { badgeEl.hidden = true; return; }
  badgeEl.textContent = text;
  badgeEl.hidden = false;
  const w = badgeEl.offsetWidth;
  badgeEl.style.left = `${Math.min(innerWidth - w - 6, ev.clientX + 14)}px`;
  badgeEl.style.top = `${Math.max(6, ev.clientY - 30)}px`;
}
// A lane's level beside its name: the figure, dragged sideways (Shift: finer), or pressed to type.
function laneLevelField(key) {
  const g = laneOf(key).gain || 0;
  const f = numField({ k: key, value: g, min: LV_MIN, max: LV_MAX, step: 0.1, dec: 1, unit: "" }, v => f.classList.toggle("set", Math.abs(v) > 1e-6), v => setLane(key, { gain: v }));
  f.classList.add("lane-v");
  f.classList.toggle("set", Math.abs(g) > 1e-6);
  f.dataset.tip = "このトラックの音量 dB";
  f.addEventListener("dblclick", e => { e.stopPropagation(); if (g) setLane(key, { gain: 0 }); });
  return f;
}
// A value: dragged sideways it changes (Shift: finer), let go without moving it takes typing.
function numField(o, onInput, onCommit) {
  const f = el("span", "fld");
  f.dataset.k = o.k;
  // The number sits over an unseen copy of its widest form ("-24.0", "+12.0"), right-aligned,
  // so the field keeps one width whatever it shows, typed into or not (Panorama Studio's way).
  const v = el("span", "fld-v"), u = el("span", "fld-u", o.unit), n = el("span", "fld-n");
  const sign = o.unit === "dB";
  const text = x => `${sign && x > 0 ? "+" : ""}${(x || 0).toFixed(o.dec)}`;
  n.append(...[o.min, o.max].map(x => el("span", "fld-w", text(x))), v);
  f.append(n, u);
  let value = o.value;
  const clamp = x => Math.min(o.max, Math.max(o.min, x));
  const round = x => Number(x.toFixed(o.dec));
  f._show = x => { value = x; v.textContent = text(x); };
  f._show(value);
  if (o.off) return f;
  f.addEventListener("pointerdown", e => {
    if (e.button !== 0 || f.classList.contains("editing")) return;
    e.preventDefault();
    try { f.setPointerCapture(e.pointerId); } catch {}
    const x0 = e.clientX, v0 = value;
    let moved = false;
    const move = ev => {
      const dx = ev.clientX - x0;
      if (!moved && Math.abs(dx) < 3) return;
      moved = true;
      f.classList.add("dragging");
      const per = o.slider ? o.step / 2 : o.step;
      const x = clamp(Math.round((v0 + dx * per * (ev.shiftKey ? 0.1 : 1)) / (o.step / 10)) * (o.step / 10));
      f._show(x);
      onInput(x);
    };
    const up = ev => {
      f.removeEventListener("pointermove", move);
      f.removeEventListener("pointerup", up);
      f.removeEventListener("pointercancel", cancel);
      f.classList.remove("dragging");
      if (moved) { if (value !== v0) onCommit(value); return; }
      edit();
    };
    const cancel = () => { f.removeEventListener("pointermove", move); f.removeEventListener("pointerup", up); f.classList.remove("dragging"); f._show(v0); onInput(v0); };
    f.addEventListener("pointermove", move);
    f.addEventListener("pointerup", up);
    f.addEventListener("pointercancel", cancel);
  });
  const edit = () => {
    const v0 = value;
    const inp = el("input", "fld-in");
    inp.value = v.textContent;
    f.classList.add("editing");
    v.replaceWith(inp);
    inp.focus(); inp.select();
    let done = false;
    const finish = keep => {
      if (done) return;
      done = true;
      inp.replaceWith(v);
      f.classList.remove("editing");
      const x = Number(String(inp.value).replace(/[^\d.+\-]/g, ""));
      if (keep && Number.isFinite(x) && inp.value.trim() !== "") {
        const c = round(clamp(x));
        f._show(c);
        if (c !== v0) { onInput(c); onCommit(c); }
      } else f._show(v0);
    };
    inp.onkeydown = e => { e.stopPropagation(); if (e.key === "Enter") finish(true); else if (e.key === "Escape") finish(false); };
    inp.onblur = () => finish(true);
  };
  return f;
}
// The chosen clips taken away, as one step to undo: sounds off the timeline, lines out of the script.
function removeChosen() {
  const { lines, sounds } = chosenClips();
  if (!lines.length && !sounds.length) return;
  tlSel = new Set();
  return tlEdit(async () => {
    for (const s of sounds) await api("DELETE", `/api/sounds/${s.id}`);
    if (!lines.length) return;
    for (const row of rows) commitRow(row);
    const gone = new Set(lines.map(x => rows[x.i]));
    for (const g of gone) g.el.remove();
    rows = rows.filter(r => !gone.has(r));
    if (!rows.length) { const nr = makeRow(""); rows.push(nr); editor.appendChild(nr.el); paintRow(0); }
    paintThreads();
    await save(true);   // the step was taken above, with the timeline
  });
}
// Moved with a transform, so a frame of playing costs no layout.
let clockAt = 0;
function paintPlayhead() {
  if (scene) {
    tlTime = sceneTime();
    markPlaying();
    if (tlTime >= scene.end) {
      if (scene.whole) { heardWhole = scene.whole; paintNext(); }
      if (tlLoop) { tlTime = scene.from; playFrom(null); }
      else { const back = scene.from; stopAll(); if (areaOut() !== null) tlTime = back; }
    }
  }
  const ph = $("playhead");
  if (ph) ph.style.transform = `translateX(${tlTime * PPS}px)`;
  followPlayhead();
  // The figures are written four times a second while playing, as before: writing text asks for
  // layout, and a frame of playing should not.
  const t = performance.now();
  if (!ticking || t - clockAt >= 250) {
    clockAt = t;
    const now = fmt(tlTime);
    if ($("tl-now").textContent !== now) $("tl-now").textContent = now;
    const shown = state && state.video ? now : "";
    if ($("tv-time").textContent !== shown) $("tv-time").textContent = shown;
  }
  syncVideo();
}

