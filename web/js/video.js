// ---------- the reference video: follows the playhead, plays with the whole script ----------
const tv = $("tv");
let tvSrc = null;
function paintVideo() {
  const v = state && state.video;
  $("tv-empty").hidden = !!v;
  $("tv").hidden = !v;
  $("tv-swap").hidden = !v;
  $("tv-drop").hidden = !v;
  $("tv-name").textContent = v ? v.split(/[\\/]/).pop() : "";
  const src = v ? `/video?v=${encodeURIComponent(v)}` : null;
  if (src !== tvSrc) { tvSrc = src; if (src) tv.src = src; else tv.removeAttribute("src"); }
  clockAt = 0;
  paintPlayhead();
}
function syncVideo() {
  if (!tvSrc || !tv.duration) return;
  const t = Math.min(tlTime, tv.duration);
  // Between lines nothing sounds, but the video goes on.
  const playing = !!scene;
  if (playing) {
    if (tv.paused && tlTime < tv.duration) tv.play().catch(() => {});
    if (Math.abs(tv.currentTime - t) > 0.25) tv.currentTime = t;
  } else {
    if (!tv.paused) tv.pause();
    if (Math.abs(tv.currentTime - t) > 0.04) tv.currentTime = t;
  }
}
tv.addEventListener("loadedmetadata", syncVideo);
function pickVideo() { $("tv-file").value = ""; $("tv-file").click(); }
$("tv-empty").onclick = pickVideo;
// Folded or open, kept in this browser.
function foldVideo(on) {
  $("tl-video").classList.toggle("folded", on);
  $("vid-grip").hidden = on;

  localStorage.setItem("cue.vidFolded", on ? "1" : "0");
  paintZoomBar();
}
$("tv-fold").onclick = () => foldVideo(true);
$("tv-unfold").onclick = () => foldVideo(false);
foldVideo(localStorage.getItem("cue.vidFolded") === "1");
// A video dropped anywhere on the timeline goes in the video column.
{
  const tl = $("timeline");
  const isFile = e => e.dataTransfer && [...e.dataTransfer.types].includes("Files");
  let depth = 0;
  tl.addEventListener("dragenter", e => {
    if (!isFile(e)) return;
    depth++;
    tl.classList.add("dropping");
    const video = [...e.dataTransfer.items].some(x => x.type.startsWith("video/"));
    tl.classList.toggle("dropping-video", video);
    if (video && $("tl-video").classList.contains("folded")) foldVideo(false);
  });
  tl.addEventListener("dragleave", () => { if (--depth <= 0) { depth = 0; tl.classList.remove("dropping", "dropping-video"); showDropPlace(null); } });
  tl.addEventListener("dragover", e => {
    if (!isFile(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    showDropPlace(tl.classList.contains("dropping-video") ? null : e);
  });
  tl.addEventListener("drop", e => {
    if (!isFile(e)) return;
    e.preventDefault();
    depth = 0;
    tl.classList.remove("dropping", "dropping-video");
    showDropPlace(null);
    dropOnTimeline(e);
  });
}
$("tv-swap").onclick = pickVideo;
$("tv-drop").onclick = () => { $("tl-video").classList.remove("big"); api("DELETE", "/api/video"); };
$("tv-big").onclick = () => $("tl-video").classList.add("big");
$("tv-small").onclick = () => $("tl-video").classList.remove("big");
$("tv-file").onchange = () => { const f = $("tv-file").files[0]; if (f) putVideo(f); };
async function putVideo(f) {
  // The length is read here, so the export knows it without reading the video itself.
  const seconds = await new Promise(res => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => { res(v.duration); URL.revokeObjectURL(v.src); };
    v.onerror = () => res(null);
    v.src = URL.createObjectURL(f);
  });
  flash(`「${f.name}」を配置しています…`, 0);
  const q = `name=${encodeURIComponent(f.name)}` + (seconds ? `&seconds=${seconds}` : "");
  const r = await fetch(`/api/video?${q}`, { method: "POST", body: f });
  if (!r.ok) flash(await r.text(), 5000);
  else flash(`「${f.name}」を配置しました`);
}
// Each line starts its gap after the end of the line above (the first, its gap from the start);
// a line held at a time starts there, and the lines after it go on from it. `over`: lines' gaps
// or times as they are being dragged, before they are saved (a Map, row → {gap} or {at}).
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
    const o = over && over.get(i);
    if (o) { if (at !== null) at = o.at ?? at; else gap = o.gap ?? gap; }
    const start = at !== null ? at : end === null ? Math.max(0, gap) : Math.max(0, end + gap);
    // A held line that starts before the line above ends: shown, not moved.
    const overlap = at !== null && end !== null && at < end - 0.01;
    const cls = url ? "" : ls && ls.generating ? "busy" : "pending";
    items.push({ i, start, dur, end: start + dur, speaker: p.speaker, url, cls, gap, def, at, overlap, body: plainWords(p.body), dialogue: ls ? ls.dialogue : null });
    end = start + dur;
  });
  return items;
}

