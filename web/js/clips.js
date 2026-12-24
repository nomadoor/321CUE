// ---------- the clips: where each line and sound stands, how they are drawn, and moved by hand ----------
let tlItems = [];             // [{key, i, start, dur, end, speaker, url, cls}]: the lines, as last drawn
function durOf(ls, body) {
  if (ls) {
    const all = [...ls.takes, ...(ls.old_takes || [])];
    const take = (ls.adopted && all.find(t => t && t.id === ls.adopted)) || ls.takes.find(Boolean);
    if (take && take.seconds) return { dur: take.seconds, url: take.url };
  }
  return { dur: 0.4 + [...plainWords(body)].length * 0.11, url: null };
}
// What the timeline holds besides the words: every line's entry (in dialogue order), the sounds
// that are not in the script, and the lanes' levels.
const TL = () => (state && state.timeline) || { lines: [], sounds: [], lanes: {} };
const dbf = x => Math.pow(10, (x || 0) / 20);
const laneOf = key => TL().lanes[key] || { gain: 0, mute: false, solo: false };
// A lane's level as a factor: silent when muted, or when another lane is soloed and it is not.
function laneLevel(key) {
  // One left soloed on a lane no longer there does not count.
  const solo = tlLanes.some(l => laneOf(l.key).solo);
  const l = laneOf(key);
  return l.mute || (solo && !l.solo) ? 0 : dbf(l.gain);
}
const lineSpeedOf = it => (it.dialogue != null && TL().lines[it.dialogue] && TL().lines[it.dialogue].speed) || 1;
const lineGainOf = it => (it.dialogue != null && TL().lines[it.dialogue] && TL().lines[it.dialogue].gain) || 0;
const mediaUrl = f => `/media?f=${encodeURIComponent(f)}`;
// Chosen on the timeline: "l<row's id>" for a line (it keeps it wherever the line goes), "s<id>" for a sound.
let tlSel = new Set();
let tlLanes = [];             // [{key, name, speaker?, sound?}], top to bottom
const LANE_TOP = 40, LANE_H = 44, CLIP_H = 36, CLIP_IN = (LANE_H - CLIP_H) / 2;
const laneY = key => LANE_TOP + tlLanes.findIndex(l => l.key === key) * LANE_H + CLIP_IN;

// Each line starts its gap after the end of the line above (the first, its gap from the start);
// a line held at a time starts there, and the lines after it go on from it. `over`: lines' gaps
// or times as they are being dragged, before they are saved (a Map, line's key → {gap} or {at}).
function layoutTimeline(over) {
  const items = [];
  let end = null;
  rows.forEach((row, i) => {
    const p = parseRaw(row.raw);
    if (p.kind !== "dialogue" || !plainWords(p.body)) return;
    const ls = lineState(i);
    const { dur, url } = durOf(ls, p.body);
    const def = 0;
    let gap = ls && ls.gap != null ? ls.gap : def;
    let at = ls && ls.at != null ? ls.at : null;
    const o = over && over.get(`l${row.id}`);
    if (o) { if (at !== null) at = o.at ?? at; else gap = o.gap ?? gap; }
    const start = at !== null ? at : end === null ? Math.max(0, gap) : Math.max(0, end + gap);
    // A held line that starts before the line above ends: shown, not moved.
    const overlap = at !== null && end !== null && at < end - 0.01;
    const cls = url ? "" : ls && ls.generating ? "busy" : "pending";
    items.push({ key: `l${row.id}`, i, start, dur, end: start + dur, speaker: p.speaker, url, cls, gap, def, at, overlap, body: plainWords(p.body), dialogue: ls ? ls.dialogue : null });
    end = start + dur;
  });
  return items;
}

const rowOf = it => rows.find(r => `l${r.id}` === it.key);

