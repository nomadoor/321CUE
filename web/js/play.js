// ---------- putting sounds on: dropped on the timeline ----------
// Read by the browser (wav, mp3, ogg… whatever it can play) and sent as a 16-bit wav.
function encodeWav(buf) {
  const ch = Math.min(2, buf.numberOfChannels), n = buf.length, rate = buf.sampleRate;
  const out = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const str = (o, s) => { for (let k = 0; k < s.length; k++) out.setUint8(o + k, s.charCodeAt(k)); };
  str(0, "RIFF"); out.setUint32(4, 36 + n * ch * 2, true); str(8, "WAVEfmt ");
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true);
  out.setUint32(24, rate, true); out.setUint32(28, rate * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true);
  str(36, "data"); out.setUint32(40, n * ch * 2, true);
  const data = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { out.setInt16(o, Math.max(-1, Math.min(1, data[c][i])) * 32767, true); o += 2; }
  return out.buffer;
}
async function addSound(f, start, lane) {
  actx = actx || new AudioContext();
  let buf;
  try { buf = await actx.decodeAudioData(await f.arrayBuffer()); } catch { flash(T`「${f.name}」は音声として読み込めません`); return; }
  flash(T`「${f.name}」を配置しています…`, 0);
  await tlEdit(async () => {
    const q = new URLSearchParams({ name: f.name, seconds: buf.duration, lane, start: Math.max(0, start) });
    const r = await fetch(`/api/sounds?${q}`, { method: "POST", body: encodeWav(buf) });
    if (!r.ok) { flash(await said(r), 5000); return; }
    const { id } = await r.json();
    tlSel = new Set([`s${id}`]);
    flash(T`「${f.name}」を配置しました`);
  });
}
// The sound lane at a height on the screen: a sound lane's own, the next new one under them all,
// or none (a speaker's lane).
function soundLaneAt(clientY) {
  const k = Math.floor((clientY - $("tl-canvas").getBoundingClientRect().top - LANE_TOP) / LANE_H);
  if (k >= tlLanes.length) return tlLanes.filter(l => l.sound != null).length;
  return k >= 0 && tlLanes[k].sound != null ? tlLanes[k].sound : null;
}
const soundLaneY = lane => LANE_TOP + (tlLanes.filter(l => l.speaker).length + lane) * LANE_H;
// Where a sound dropped at this place goes: the sound lane under the hand, else a new one under
// them all; at the time under the hand, caught by the playhead and the clips' ends.
function dropPlace(e) {
  const r = $("tl-canvas").getBoundingClientRect();
  const inLanes = e.clientX >= r.left && e.clientX <= r.right;
  const lane = soundLaneAt(e.clientY) ?? tlLanes.filter(l => l.sound != null).length;
  return { lane, start: inLanes ? snapTime(Math.max(0, (e.clientX - r.left) / PPS), new Set()) : tlTime };
}
// Shown while a sound is held over the timeline: where it will go.
const dropGhost = el("div", "tl-ghost");
function showDropPlace(e) {
  if (!e) { dropGhost.remove(); return; }
  const p = dropPlace(e);
  dropGhost.style.left = `${p.start * PPS}px`;
  dropGhost.style.top = `${soundLaneY(p.lane) + CLIP_IN}px`;
  dropGhost.textContent = p.lane >= tlLanes.filter(l => l.sound != null).length ? T`新しいトラック` : T`音${p.lane + 1}`;
  if (!dropGhost.isConnected) $("tl-canvas").appendChild(dropGhost);
}
// A file dropped on the timeline: a video goes in the video column; a sound where showDropPlace said.
function dropOnTimeline(e) {
  const files = [...e.dataTransfer.files];
  const v = files.find(f => f.type.startsWith("video/"));
  if (v) { putVideo(v); return; }
  const a = files.find(f => f.type.startsWith("audio/"));
  if (!a) { flash(T`配置できるのは、動画か音声のファイルです`); return; }
  const p = dropPlace(e);
  addSound(a, p.start, p.lane);
}