// Where a start catches while dragged: the playhead and the ends of the other clips, within a few
// pixels, so zooming in gets past it, the nearest winning. `skip`: the clips that move with the hand;
// `also`: more places to catch on (a line's usual gap after the one before).
function snapTime(t, skip, also = []) {
  const near = 6 / PPS;
  const at = [tlTime, ...also];
  for (const x of tlItems) if (!skip.has(`l${x.i}`)) at.push(x.start, x.end);
  for (const s of TL().sounds) if (!skip.has(`s${s.id}`)) at.push(s.start, s.start + s.len);
  let best = t, d = near;
  for (const a of at) if (Math.abs(a - t) < d) { d = Math.abs(a - t); best = a; }
  return best;
}
// Pressed on a clip: it alone is chosen, unless it was among several chosen (they move together).
function choose(key, e) {
  if (e.ctrlKey || e.metaKey || e.shiftKey) { if (tlSel.has(key)) tlSel.delete(key); else tlSel.add(key); }
  else if (!tlSel.has(key)) tlSel = new Set([key]);
  for (const c of $("tl-canvas").querySelectorAll(".clip")) {
    const k = c.dataset.s ? `s${c.dataset.s}` : `l${c.dataset.i}`;
    c.classList.toggle("sel", tlSel.has(k));
  }
  paintSelTools();
}