// ---------- drawing ----------
// Every clip keeps its element from one drawing to the next: only what changed is written, so a take
// arriving for one line leaves the others, their waves and what the hand is on as they are.
const clipEls = new Map();    // key → its element, with where it stands: x, y, w in px
let timelineKey = "";         // what was last drawn; "" draws it all again
// A change of the script is on its way to be saved: the lines and what is known of them do not go
// together until the answer.
const unsaved = () => rows.some((r, i) => r.raw.trim() && !sameLine(i));
function paintTimeline() {
  // Nothing is drawn over what is in the hand; it is all drawn when the hand lets go.
  if (!state || $("view-script").hidden || holding || (timelineKey && unsaved())) return;
  const items = layoutTimeline(), tl = TL(), sc = $("tl-scroll");
  const scenes = [];
  let heading = null;
  rows.forEach((row, i) => {
    const p = parseRaw(row.raw);
    if (p.kind === "heading") heading = p.body;
    const it = heading !== null && items.find(x => x.i === i);
    if (it) { scenes.push([it.key, heading]); heading = null; }
  });
  const key = JSON.stringify([items, scenes, state.personas, tl.sounds, tl.lanes, tl.lines.map(l => l.gain || 0), [...tlSel], sc.clientWidth, PPS, isDark()]);
  if (key === timelineKey) { paintPlayhead(); paintZoomBar(); return; }
  timelineKey = key;
  tlItems = items;
  const total = Math.max(0, ...items.map(x => x.end), ...tl.sounds.map(s => s.start + s.len));
  $("tl-total").textContent = `/ ${fmt(total)}`;
  // The speakers' lanes, then the sounds' lanes, as many as are used. A sound dropped under them
  // makes the next one.
  const nSound = Math.max(0, ...tl.sounds.map(s => s.lane + 1));
  tlLanes = [
    ...[...new Set(items.map(x => x.speaker))].map(s => ({ key: `@${s}`, name: s, speaker: s })),
    ...Array.from({ length: nSound }, (_, k) => ({ key: `s${k}`, name: T`音${k + 1}`, sound: k })),
  ];
  // Only when they change: a level may be being typed in one.
  redrawn($("tl-names"), [tlLanes, tl.lanes, state.personas, isDark()], () => tlLanes.map(laneName));
  const cv = $("tl-canvas");
  cv.style.width = `${Math.max(sc.clientWidth - parseFloat(getComputedStyle(cv).marginLeft), (total + 4) * PPS)}px`;
  cv.style.height = `${LANE_TOP + (tlLanes.length + 1) * LANE_H}px`;
  paintClips(scenes);
  // In the row under the lanes, where a dropped sound makes a new one.
  $("tl-drop-hint").style.top = `${LANE_TOP + tlLanes.length * LANE_H + CLIP_IN}px`;
  paintInOut();
  paintPlayhead();
  paintZoomBar();
  paintSelTools();
  applyLanes();
  hearChange();
}
// What is in `box` made again only when what it is made from changed.
function redrawn(box, from, make) {
  const key = JSON.stringify(from);
  if (box.madeFrom === key) return;
  box.madeFrom = key;
  const now = make();
  // Those kept in their places are not taken out and put back: the hand may be pressing one.
  if (now.length !== box.children.length || now.some((n, i) => n !== box.children[i])) box.replaceChildren(...now);
}
function paintClips(scenes) {
  const box = $("tl-clips"), sounds = TL().sounds;
  const now = new Set([...tlItems.map(x => x.key), ...sounds.map(s => `s${s.id}`)]);
  for (const [k, c] of clipEls) if (!now.has(k)) { c.remove(); clipEls.delete(k); }
  let at = box.firstChild;
  const clip = (key, make) => {
    let c = clipEls.get(key);
    if (!c) clipEls.set(key, c = make());
    if (c === at) at = at.nextSibling; else box.insertBefore(c, at);
    return c;
  };
  const css = getComputedStyle(document.documentElement), ink = v => css.getPropertyValue(v).trim();
  const cls = (c, ...on) => { c.className = ["clip", ...on.filter(Boolean)].join(" "); };
  for (const it of tlItems) {
    const c = clip(it.key, lineClip);
    const [bg, fg] = colorOf(it.speaker);
    c.it = it;
    cls(c, it.cls, it.at !== null && "pinned", it.overlap && "overlap", tlSel.has(it.key) && "sel", laneLevel(`@${it.speaker}`) === 0 && "silent");
    c.style.background = bg;
    c.style.color = fg;
    c.lastChild.textContent = it.body;
    // Said only when something is off.
    c.title = it.overlap ? T`前のセリフと重なっています` : it.url ? "" : T`音声がまだないため、長さは目安です`;
    c.wave = it.url && { url: it.url, from: 0, len: it.dur, gain: lineGainOf(it), ink: it.overlap ? ink("--orange") : fg };
    putClip(c, it.start * PPS, Math.max(14, it.dur * PPS - 2), laneY(`@${it.speaker}`));
  }
  for (const s of sounds) {
    const c = clip(`s${s.id}`, soundClip);
    c.s = s;
    cls(c, "snd", tlSel.has(`s${s.id}`) && "sel", laneLevel(`s${s.lane}`) === 0 && "silent");
    c.querySelector(".clip-t").textContent = s.name;
    c.ink = ink("--fg");
    placeSound(c, s);
  }
  // Scene names, where the scene's first line starts.
  $("tl-scenes").replaceChildren(...scenes.map(([key, name]) => {
    const lab = el("span", "tl-scene", name);
    lab.dataset.k = key;
    lab.style.left = `${clipEls.get(key).x}px`;
    return lab;
  }));
}
function lineClip() {
  const c = el("div");
  c.append(el("canvas", "wave"), el("span", "clip-t"));
  // Fixed at its time: its top left corner turned red (.pinned). Nothing to press on the clip (it
  // is fixed and let go from the bar, or with P), so a press on the clip is always a drag.
  c.addEventListener("pointerdown", e => dragClip(e, c.it, c));
  return c;
}
function soundClip() {
  const c = el("div");
  c.append(el("canvas", "wave"), el("span", "clip-t"), ...["fade in", "fade out", "cut l", "cut r", "fh in", "fh out"].map(k => el("i", k)));
  c.addEventListener("pointerdown", e => dragSound(e, c.s, c));
  for (const [k, f] of [["in", "fade_in"], ["out", "fade_out"]]) {
    c.querySelector(`.fh.${k}`).addEventListener("dblclick", e => { e.stopPropagation(); if (c.s[f]) tlEdit(() => api("PATCH", `/api/sounds/${c.s.id}`, { [f]: 0 })); });
  }
  return c;
}
function putClip(c, x, w = c.w, y = c.y) {
  Object.assign(c, { x, w, y });
  c.style.left = `${x}px`;
  c.style.width = `${w}px`;
  c.style.top = `${y}px`;
  paintInView();
}
// A sound clip's box, its wave, its fades and the handles of the fades, where `s` says.
function placeSound(c, s) {
  c.wave = { url: mediaUrl(s.file), from: s.from, len: s.len, gain: s.gain || 0, ink: c.ink };
  putClip(c, s.start * PPS, Math.max(8, s.len * PPS), soundLaneY(s.lane) + CLIP_IN);
  c.querySelector(".fade.in").style.width = `${s.fade_in * PPS}px`;
  c.querySelector(".fade.out").style.width = `${s.fade_out * PPS}px`;
  c.querySelector(".fh.in").style.left = `${s.fade_in * PPS}px`;
  c.querySelector(".fh.out").style.right = `${s.fade_out * PPS}px`;
}
// The clips and scene names moved to where `items` puts them. `loose`: a clip that follows the hand
// alone (about to change places).
function placeClips(items, loose) {
  for (const x of items) {
    const c = clipEls.get(x.key);   // none yet for a line just put in
    if (c) putClip(c, (loose && loose.key === x.key ? loose.start : x.start) * PPS);
  }
  for (const lab of $("tl-scenes").children) lab.style.left = `${clipEls.get(lab.dataset.k).x}px`;
}