// ---------- playing the whole script, as on the timeline ----------
function setPlayIcon(on) {
  const b = $("tl-play");
  b.querySelector("use").setAttribute("href", on ? "#i-tpause" : "#i-tplay");
  b.setAttribute("aria-label", on ? T`一時停止` : T`再生`);
  b.dataset.tip = on ? T`一時停止 (Space, Alt+Enter)` : T`再生 (Space, Alt+Enter)`;
}
// Every line is put on one clock at its own time, as on the timeline: lines that overlap sound
// together, as they are written out. Playing goes on from the playhead, in the middle of a line too.
let actx = null;
const bufCache = new Map();   // url → Promise<AudioBuffer>
function bufferOf(url) {
  if (!bufCache.has(url)) bufCache.set(url, fetch(url).then(r => r.arrayBuffer()).then(b => actx.decodeAudioData(b)).catch(() => null));
  if (bufCache.size > 400) bufCache.delete(bufCache.keys().next().value);
  return bufCache.get(url);
}
// What sounds on the timeline as it stands: the lines that have a take, then the sounds.
function soundsOn() {
  return [
    ...layoutTimeline().filter(x => x.url).map(x => ({ i: x.i, url: x.url, start: x.start, end: x.end, gain: lineGainOf(x), lane: `@${x.speaker}` })),
    ...TL().sounds.map(s => ({ url: mediaUrl(s.file), start: s.start, end: s.start + s.len, from: s.from, len: s.len, gain: s.gain || 0, fade_in: s.fade_in, fade_out: s.fade_out, lane: `s${s.lane}` })),
  ];
}
// With the last sound, or at OUT.
function playEnd(parts) {
  const last = Math.max(0, ...parts.map(x => x.end)), out = areaOut();
  return out !== null && out > (areaIn() ?? 0) ? Math.min(last, out) : last;
}
// Before its sounds are put on the clock (at is 0 while they load), a scene stands at its start.
const sceneTime = () => scene ? scene.t0 + (scene.at ? Math.max(0, actx.currentTime - scene.at) : 0) : tlTime;
async function playFrom(rowIndex) {
  stopAll();
  tlHandMoved = false;
  const parts = soundsOn();
  if (!parts.length) { flash(T`再生できるテイクがまだありません`); return; }
  const from = areaIn() ?? 0, end = playEnd(parts), lines = parts.filter(x => x.i != null);
  let t0 = tlTime;
  if (rowIndex != null) { const it = lines.find(x => x.i >= rowIndex); t0 = it ? it.start : 0; }
  // Inside the work area while it is on: from its start when the playhead stands outside it.
  else if (t0 < from - 0.01 || t0 >= end - 0.01) t0 = from;
  if (t0 >= end - 0.01) t0 = 0;
  actx = actx || new AudioContext();
  if (actx.state === "suspended") await actx.resume();
  const master = actx.createGain();
  master.gain.value = MUTED ? 0 : hearLevel();
  master.connect(actx.destination);
  scene = { parts, nodes: [], lanes: {}, master, t0, at: 0, end, from };
  // From the first line to the last: heard through, once it comes to its end.
  if (lines.length && t0 <= lines[0].start + 0.05 && end >= Math.max(...parts.map(x => x.end)) - 0.05) scene.whole = wholeOf(lines);
  setPlayIcon(true);
  putOnClock(scene);
}
// The scene's sounds put on its clock, each when it is read; it starts once those of its first
// seconds are. Done again when they change while it plays: what sounds stops, and goes on as it is
// now, at the same moment.
async function putOnClock(my) {
  const { parts } = my, t = sceneTime(), todo = parts.filter(x => x.end > t + 0.01);
  const mine = () => scene === my && my.parts === parts;
  await Promise.all(todo.filter(x => x.start < t + 5).map(x => bufferOf(x.url)));
  if (!mine()) return;
  my.at = my.at || actx.currentTime + 0.05;
  const clock = Math.max(my.at, actx.currentTime + 0.02);
  for (const n of my.nodes) { try { n.stop(clock); } catch {} }
  my.nodes = [];
  for (const x of todo) bufferOf(x.url).then(b => { if (b && mine()) startPart(my, x, b, Math.max(clock, actx.currentTime)); });
  startTicking();
}
// One of them, from where the scene is at `clock`.
function startPart(my, x, b, clock) {
  const begin = my.at + x.start - my.t0;              // where its start is on the clock
  const when = Math.max(begin, clock), off = when - begin, len = x.len ?? b.duration;
  if (off >= len) return;
  // One level for each lane, so mute, solo and its level are heard at once while playing.
  if (!my.lanes[x.lane]) { const g = actx.createGain(); g.gain.value = laneLevel(x.lane); g.connect(my.master); my.lanes[x.lane] = g; }
  const n = actx.createBufferSource(), g = actx.createGain(), top = dbf(x.gain), fi = x.fade_in || 0, fo = x.fade_out || 0;
  n.buffer = b;
  n.connect(g);
  g.connect(my.lanes[x.lane]);
  // The fades, as gain over the clock: up from silence, and down to it.
  const level = t => top * (t < fi ? t / fi : 1) * (fo && t > len - fo ? Math.max(0, (len - t) / fo) : 1);
  g.gain.setValueAtTime(level(off), when);
  if (fi > off) g.gain.linearRampToValueAtTime(top, begin + fi);
  if (fo) {
    const a = Math.max(off, len - fo);
    g.gain.setValueAtTime(level(a), begin + a);
    g.gain.linearRampToValueAtTime(0, begin + len);
  }
  n.start(when, (x.from || 0) + off, len - off);
  n.stop(Math.min(begin + len, my.at + my.end - my.t0));
  my.nodes.push(n);
}
// Something on the timeline changed while it plays: it is heard as it is now.
function hearChange() {
  if (!scene) return;
  const parts = soundsOn(), end = playEnd(parts), same = JSON.stringify(parts) === JSON.stringify(scene.parts);
  scene.from = areaIn() ?? 0;
  if (same && end === scene.end) return;
  Object.assign(scene, { parts, end });
  putOnClock(scene);
}
// One frame of playing: the time, the rows that sound now, and the end, where it goes round again
// or stops.
function advance() {
  tlTime = sceneTime();
  markPlaying();
  if (tlTime < scene.end) return;
  if (scene.whole) { heardWhole = scene.whole; paintNext(); }
  const back = scene.from;
  if (tlLoop) { tlTime = back; playFrom(null); return; }
  stopAll();
  if (areaOut() !== null) tlTime = back;
}
// The lanes' levels heard as they are now (a lane muted or soloed while playing).
function applyLanes() {
  if (!scene) return;
  for (const [key, g] of Object.entries(scene.lanes)) g.gain.value = laneLevel(key);
}
// The rows whose lines sound now are marked; the last one begun is kept in view.
function markPlaying() {
  const t = sceneTime();
  const now = scene.parts.filter(x => x.i != null && x.start <= t && t < x.end);
  const key = now.map(x => x.i).join(",");
  if (key === playingShown) return;
  playingShown = key;
  document.querySelectorAll(".row.playing").forEach(r => r.classList.remove("playing"));
  for (const x of now) if (rows[x.i]) rows[x.i].el.classList.add("playing");
  const last = now[now.length - 1];
  if (last && rows[last.i]) rows[last.i].el.scrollIntoView({ block: "nearest" });
}
$("tl-play").onclick = () => (scene ? stopAll() : playFrom(null));
// Space plays and stops, unless it is a space being written: in the script while writing, it types.
// Pressed on the timeline last, it plays and stops even while the script keeps the caret.
let lastPlace = "script";
document.addEventListener("pointerdown", e => { lastPlace = e.target.closest("#timeline") ? "timeline" : "script"; }, true);
document.addEventListener("keydown", e => {
  if (e.key !== " " || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || $("view-script").hidden) return;
  const writing = e.target.closest && e.target.closest("input, textarea, select, [contenteditable]");
  if (writing && !(lastPlace === "timeline" && e.target.closest(".text, #plain"))) return;
  if (!writing && e.target.closest && e.target.closest("button, [role=switch], [role=slider], .who")) { if (lastPlace !== "timeline") return; }
  e.preventDefault();
  if (scene) stopAll(); else playFrom(null);
}, true);
// While writing, Alt keeps hold of the sound: Alt+Enter plays and stops the whole from the playhead,
// Alt+1–4 hears that take of the line being written, adopting nothing.
document.addEventListener("keydown", e => {
  if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing || $("view-script").hidden) return;
  if (e.code === "Enter" || e.code === "NumpadEnter") { e.preventDefault(); if (scene) stopAll(); else playFrom(null); return; }
  const n = /^(Digit|Numpad)([1-9])$/.exec(e.code);
  if (!n || +n[2] > state.takes_per_line) return;
  e.preventDefault();
  let ls = null;
  if (view === "text") {
    const li = plainCaretLine(), l = state.lines[li];
    if (l && l.raw === plain.value.split("\n")[li]) ls = l;
  } else ls = lineState(rows.findIndex(r => r.el.classList.contains("focus")));
  const t = ls && ls.takes[+n[2] - 1];
  if (!t) return;
  toggleOrPlay(t.url, [...document.querySelectorAll(".cell.ready")].find(c => c.dataset.url === t.url) || null);
}, true);
// I and O, as in an editor: IN and OUT where the playhead stands. Not while writing, as Space.
document.addEventListener("keydown", e => {
  const k = e.key.toLowerCase();
  if ((k !== "i" && k !== "o") || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || $("view-script").hidden) return;
  const writing = e.target.closest && e.target.closest("input, textarea, select, [contenteditable]");
  if (writing && !(lastPlace === "timeline" && e.target.closest(".text, #plain"))) return;
  e.preventDefault();
  $(k === "i" ? "tl-in" : "tl-out").click();
}, true);

// The server makes takes nearest the cursor first: it is told the line the cursor is on.
let toldFocus = null;
function tellFocus(i) {
  if (i < 0 || i === toldFocus) return;
  toldFocus = i;
  send("POST", "/api/focus", { line: i }).catch(() => {});
}
function focusedIndex() {
  const i = rows.findIndex(r => r.el.contains(document.activeElement));
  return i < 0 ? null : i;
}