// Drag sideways: the gap to the line above (the first line: from the start). The lines after it
// go on from it, and are seen to while the hand moves; a line held at a time stays, and the lines
// after that go on from it. Past the start of the line above, in the same scene, the two lines
// change places (the script's order is the order lines start in).
function dragClip(e, it, c) {
  if (e.button !== 0) return;
  e.preventDefault();
  const key = `l${it.i}`;
  const wasAlone = !tlSel.has(key) || tlSel.size === 1;
  choose(key, e);
  if (tlSel.size > 1 && tlSel.has(key)) { dragGroup(e, c, () => jumpTo(it.i)); return; }
  const k = tlItems.indexOf(it);
  const prev = tlItems[k - 1];
  const x0 = e.clientX;
  let moved = false, start = it.start, swap = false;
  try { c.setPointerCapture(e.pointerId); } catch { /* a pointer the page did not see start */ }
  const held = it.at !== null;
  const between = prev && rows.slice(prev.i + 1, it.i).some(r => parseRaw(r.raw).kind === "heading");
  const over = () => new Map([[it.i, held ? { at: start } : { gap: prev ? start - prev.end : start }]]);
  const guide = el("div", "tl-gap"), gapN = el("span", "tl-gap-n"), riser = el("div", "tl-gap-v");
  guide.appendChild(gapN);
  // The gap shown where it is: a line from the end of the line before to this one's start.
  const showGap = on => {
    if (!on) { guide.remove(); riser.remove(); return; }
    // A clip is drawn 2px short of its end, so the line starts where the one before is seen to end.
    const a = prev ? prev.end : 0, y = parseFloat(c.style.top) + CLIP_H / 2, ax = a * PPS - (prev ? 2 : 0);
    guide.style.left = `${Math.min(ax, start * PPS)}px`;
    guide.style.width = `${Math.abs(start * PPS - ax)}px`;
    guide.style.top = `${y}px`;
    gapN.textContent = `${(start - a).toFixed(2)}s`;
    const pc = prev && $("tl-canvas").querySelector(`.clip[data-i="${prev.i}"]`);
    const py = pc ? parseFloat(pc.style.top) + CLIP_H / 2 : y;
    riser.style.left = `${ax}px`;
    riser.style.top = `${Math.min(py, y)}px`;
    riser.style.height = `${Math.abs(py - y)}px`;
    $("tl-canvas").append(guide, riser);
  };
  const move = ev => {
    const dx = ev.clientX - x0;
    if (!moved && Math.abs(dx) < 3) return;
    moved = true;
    c.classList.add("drag");
    // Caught by the nearest of the playhead, the clips' ends and the usual gap after the line before,
    // so a gap of 0 is reached even zoomed out, where 0 and the usual gap are a few pixels apart.
    let s = snapTime(Math.max(0, it.start + dx / PPS), new Set([key]), !held && prev ? [prev.end + it.def] : []);
    if (!held && prev) s = Math.max(prev.start - (between ? 0 : 1), s);
    start = Math.round(s * 100) / 100;
    swap = !held && prev && !between && start < prev.start;
    placeClips(layoutTimeline(swap ? null : over()), swap ? { i: it.i, start } : null);
    showGap(!swap && !held);
    badge(swap || held ? ev : null, swap ? "前と入れ替える" : `${fmt(start)} に固定`);
  };
  const up = async () => {
    c.removeEventListener("pointermove", move);
    c.removeEventListener("pointerup", up);
    c.classList.remove("drag");
    badge(null);
    showGap(false);
    if (!moved) { if (wasAlone) jumpTo(it.i); return; }
    if (it.dialogue === null) { timelineKey = ""; paintTimeline(); return; }
    if (swap) {
      await tlEdit(async () => { await api("POST", "/api/gap", { dialogue: it.dialogue, gap: null }); });
      moveRow(it.i, prev.i);
      return;
    }
    await tlEdit(() => putLines(over()));
  };
  c.addEventListener("pointermove", move);
  c.addEventListener("pointerup", up);
}
// The chosen lines fixed at their times, or (all of them fixed already) let go. Let go, a clip
// stays where it is: it takes the gap it now has to the line before it.
function togglePin() {
  const lines = chosenClips().lines.filter(x => x.dialogue !== null);
  if (!lines.length) return;
  const fix = lines.some(x => x.at === null);
  tlEdit(async () => {
    for (const x of lines) {
      const ls = lineState(x.i);
      if (fix) {
        if (x.at !== null) continue;
        const at = Math.round(x.start * 100) / 100;
        if (ls) ls.at = at;
        await api("POST", "/api/pin", { dialogue: x.dialogue, at });
      } else {
        const k = tlItems.indexOf(x), prev = tlItems[k - 1];
        const g = Math.round((prev ? x.start - prev.end : x.start) * 100) / 100;
        const gap = Math.abs(g - x.def) < 1e-6 ? null : g;
        if (ls) { ls.gap = gap; ls.at = null; }
        await api("POST", "/api/gap", { dialogue: x.dialogue, gap });
        await api("POST", "/api/pin", { dialogue: x.dialogue, at: null });
      }
    }
  });
}
// Lines' new gaps or times sent, and put in their state at once, so a drawing before the answer
// comes does not put them back.
async function putLines(over) {
  for (const [i, o] of over) {
    const it = tlItems.find(x => x.i === i), ls = lineState(i);
    if (!it || it.dialogue === null) continue;
    if (it.at !== null) {
      const at = Math.max(0, Math.round(o.at * 100) / 100);
      if (ls) ls.at = at;
      await api("POST", "/api/pin", { dialogue: it.dialogue, at });
    } else {
      const g = Math.round(o.gap * 100) / 100, unset = Math.abs(g - it.def) < 1e-6;
      if (ls) ls.gap = unset ? null : g;
      await api("POST", "/api/gap", { dialogue: it.dialogue, gap: unset ? null : g });
    }
  }
}
// Several chosen clips moved together by the same time: the sounds and the held lines by it, and
// the first free line among them by its gap (the free lines after it follow it, as they always do).
function dragGroup(e, c, click) {
  const x0 = e.clientX;
  let moved = false, dt = 0;
  try { c.setPointerCapture(e.pointerId); } catch {}
  const lines = tlItems.filter(x => tlSel.has(`l${x.i}`));
  const firstFree = lines.find(x => x.at === null);
  const sounds = TL().sounds.filter(s => tlSel.has(`s${s.id}`));
  const lead = Math.min(...lines.map(x => x.start), ...sounds.map(s => s.start));
  const over = () => {
    const m = new Map();
    for (const x of lines) if (x.at !== null) m.set(x.i, { at: x.at + dt });
    if (firstFree) m.set(firstFree.i, { gap: firstFree.gap + dt });
    return m;
  };
  const move = ev => {
    const dx = ev.clientX - x0;
    if (!moved && Math.abs(dx) < 3) return;
    moved = true;
    dt = Math.max(-lead, snapTime(lead + dx / PPS, tlSel) - lead);
    placeClips(layoutTimeline(over()), null);
    for (const s of sounds) { const n = $("tl-canvas").querySelector(`.clip.snd[data-s="${s.id}"]`); if (n) n.style.left = `${(s.start + dt) * PPS}px`; }
    badge(ev, `${dt >= 0 ? "+" : ""}${dt.toFixed(2)}s`);
  };
  const up = async () => {
    c.removeEventListener("pointermove", move);
    c.removeEventListener("pointerup", up);
    badge(null);
    if (!moved) { click(); return; }
    await tlEdit(async () => {
      await putLines(over());
      for (const s of sounds) await api("PATCH", `/api/sounds/${s.id}`, { start: s.start + dt });
    });
  };
  c.addEventListener("pointermove", move);
  c.addEventListener("pointerup", up);
}
// The clips and scene names moved to where `items` puts them, without drawing them again.
// `loose`: a clip that follows the hand alone (about to change places).
function placeClips(items, loose) {
  const cv = $("tl-canvas");
  for (const x of items) {
    const left = `${(loose && loose.i === x.i ? loose.start : x.start) * PPS}px`;
    for (const n of cv.querySelectorAll(`[data-i="${x.i}"]`)) n.style.left = left;
  }
}

