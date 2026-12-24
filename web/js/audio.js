// ---------- audio: one sound in the whole app ----------
const audio = new Audio();
audio.muted = MUTED;
let current = null;      // {url, el}
let scene = null;        // {parts, nodes, t0, at, end}: the timeline playing on one clock
let playingShown = "";   // the rows marked as sounding now
let stops = 0;           // how many times all was stopped: what waits to go on after a stop does not
function stopAll() {
  stops++;
  audio.pause();
  const v = document.getElementById("tv");
  if (v && !v.paused) v.pause();
  if (scene) {
    // The time it reached stays: the next play goes on from there.
    tlTime = sceneTime();
    for (const n of scene.nodes) { try { n.stop(); } catch {} }
    scene = null;
  }
  setPlayIcon(false);
  document.querySelectorAll(".row.playing").forEach(r => r.classList.remove("playing"));
  playingShown = "";
  current = null;
  paintSpeaking();
  paintBars();
  refreshHoverSymbols();
}
// While anything sounds, or the whole script plays through a gap between lines, the playhead and
// the bar under the take move every frame, not only at the four "timeupdate"s a second. Only those
// two are written; nothing else on the page is touched.
let ticking = false;
function tick() {
  if (scene) advance();
  const on = !!scene || (!!current && !audio.paused);
  paintSpeaking();
  // Stopped: the playhead and its figures stand where it stopped.
  if (!on) { ticking = false; paintPlayhead(); return; }
  paintBars();
  if (scene) paintPlayhead();
  requestAnimationFrame(tick);
}
function startTicking() {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(tick);
}
// Takes near the view are read ahead into memory, so a press sounds at once. The oldest go
// when there are many; the one sounding stays.
const ahead = new Map();   // url -> {obj}
function readAhead(urls) {
  for (const u of urls) {
    const had = ahead.get(u);
    if (had) { ahead.delete(u); ahead.set(u, had); continue; }
    const entry = { obj: null };
    ahead.set(u, entry);
    fetch(u).then(r => (r.ok ? r.blob() : null)).then(b => {
      if (!b) { ahead.delete(u); return; }
      if (ahead.get(u) === entry) entry.obj = URL.createObjectURL(b);
    }).catch(() => ahead.delete(u));
  }
  for (const [u, e] of ahead) {
    if (ahead.size <= 160) break;
    if (e.obj && audio.src === e.obj) continue;
    if (e.obj) URL.revokeObjectURL(e.obj);
    ahead.delete(u);
  }
}
function playUrl(url, elx) {
  const a = ahead.get(url);
  audio.src = (a && a.obj) || url;
  audio.currentTime = 0;
  audio.play().catch(() => {});
  current = { url, el: elx };
  markHeard(url);
  refreshHoverSymbols();
}
// A pressed trial take of a persona sounds to its end, though the pointer leaves it.
function playToEnd(url, elx) {
  if (scene) stopAll();
  if (!(current && current.url === url && !audio.paused)) playUrl(url, elx);
  current.kept = true;
}
// Press the same thing again: pause; again: carry on.
function toggleOrPlay(url, elx) {
  if (scene) stopAll();
  if (current && current.url === url) {
    if (audio.paused) audio.play(); else audio.pause();
    current.el = elx;
    refreshHoverSymbols();
    return false;
  }
  playUrl(url, elx);
  return true;
}
// A press anywhere else stops what sounds, as Escape does. What plays (a take, a play button, a
// candidate), the volume and the timeline, which has its own transport, are left to themselves.
document.addEventListener("pointerdown", e => {
  if (!scene && !(current && !audio.paused)) return;
  if (e.button !== 0) return;
  if (e.target.closest("#timeline, .vol, button, [role=button], .cell, .cand, .tile, input, select, label")) return;
  stopAll();
}, true);
audio.addEventListener("pause", () => { refreshHoverSymbols(); paintSpeaking(); });
audio.addEventListener("play", () => { refreshHoverSymbols(); startTicking(); });
audio.addEventListener("ended", () => {
  const { then, kept } = current || {};
  current = null; paintBars(); refreshHoverSymbols(); paintSpeaking();
  if (then) then(kept);
});
// Only one bar is ever filled: the one under what sounds. The one filled before is emptied.
let barShown = null;
function paintBars() {
  const bar = current && current.el && audio.duration ? current.el.querySelector(".prog") : null;
  if (barShown && barShown !== bar) barShown.style.cssText = "";
  if (bar && bar !== barShown) bar.style.cssText = "width: 100%; will-change: transform; transform: scaleX(0)";
  barShown = bar;
  if (bar) bar.style.transform = `scaleX(${Math.min(1, audio.currentTime / audio.duration)})`;
}
// A take shows its number; under the pointer it shows what pressing will do. Size and place stay.
function refreshHoverSymbols() {
  // The take that sounds is marked (blue), whether or not it is the adopted one.
  document.querySelectorAll(".cell.ready, .cand .hear").forEach(c => c.classList.toggle("sounding", !!current && current.url === c.dataset.url && !audio.paused));
  document.querySelectorAll(".pb[data-url]").forEach(b => {
    const on = current && current.url === b.dataset.url && !audio.paused;
    b.classList.toggle("on", on);
    b.innerHTML = svg(on ? "pause" : "play");
  });
}
// A take never heard keeps a dot until it sounds once. With nothing kept yet, what is there is heard.
const HEARD = "321cue.heard";
let heard = (() => { try { const v = JSON.parse(localStorage.getItem(HEARD)); return v ? new Set(v) : null; } catch { return null; } })();
function keepHeard() { localStorage.setItem(HEARD, JSON.stringify([...heard].slice(-4000))); }
function markHeard(url) {
  if (!heard || heard.has(url)) return;
  heard.add(url);
  keepHeard();
  document.querySelectorAll(".cell.unheard").forEach(c => { if (c.dataset.url === url) c.classList.remove("unheard"); });
}
function playButton(url, title) {
  const b = el("button", "pb");
  b.innerHTML = svg("play");
  if (url) { b.dataset.url = url; b.onclick = e => { e.preventDefault(); e.stopPropagation(); toggleOrPlay(url, null); refreshHoverSymbols(); }; }
  else b.disabled = true;
  b.title = title || (url ? T`再生` : T`音声はまだありません`);
  return b;
}

