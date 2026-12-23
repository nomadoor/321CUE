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
  try { buf = await actx.decodeAudioData(await f.arrayBuffer()); } catch { flash(`「${f.name}」は音声として読み込めません`); return; }
  flash(`「${f.name}」を配置しています…`, 0);
  await tlEdit(async () => {
    const q = new URLSearchParams({ name: f.name, seconds: buf.duration, lane, start: Math.max(0, start) });
    const r = await fetch(`/api/sounds?${q}`, { method: "POST", body: encodeWav(buf) });
    if (!r.ok) { flash(await r.text(), 5000); return; }
    const { id } = await r.json();
    tlSel = new Set([`s${id}`]);
    flash(`「${f.name}」を配置しました`);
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
  dropGhost.textContent = p.lane >= tlLanes.filter(l => l.sound != null).length ? "新しいトラック" : `音${p.lane + 1}`;
  if (!dropGhost.isConnected) $("tl-canvas").appendChild(dropGhost);
}
// A file dropped on the timeline: a video goes in the video column; a sound where showDropPlace said.
function dropOnTimeline(e) {
  const files = [...e.dataTransfer.files];
  const v = files.find(f => f.type.startsWith("video/"));
  if (v) { putVideo(v); return; }
  const a = files.find(f => f.type.startsWith("audio/"));
  if (!a) { flash("配置できるのは、動画か音声のファイルです"); return; }
  const p = dropPlace(e);
  addSound(a, p.start, p.lane);
}

// ---------- playing the whole script, as on the timeline ----------
function setPlayIcon(on) {
  const b = $("tl-play");
  b.querySelector("use").setAttribute("href", on ? "#i-tpause" : "#i-tplay");
  b.setAttribute("aria-label", on ? "一時停止" : "再生");
  b.dataset.tip = on ? "一時停止 (Space, Alt+Enter)" : "再生 (Space, Alt+Enter)";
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
// Before its sounds are put on the clock (at is 0 while they load), a scene stands at its start.
const sceneTime = () => scene ? scene.t0 + (scene.at ? Math.max(0, actx.currentTime - scene.at) : 0) : tlTime;
async function playFrom(rowIndex) {
  stopAll();
  tlHandMoved = false;
  const T = TL();
  const items = layoutTimeline().filter(x => x.url);
  const sounds = T.sounds.map(s => ({ s, url: mediaUrl(s.file), start: s.start, end: s.start + s.len }));
  if (!items.length && !sounds.length) { flash("再生できるテイクがまだありません"); return; }
  let t0 = tlTime;
  if (rowIndex != null) { const it = items.find(x => x.i >= rowIndex); t0 = it ? it.start : 0; }
  const last = Math.max(...items.map(x => x.end), ...sounds.map(x => x.end));
  // Inside the work area while it is on: from its start when the playhead stands outside it, and up to its end.
  const from = areaIn() ?? 0;
  const total = areaOut() !== null && areaOut() > from ? Math.min(last, areaOut()) : last;
  if (rowIndex == null && (t0 < from - 0.01 || t0 >= total - 0.01)) t0 = from;
  if (t0 >= total - 0.01) t0 = 0;
  actx = actx || new AudioContext();
  if (actx.state === "suspended") await actx.resume();
  const todo = items.filter(x => x.end > t0 + 0.01);
  const todoS = sounds.filter(x => x.end > t0 + 0.01);
  const my = { items: todo, nodes: [], lanes: {}, t0, at: 0, end: total, from };
  // From the first line to the last: heard through, once it comes to its end.
  if (items.length && t0 <= items[0].start + 0.05 && total >= last - 0.05) my.whole = wholeOf(items);
  scene = my;
  setPlayIcon(true);
  const bufs = await Promise.all(todo.map(x => bufferOf(x.url)));
  const bufsS = await Promise.all(todoS.map(x => bufferOf(x.url)));
  if (scene !== my) return;
  const master = actx.createGain();
  master.gain.value = MUTED ? 0 : hearLevel();
  my.master = master;
  master.connect(actx.destination);
  // One level for each lane, so mute, solo and its level are heard at once while playing.
  const lane = key => {
    if (!my.lanes[key]) { const g = actx.createGain(); g.gain.value = laneLevel(key); g.connect(master); my.lanes[key] = g; }
    return my.lanes[key];
  };
  my.at = actx.currentTime + 0.05;
  const stopAt = my.at + (total - t0);
  todo.forEach((x, k) => {
    const b = bufs[k];
    if (!b) return;
    const n = actx.createBufferSource();
    n.buffer = b;
    const g = actx.createGain();
    g.gain.value = dbf(lineGainOf(x));
    n.connect(g);
    g.connect(lane(`@${x.speaker}`));
    const off = Math.max(0, t0 - x.start);
    n.start(my.at + Math.max(0, x.start - t0), off);
    n.stop(stopAt);
    my.nodes.push(n);
  });
  todoS.forEach((x, k) => {
    const b = bufsS[k], s = x.s;
    if (!b) return;
    const n = actx.createBufferSource();
    n.buffer = b;
    const g = actx.createGain();
    n.connect(g);
    g.connect(lane(`s${s.lane}`));
    const off = Math.max(0, t0 - s.start);
    const when = my.at + Math.max(0, s.start - t0);
    const begin = when - off;              // where its start would be on the clock
    const top = dbf(s.gain);
    // The fades, as gain over the clock: up from silence, and down to it.
    const level = t => {
      let v = top;
      if (s.fade_in > 0 && t < s.fade_in) v *= t / s.fade_in;
      if (s.fade_out > 0 && t > s.len - s.fade_out) v *= Math.max(0, (s.len - t) / s.fade_out);
      return v;
    };
    g.gain.setValueAtTime(level(off), when);
    if (s.fade_in > off) g.gain.linearRampToValueAtTime(top, begin + s.fade_in);
    if (s.fade_out > 0) {
      const a = Math.max(off, s.len - s.fade_out);
      g.gain.setValueAtTime(level(a), begin + a);
      g.gain.linearRampToValueAtTime(0, begin + s.len);
    }
    n.start(when, s.from + off, Math.max(0, s.len - off));
    n.stop(Math.min(stopAt, begin + s.len));
    my.nodes.push(n);
  });
  startTicking();
}
// The lanes' levels heard as they are now (a lane muted or soloed while playing).
function applyLanes() {
  if (!scene || !scene.lanes) return;
  for (const [key, g] of Object.entries(scene.lanes)) g.gain.value = laneLevel(key);
}
// The rows whose lines sound now are marked; the last one begun is kept in view.
function markPlaying() {
  const t = sceneTime();
  const now = scene.items.filter(x => x.start <= t && t < x.end);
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