// A sound: dragged by its body to another time or sound lane, by its ends to cut its head or
// tail, by the dots at its top corners to fade it in or out.
function dragSound(e, s, c) {
  if (e.button !== 0) return;
  e.preventDefault();
  const key = `s${s.id}`;
  choose(key, e);
  const t = e.target;
  const mode = t.closest(".cut.l") ? "l" : t.closest(".cut.r") ? "r" : t.closest(".fh.in") ? "fi" : t.closest(".fh.out") ? "fo" : "m";
  if (mode === "m" && tlSel.size > 1 && tlSel.has(key)) { dragGroup(e, c, () => {}); return; }
  const x0 = e.clientX;
  const cv = $("tl-canvas");
  let moved = false;
  const n = { ...s };
  try { c.setPointerCapture(e.pointerId); } catch {}
  const move = ev => {
    const dx = ev.clientX - x0;
    if (!moved && Math.abs(dx) < 3 && Math.abs(ev.clientY - e.clientY) < 3) return;
    moved = true;
    c.classList.add("drag");
    const d = dx / PPS, skip = new Set([key]);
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
    placeSound(c, n, soundLaneY(n.lane));
    badge(ev, mode === "fi" ? `フェードイン ${n.fade_in.toFixed(2)}s` : mode === "fo" ? `フェードアウト ${n.fade_out.toFixed(2)}s` : mode === "m" ? fmt(n.start) : `長さ ${n.len.toFixed(2)}s`);
  };
  const up = async () => {
    c.removeEventListener("pointermove", move);
    c.removeEventListener("pointerup", up);
    c.classList.remove("drag");
    badge(null);
    if (!moved) return;
    const change = {};
    for (const k of ["lane", "start", "from", "len", "fade_in", "fade_out"]) if (n[k] !== s[k]) change[k] = n[k];
    if (!Object.keys(change).length) return;
    Object.assign(s, n);
    await tlEdit(() => api("PATCH", `/api/sounds/${s.id}`, change));
  };
  c.addEventListener("pointermove", move);
  c.addEventListener("pointerup", up);
}