// ---------- what is in view: the seconds and the waves, drawn at the next frame ----------
// Only what is in view, and as much again on each side: a long script is as quick as a short one.
let viewDue = false;
function paintInView() {
  if (viewDue) return;
  viewDue = true;
  requestAnimationFrame(() => {
    viewDue = false;
    const sc = $("tl-scroll"), w = sc.clientWidth, a = sc.scrollLeft - w, b = sc.scrollLeft + 2 * w;
    if (!w) return;   // another page is shown: drawn when this one is back
    const step = tickStep(), from = Math.max(0, Math.floor(a / PPS / step)), to = Math.ceil(Math.min(b, $("tl-canvas").offsetWidth) / PPS / step);
    redrawn($("tl-ticks"), [step, PPS, from, to], () => Array.from({ length: Math.max(0, to - from) }, (_, k) => {
      const n = el("span", "tl-tick", tickLabel((from + k) * step));
      n.style.left = `${(from + k) * step * PPS}px`;
      return n;
    }));
    for (const c of clipEls.values()) if (c.x < b && c.x + c.w > a) drawWave(c, a - c.x, b - c.x);
  });
}
$("tl-scroll").addEventListener("scroll", () => {
  paintInView();
  $("tl-drop-hint").style.left = `${$("tl-scroll").scrollLeft}px`;   // kept at the left of the view
}, { passive: true });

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
    if (peakCache.size > 4000) peakCache.delete(peakCache.keys().next().value);
  }
  return peakCache.get(url);
}
// A clip's wave between a and b px of it, by the thousand: a canvas can only be so wide. The one
// drawn before stays (stretched with its clip) until this one is there, and as long as it is the same.
function drawWave(c, a, b) {
  const cvs = c.firstChild, v = c.wave, r = devicePixelRatio || 1;
  a = Math.max(0, Math.floor(a / 1000) * 1000);
  b = Math.min(c.w, Math.ceil(b / 1000) * 1000);
  const key = v ? JSON.stringify([v, c.w, a, b, r]) : "";
  if (cvs.shows === key) return;
  cvs.shows = key;
  if (!v) { cvs.width = 0; return; }
  const per = v.len / c.w, k0 = dbf(v.gain), w = c.w;
  peaksOf(v.url).then(pk => {
    if (!pk || cvs.shows !== key) return;
    const h = 16;
    cvs.style.left = `${a / w * 100}%`;
    cvs.style.width = `${(b - a) / w * 100}%`;
    cvs.style.transform = "";
    cvs.width = Math.round((b - a) * r);
    cvs.height = h * r;
    const g = cvs.getContext("2d");
    g.scale(r, r);
    g.fillStyle = v.ink;
    for (let x = 0; x < b - a; x++) {
      const p = Math.floor((v.from + (a + x) * per) * pk.rate), q = Math.max(p + 1, Math.floor((v.from + (a + x + 1) * per) * pk.rate));
      let m = 0;
      for (let k = p; k < q && k < pk.p.length; k++) if (pk.p[k] > m) m = pk.p[k];
      const y = Math.max(0.5, Math.min(1, m * k0) * h / 2);
      g.fillRect(x, h / 2 - y, 1, y * 2);
    }
  });
}