// Pressed on the lanes where there is no clip: let go, the choice goes; dragged, a box chooses the
// clips it touches. The playhead moves only on the ruler, so a box begun here never moves it.
$("tl-scroll").addEventListener("pointerdown", e => {
  if (e.button !== 0 || e.target.closest(".clip")) return;
  const cv = $("tl-canvas"), r0 = cv.getBoundingClientRect();
  if (e.clientY - r0.top <= 38) return;
  e.preventDefault();
  const sc = $("tl-scroll");
  try { sc.setPointerCapture(e.pointerId); } catch {}
  const x0 = e.clientX - r0.left, y0 = e.clientY - r0.top;
  let band = null;
  const add = e.ctrlKey || e.metaKey || e.shiftKey, before = new Set(tlSel);
  const move = ev => {
    const r = cv.getBoundingClientRect();
    const x = ev.clientX - r.left, y = ev.clientY - r.top;
    if (!band && Math.hypot(x - x0, y - y0) < 4) return;
    if (!band) { band = el("div", "tl-band"); cv.appendChild(band); }
    const a = Math.min(x, x0), b = Math.max(x, x0), t = Math.min(y, y0), u = Math.max(y, y0);
    Object.assign(band.style, { left: `${a}px`, top: `${t}px`, width: `${b - a}px`, height: `${u - t}px` });
    tlSel = new Set(add ? before : []);
    for (const c of cv.querySelectorAll(".clip")) {
      const l = c.offsetLeft, tp = c.offsetTop;
      const hit = l < b && l + c.offsetWidth > a && tp < u && tp + c.offsetHeight > t;
      const k = c.dataset.s ? `s${c.dataset.s}` : `l${c.dataset.i}`;
      if (hit) tlSel.add(k);
      c.classList.toggle("sel", tlSel.has(k));
    }
    paintSelTools();
  };
  const up = ev => {
    sc.removeEventListener("pointermove", move);
    sc.removeEventListener("pointerup", up);
    if (band) { band.remove(); timelineKey = ""; paintTimeline(); return; }
    if (tlSel.size) { tlSel = new Set(); timelineKey = ""; paintTimeline(); }
  };
  sc.addEventListener("pointermove", move);
  sc.addEventListener("pointerup", up);
});
// P fixes the chosen lines (or lets them go) while the hand was last on the timeline, even though a
// press on a clip has put the caret in its line: then the key is the timeline's, not a letter typed.
let tlActive = false;
document.addEventListener("pointerdown", e => { tlActive = !!e.target.closest("#timeline"); }, true);
window.addEventListener("keydown", e => {
  if (!tlActive || $("view-script").hidden || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== "p") return;
  if (e.target.closest("input, textarea, .fld") || !chosenClips().lines.some(x => x.dialogue !== null)) return;
  e.preventDefault(); e.stopImmediatePropagation(); togglePin();
}, true);
// The chosen clips taken away; Escape lets the choice go.
document.addEventListener("keydown", e => {
  if ($("view-script").hidden || e.target.closest("input, textarea, .text, [contenteditable]")) return;
  if (e.key === "Delete" || e.key === "Backspace") {
    if (tlSel.size) { e.preventDefault(); removeChosen(); }
  } else if (e.key === "Escape" && tlSel.size) {
    tlSel = new Set(); timelineKey = ""; paintTimeline();
  }
});