// ---------- the lanes' names ----------
// A lane's name: who speaks on it, or which sound lane. Mute and solo beside it, seen while the
// hand is on it or while they are on.
function laneName(ln) {
  const l = laneOf(ln.key);
  const d = el("div", "lane");
  if (ln.speaker) d.appendChild(avatar(ln.speaker));
  else { const av = el("span", "av"); av.appendChild(icon("vol")); d.appendChild(av); }
  d.appendChild(el("span", "lane-n", ln.name));
  d.appendChild(laneLevelField(ln.key));
  for (const [k, label, title] of [["mute", "M", T`消音`], ["solo", "S", T`このトラックだけ再生`]]) {
    const b = el("button", "lane-b" + (l[k] ? " on" : ""), label);
    b.dataset.tip = T`${title}：${l[k] ? T`オン` : T`オフ`}`;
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
// A lane's level beside its name: the figure, dragged sideways (Shift: finer), or pressed to type.
function laneLevelField(key) {
  const g = laneOf(key).gain || 0;
  const f = numField({ k: key, value: g, min: LV_MIN, max: LV_MAX, step: 0.1, dec: 1, unit: "" }, v => f.classList.toggle("set", Math.abs(v) > 1e-6), v => setLane(key, { gain: v }));
  f.classList.add("lane-v");
  f.classList.toggle("set", Math.abs(g) > 1e-6);
  f.dataset.tip = T`このトラックの音量 dB`;
  f.addEventListener("dblclick", e => { e.stopPropagation(); if (g) setLane(key, { gain: 0 }); });
  return f;
}

// ---------- what is chosen: its level, and taking sounds away ----------
// In the bar, in seats of their own: the pin, the trash and, last, the chosen clips' level (dragged
// sideways, Shift finer, pressed to type, double-clicked back to 0dB). Greyed while nothing is chosen.
// Several chosen take the same level.
function chosenClips() {
  const tl = TL();
  const lines = tlItems.filter(x => tlSel.has(x.key) && x.dialogue !== null);
  const sounds = tl.sounds.filter(s => tlSel.has(`s${s.id}`));
  return { lines, sounds };
}
function paintSelTools() {
  const { lines, sounds } = chosenClips();
  const fixed = lines.length > 0 && lines.every(x => x.at !== null);
  const pin = $("tl-pin");
  pin.toggleAttribute("aria-disabled", !lines.length);
  pin.classList.toggle("on", fixed);
  pin.setAttribute("aria-pressed", fixed ? "true" : "false");
  pin.dataset.tip = !lines.length ? T`位置を固定 · セリフを選ぶと使えます` : fixed ? T`固定を解除 (P)` : T`位置を固定 (P)`;
  const b = $("tl-trash");
  b.toggleAttribute("aria-disabled", !lines.length && !sounds.length);
  b.dataset.tip = lines.length || sounds.length ? T`選択中のクリップを削除 (Del)` : T`削除 · クリップを選ぶと使えます`;
  const gains = [...lines.map(lineGainOf), ...sounds.map(s => s.gain || 0)];
  // Only when it changes: a level may be being typed in it.
  redrawn($("tl-vol"), [lines.map(x => [x.key, x.dialogue]), sounds.map(s => s.id), gains], () => levelSeat(lines, sounds, gains));
  // Only where a model takes a speed at all, as slow and as fast as it goes.
  const h = state && state.health, d = h && [h, ...Object.values(h.by_model || {})].flatMap(m => m.params || []).find(d => d.key === "speed");
  const speeds = lines.map(lineSpeedOf);
  redrawn($("tl-speed"), [lines.map(x => [x.key, x.dialogue]), speeds, d], () => d ? speedSeat(lines, speeds, d) : []);
}
function levelSeat(lines, sounds, gains) {
  const none = !gains.length;
  const same = gains.every(g => Math.abs(g - gains[0]) < 1e-6);
  const g0 = none ? 0 : same ? gains[0] : 0;
  const of = lines.map(rowOf).filter(Boolean);
  $("tl-vol").classList.toggle("idle", none);
  const live = v => [...lines.map(x => x.key), ...sounds.map(s => `s${s.id}`)].forEach((k, n) => { const c = clipEls.get(k); if (c) c.firstChild.style.transform = `scaleY(${Math.min(4, dbf(v) / dbf(gains[n]))})`; });
  const commit = v => tlEdit(async number => {
    for (const row of of) await api("POST", "/api/linegain", { dialogue: number(row), gain: v || null });
    for (const s of sounds) await api("PATCH", `/api/sounds/${s.id}`, { gain: v });
  });
  const f = numField({ k: "vol", value: g0, min: LV_MIN, max: LV_MAX, step: 0.1, dec: 1, unit: "dB", off: none }, live, commit);
  if (!none && !same) f.querySelector(".fld-v").textContent = "—";
  f.dataset.tip = none ? T`音量 · クリップを選ぶと使えます` : T`選択中のクリップの音量 · 左右にドラッグで変更（Shift で微調整）、クリックで入力、ダブルクリックで 0dB`;
  // Back to 0dB as a lane's level is: a double-click on the figure, not a button of its own.
  f.addEventListener("dblclick", e => { e.stopPropagation(); if (!none && gains.some(g => Math.abs(g) > 1e-6)) commit(0); });
  return [icon("vol"), f];
}
// Beside the level: how fast the chosen lines are spoken, times what is usual for their personas.
function speedSeat(lines, speeds, { min, max }) {
  const none = !speeds.length, same = speeds.every(x => x === speeds[0]);
  const of = lines.map(rowOf).filter(Boolean);
  $("tl-speed").classList.toggle("idle", none);
  const commit = v => tlEdit(async number => {
    for (const row of of) await api("POST", "/api/linespeed", { dialogue: number(row), speed: v });
  });
  const f = numField({ k: "speed", value: none || !same ? 1 : speeds[0], min, max, step: 0.01, dec: 2, unit: T`倍`, off: none }, () => {}, commit);
  if (!none && !same) f.querySelector(".fld-v").textContent = "—";
  f.dataset.tip = none ? T`話す速さ · セリフを選ぶと使えます` : T`選択中のセリフの話す速さ · 左右にドラッグで変更（Shift で微調整）、クリックで入力、ダブルクリックで 1.00倍`;
  f.addEventListener("dblclick", e => { e.stopPropagation(); if (speeds.some(x => x !== 1)) commit(1); });
  return [icon("speed"), f];
}
$("tl-pin").onclick = () => { if (!$("tl-pin").hasAttribute("aria-disabled")) togglePin(); };
$("tl-trash").onclick = () => removeChosen();
// The chosen clips taken away, as one step to undo: sounds off the timeline, lines out of the script.
function removeChosen() {
  const { lines, sounds } = chosenClips();
  if (!lines.length && !sounds.length) return;
  const gone = new Set(lines.map(rowOf));
  tlSel = new Set();
  return tlEdit(async () => {
    for (const s of sounds) await api("DELETE", `/api/sounds/${s.id}`);
    if (!lines.length) return;
    for (const row of rows) commitRow(row);
    for (const g of gone) g.el.remove();
    rows = rows.filter(r => !gone.has(r));
    if (!rows.length) { const nr = makeRow(""); rows.push(nr); editor.appendChild(nr.el); paintRow(0); }
    paintThreads();
    await save(true);   // the step was taken above, with the timeline
  });
}

// ---------- moving clips by hand ----------
// Where a start catches while dragged: the playhead and the ends of the other clips, within a few
// pixels, so zooming in gets past it, the nearest winning. `skip`: the clips that move with the hand;
// `also`: more places to catch on (a line's usual gap after the one before).
function snapTime(t, skip, also = []) {
  const near = 6 / PPS;
  const at = [tlTime, ...also];
  for (const x of tlItems) if (!skip.has(x.key)) at.push(x.start, x.end);
  for (const s of TL().sounds) if (!skip.has(`s${s.id}`)) at.push(s.start, s.start + s.len);
  let best = t, d = near;
  for (const a of at) if (Math.abs(a - t) < d) { d = Math.abs(a - t); best = a; }
  return best;
}
// Which clips are chosen, shown at once, without a drawing of the rest.
function showChosen() {
  for (const [k, c] of clipEls) c.classList.toggle("sel", tlSel.has(k));
  paintSelTools();
}
// Pressed on a clip: it alone is chosen, unless it was among several chosen (they move together).
function choose(key, e) {
  if (e.ctrlKey || e.metaKey || e.shiftKey) { if (tlSel.has(key)) tlSel.delete(key); else tlSel.add(key); }
  else if (!tlSel.has(key)) tlSel = new Set([key]);
  showChosen();
}

// Drag sideways: the gap to the line above (the first line: from the start). The lines after it
// go on from it, and are seen to while the hand moves; a line held at a time stays, and the lines
// after that go on from it. Past the start of the line above, in the same scene, the two lines
// change places (the script's order is the order lines start in).
function dragClip(e, it, c) {
  if (e.button !== 0) return;
  const alone = !tlSel.has(it.key) || tlSel.size === 1;
  choose(it.key, e);
  if (tlSel.size > 1 && tlSel.has(it.key)) { dragGroup(e, () => jumpTo(rows.indexOf(rowOf(it)))); return; }
  const prev = tlItems[tlItems.indexOf(it) - 1];
  let start = it.start, swap = false;
  const held = it.at !== null;
  const between = prev && rows.slice(prev.i + 1, it.i).some(r => parseRaw(r.raw).kind === "heading");
  const over = () => new Map([[it.key, held ? { at: start } : { gap: prev ? start - prev.end : start }]]);
  const guide = el("div", "tl-gap"), gapN = el("span", "tl-gap-n"), riser = el("div", "tl-gap-v");
  guide.appendChild(gapN);
  // The gap shown where it is: a line from the end of the line before to this one's start.
  const showGap = on => {
    if (!on) { guide.remove(); riser.remove(); return; }
    // A clip is drawn 2px short of its end, so the line starts where the one before is seen to end.
    const a = prev ? prev.end : 0, y = c.y + CLIP_H / 2, ax = a * PPS - (prev ? 2 : 0);
    guide.style.left = `${Math.min(ax, start * PPS)}px`;
    guide.style.width = `${Math.abs(start * PPS - ax)}px`;
    guide.style.top = `${y}px`;
    gapN.textContent = `${(start - a).toFixed(2)}s`;
    const py = prev ? clipEls.get(prev.key).y + CLIP_H / 2 : y;
    riser.style.left = `${ax}px`;
    riser.style.top = `${Math.min(py, y)}px`;
    riser.style.height = `${Math.abs(py - y)}px`;
    $("tl-canvas").append(guide, riser);
  };
  hold(e, { still: true,
    move: (ev, dx) => {
      c.classList.add("drag");
      // Caught by the nearest of the playhead, the clips' ends and the usual gap after the line before,
      // so a gap of 0 is reached even zoomed out, where 0 and the usual gap are a few pixels apart.
      const to = it.start + dx / PPS;
      swap = !held && prev && !between && to < prev.start - 6 / PPS;
      let s = snapTime(Math.max(0, to), new Set([it.key]), !held && prev ? [prev.end + it.def] : []);
      if (!held && prev) s = Math.max(prev.start - (swap ? 1 : 0), s);
      start = Math.max(0, Math.round(s * 100) / 100);
      placeClips(layoutTimeline(swap ? null : over()), swap ? { key: it.key, start } : null);
      showGap(!swap && !held);
      badge(swap || held ? ev : null, swap ? T`前と入れ替える` : T`${fmt(start)} に固定`);
    },
    done: () => { c.classList.remove("drag"); badge(null); showGap(false); },
    press: () => { if (alone) jumpTo(rows.indexOf(rowOf(it))); },
    drop: () => {
      if (it.dialogue === null) return;
      // One step to undo: the gap let go and the lines changing places.
      if (swap) return tlEdit(async number => {
        const row = rowOf(it), above = rowOf(prev);
        if (!row || !above) return;
        await api("POST", "/api/gap", { dialogue: number(row), gap: null });
        await moveRow(rows.indexOf(row), rows.indexOf(above), true);
      });
      moveLines(over());
    },
  });
}
// The chosen lines fixed at their times, or (all of them fixed already) let go. Let go, a clip
// stays where it is: it takes the gap it now has to the line before it.
function togglePin() {
  const lines = chosenClips().lines;
  if (!lines.length) return;
  const fix = lines.some(x => x.at === null);
  const asks = [];
  tlEdit(number => sendAll(asks, number), () => {
    for (const x of lines) {
      if (fix) { if (x.at === null) asks.push(...setLine(x, { at: x.start })); continue; }
      const prev = tlItems[tlItems.indexOf(x) - 1];
      asks.push(...setLine(x, { gap: prev ? x.start - prev.end : x.start, at: null }));
    }
  });
}
// A line's new gap or time (at: null lets it go), put in what is known of it at once, so nothing drawn
// before the answer puts it back. What is to be sent comes back.
function setLine(it, { gap, at }) {
  const row = rowOf(it), ls = row && lineState(rows.indexOf(row));
  if (!row) return [];
  const asks = [], known = ls ? [ls, TL().lines[ls.dialogue]].filter(Boolean) : [];
  if (gap !== undefined) {
    gap = Math.round(gap * 100) / 100;
    if (Math.abs(gap - it.def) < 1e-6) gap = null;
    for (const l of known) l.gap = gap;
    asks.push(["POST", "/api/gap", { row, gap }]);
  }
  if (at !== undefined) {
    if (at !== null) at = Math.max(0, Math.round(at * 100) / 100);
    for (const l of known) l.at = at;
    asks.push(["POST", "/api/pin", { row, at }]);
  }
  return asks;
}
async function sendAll(asks, number) {
  for (const [how, url, { row, ...body }] of asks) {
    const dialogue = row && number(row);
    // The line is gone meanwhile.
    if (dialogue === null) continue;
    await api(how, url, row ? { dialogue, ...body } : body);
  }
}
// Lines (a Map, line's key → {gap} or {at}) and sounds ([sound, what changes]) put where the hand left them.
function moveLines(over, sounds = []) {
  const asks = [];
  return tlEdit(number => sendAll(asks, number), () => {
    for (const [key, o] of over) {
      const it = tlItems.find(x => x.key === key);
      if (it && it.dialogue !== null) asks.push(...setLine(it, o));
    }
    for (const [s, change] of sounds) {
      Object.assign(TL().sounds.find(x => x.id === s.id) || {}, change);
      asks.push(["PATCH", `/api/sounds/${s.id}`, change]);
    }
  });
}
// Several chosen clips moved together by the same time: the sounds and the held lines by it, and
// the first free line among them by its gap (the free lines after it follow it, as they always do).
function dragGroup(e, press) {
  let dt = 0;
  const lines = tlItems.filter(x => tlSel.has(x.key));
  const firstFree = lines.find(x => x.at === null);
  const sounds = TL().sounds.filter(s => tlSel.has(`s${s.id}`)).map(s => ({ ...s }));
  const lead = Math.min(...lines.map(x => x.start), ...sounds.map(s => s.start));
  const over = () => {
    const m = new Map();
    for (const x of lines) if (x.at !== null) m.set(x.key, { at: x.at + dt });
    if (firstFree) m.set(firstFree.key, { gap: firstFree.gap + dt });
    return m;
  };
  hold(e, { still: true, press,
    move: (ev, dx) => {
      dt = Math.max(-lead, snapTime(lead + dx / PPS, tlSel) - lead);
      placeClips(layoutTimeline(over()), null);
      for (const s of sounds) putClip(clipEls.get(`s${s.id}`), (s.start + dt) * PPS);
      badge(ev, `${dt >= 0 ? "+" : ""}${dt.toFixed(2)}s`);
    },
    done: () => badge(null),
    drop: () => { moveLines(over(), sounds.map(s => [s, { start: s.start + dt }])); },
  });
}

// A sound: dragged by its body to another time or sound lane, by its ends to cut its head or
// tail, by the dots at its top corners to fade it in or out.
function dragSound(e, s0, c) {
  if (e.button !== 0) return;
  const s = { ...s0 }, n = { ...s0 }, key = `s${s.id}`, t = e.target;
  choose(key, e);
  const mode = t.closest(".cut.l") ? "l" : t.closest(".cut.r") ? "r" : t.closest(".fh.in") ? "fi" : t.closest(".fh.out") ? "fo" : "m";
  if (mode === "m" && tlSel.size > 1 && tlSel.has(key)) { dragGroup(e); return; }
  const skip = new Set([key]);
  hold(e, { still: true,
    move: (ev, dx) => {
      c.classList.add("drag");
      const d = dx / PPS;
      if (mode === "m") {
        n.start = Math.max(0, snapTime(s.start + d, skip));
        const e2 = snapTime(n.start + s.len, skip) - s.len;
        if (Math.abs(e2 - n.start) < 6 / PPS && n.start === s.start + d) n.start = Math.max(0, e2);
        // Up or down: onto the sound lane under the hand, or a new one under them all.
        const to = soundLaneAt(ev.clientY);
        if (to != null) n.lane = to;
      } else if (mode === "l") {
        const st = Math.max(0, snapTime(s.start + d, skip));
        const dd = Math.min(Math.max(st - s.start, -s.from), s.len - 0.05);
        n.start = s.start + dd; n.from = s.from + dd; n.len = s.len - dd;
        n.fade_in = Math.min(s.fade_in, n.len); n.fade_out = Math.min(s.fade_out, n.len - n.fade_in);
      } else if (mode === "r") {
        const en = snapTime(s.start + s.len + d, skip);
        n.len = Math.min(Math.max(0.05, en - s.start), s.seconds - s.from);
        n.fade_out = Math.min(s.fade_out, n.len); n.fade_in = Math.min(s.fade_in, n.len - n.fade_out);
      } else if (mode === "fi") {
        n.fade_in = Math.min(Math.max(0, s.fade_in + d), s.len - s.fade_out);
      } else {
        n.fade_out = Math.min(Math.max(0, s.fade_out - d), s.len - s.fade_in);
      }
      placeSound(c, n);
      badge(ev, mode === "fi" ? T`フェードイン ${n.fade_in.toFixed(2)}s` : mode === "fo" ? T`フェードアウト ${n.fade_out.toFixed(2)}s` : mode === "m" ? fmt(n.start) : T`長さ ${n.len.toFixed(2)}s`);
    },
    done: () => { c.classList.remove("drag"); badge(null); },
    drop: () => {
      const change = {};
      for (const k of ["lane", "start", "from", "len", "fade_in", "fade_out"]) if (n[k] !== s[k]) change[k] = n[k];
      if (Object.keys(change).length) moveLines(new Map(), [[s, change]]);
    },
  });
}

// Pressed on the lanes where there is no clip: let go, the choice goes; dragged, a box chooses the
// clips it touches. The playhead moves only on the ruler, so a box begun here never moves it.
$("tl-scroll").addEventListener("pointerdown", e => {
  if (e.button !== 0 || e.target.closest(".clip")) return;
  const cv = $("tl-canvas"), r0 = cv.getBoundingClientRect();
  if (e.clientY - r0.top <= 38) return;
  const x0 = e.clientX - r0.left, y0 = e.clientY - r0.top, band = el("div", "tl-band");
  const before = e.ctrlKey || e.metaKey || e.shiftKey ? [...tlSel] : [];
  hold(e, { still: true,
    move: (ev, dx, dy) => {
      const a = Math.min(x0, x0 + dx), b = Math.max(x0, x0 + dx), t = Math.min(y0, y0 + dy), u = Math.max(y0, y0 + dy);
      Object.assign(band.style, { left: `${a}px`, top: `${t}px`, width: `${b - a}px`, height: `${u - t}px` });
      if (!band.isConnected) cv.appendChild(band);
      tlSel = new Set(before);
      for (const [k, c] of clipEls) if (c.x < b && c.x + c.w > a && c.y < u && c.y + CLIP_H > t) tlSel.add(k);
      showChosen();
    },
    done: () => band.remove(),
    press: () => { tlSel = new Set(); },
  });
});
// P fixes the chosen lines (or lets them go) while the hand was last on the timeline, even though a
// press on a clip has put the caret in its line: then the key is the timeline's, not a letter typed.
let tlActive = false;
document.addEventListener("pointerdown", e => { tlActive = !!e.target.closest("#timeline"); }, true);
window.addEventListener("keydown", e => {
  if (!tlActive || $("view-script").hidden || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== "p") return;
  if (e.target.closest("input, textarea, .fld") || !chosenClips().lines.length) return;
  e.preventDefault(); e.stopImmediatePropagation(); togglePin();
}, true);
// The chosen clips taken away; Escape lets the choice go.
document.addEventListener("keydown", e => {
  if ($("view-script").hidden || e.target.closest("input, textarea, .text, [contenteditable]")) return;
  if (e.key === "Delete" || e.key === "Backspace") {
    if (tlSel.size) { e.preventDefault(); removeChosen(); }
  } else if (e.key === "Escape" && tlSel.size) { tlSel = new Set(); paintTimeline(); }
});
