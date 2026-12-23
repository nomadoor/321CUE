// ---------- server ----------
// Answers can come back out of order: only the newest asked is painted.
let refreshSeq = 0;
async function refresh(forceRebuild, given) {
  const my = ++refreshSeq;
  const s = given || await getJson("/api/state");
  if (my !== refreshSeq) return;
  // Another tab opened a different script: follow it, in place.
  if (state && s.path !== state.path && !given) { await enterScript(null, !$("view-script").hidden); return; }
  // Changed by someone else (an agent, an editor): a step of its own to undo, as one's own changes are.
  const before = undoStack[undoStack.length - 1];
  if (state && s.path === state.path && s.text !== state.text && s.text !== sentText && !(before && before.text === state.text)) {
    undoStack.push(snapshot());
    redoStack.length = 0;
  }
  state = s;
  if (!heard) { heard = new Set(s.lines.flatMap(l => [...(l.takes || []), ...(l.old_takes || [])]).filter(Boolean).map(t => t.url)); keepHeard(); }
  if (inoutFor !== s.path) { inoutFor = s.path; loadInOut(); }
  setPaintContext();
  if (viewReady) document.body.classList.remove("loading");
  const name = s.path.split(/[\\/]/).pop();
  // Not while the name is being typed in: what is typed is newer.
  if (!$("title").isContentEditable) {
    $("title").textContent = name.replace(/\.txt$/, "");
    document.title = `${name.replace(/\.txt$/, "")} — 321CUE`;
  }
  const st = $("status");
  st.textContent = "";
  paintPrep($("prep"), s.health);
  if (s.health && s.health.preparing) {
    // Said in its own place, under the bar.
  } else if (s.health && !s.health.ok) {
    const x = el("span", "idle", s.health.switchable ? s.health.detail : "音声エンジンが停止しています");
    x.title = x.textContent;
    st.appendChild(x);
  } else if (s.auto) {
    if (s.lines_generating || s.lines_waiting) st.appendChild(el("span", "busy", `生成中 ${s.lines_generating + s.lines_waiting}行`));
  } else if (s.lines_generating) st.appendChild(el("span", "busy", `生成中 ${s.lines_generating}行`));
  // Nothing to make: the voice software that would make it, by the model it holds.
  if (!st.childElementCount && s.health && s.health.ok) st.appendChild(el("span", "idle", s.health.loaded ? `${s.health.loaded} 読み込み済み` : ""));
  // The voice software set to wait for "生成": manual, and 自動 cannot be chosen.
  paintChoice($("set-mode"), "auto", yesNo(s.auto));
  $("set-mode").querySelector('[data-auto="1"]').disabled = s.always_manual;
  paintGen();

  const mine = rows.length && currentText() === s.text;
  // Someone else's change is shown at once when nothing here is half done: no line typed in or on
  // its way to be saved, no window open on a line, no words chosen. Else a little later; what is
  // saved meanwhile is put together with it on the server.
  const chosen = getSelection();
  const still = !rows.some(r => r.dirty) && currentText() === baseText && !floating() && $("selbar").hidden && (chosen.isCollapsed || !editor.contains(chosen.anchorNode));
  clearTimeout(behindTimer);
  const behind = !mine && s.version !== version;
  if (forceRebuild || !rows.length || (behind && still)) rebuildInPlace();
  else {
    if (mine) { version = s.version; baseText = s.text; }
    else if (behind) behindTimer = setTimeout(() => refresh(false), 1000);
    paintRows(false);
  }
  if (view === "text" && !$("view-script").hidden) followPlain();
  paintMarks();
  if (view === "text") paintPlainSideSoon();
  paintTimeline();
  paintNext();
  paintVideo();
  paintSide();
  if (personName && !$("view-person").hidden) reloadPerson();
  if (!$("view-people").hidden) paintPeople();
  if (!$("view-settings").hidden) paintSettings();
}

let behindTimer = 0;
let sentText = null;   // the script as last sent to be saved from here
// The rows made again from the script, with the caret on the line it was on, at its letter.
function rebuildInPlace() {
  const at = focusedIndex(), top = editor.scrollTop;
  if (at === null) { buildRows(); editor.scrollTop = top; return; }
  const raw = rows[at].raw, off = caretOffset(rows[at].el.querySelector(".text"));
  buildRows();
  let to = Math.min(at, rows.length - 1);
  rows.forEach((r, i) => { if (r.raw === raw && (rows[to].raw !== raw || Math.abs(i - at) < Math.abs(to - at))) to = i; });
  editor.scrollTop = top;
  placeCaret(openText(rows[to]), off);
}
// Saved: the version of what was sent is what is on the screen; others' changes come with the refresh.
async function saved(res) {
  const x = await res.json();
  if (x.lost.length) flash(`同じ行がAIなどにも編集されていたため、あなたの編集を残しました：${x.lost.map(l => l.trim()).filter(Boolean).join("、").slice(0, 80)}`, 8000);
  return x.version;
}
let noticeTimer = null;
function flash(msg, ms = 3000) {
  $("notice").textContent = msg;
  $("notice").hidden = false;
  clearTimeout(noticeTimer);
  if (ms) noticeTimer = setTimeout(() => { $("notice").hidden = true; }, ms);
}

// The server tells of changes to the script open now; another script opened, the stream is opened anew.
let es = null;
let pending = false;
function connectEvents() {
  if (es) es.close();
  es = new EventSource("/api/events");
  // What changed before it was listening is asked for once it is.
  es.onopen = () => refresh(false);
  es.onmessage = () => {
    if (pending) return;
    pending = true;
    setTimeout(() => { pending = false; refresh(false); }, 60);
  };
}
connectEvents();
let viewReady = false;
if (!location.hash && sessionStorage.getItem("cue.jump") === null) history.replaceState(null, "", "#/home");
const scriptsFirst = loadScripts();
loadSettings().then(() => refresh(true)).then(() => { route(); return firstView(); }).then(() => scriptsFirst).then(() => {
  const j = sessionStorage.getItem("cue.jump");
  if (j !== null) { sessionStorage.removeItem("cue.jump"); jumpTo(Number(j)); }
  else if (location.hash === "#/" && view === "rich" && rows[0]) placeHead(rows[0]);
  else if (location.hash === "#/" && view === "text") plain.focus({ preventScroll: true });
});

// ---------- moving about the timeline ----------
// The wheel with Ctrl (or a pinch): zoomed about where the hand is. The wheel alone: sideways, unless
// the lanes are taller than the timeline, when it goes up and down as a page does (with Shift,
// sideways). The middle button held: the view is taken by the hand.
let tlHandMoved = false;      // moved by hand while playing: the view stops following the playhead
$("tl-scroll").addEventListener("wheel", e => {
  const sc = $("tl-scroll");
  if (e.ctrlKey || e.metaKey) {
    e.preventDefault();
    const r = $("tl-canvas").getBoundingClientRect();
    zoomTo(PPS * Math.exp(-e.deltaY * 0.002), (e.clientX - r.left) / PPS);
    return;
  }
  if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { tlHandMoved = true; return; }
  const body = $("tl-lanes");
  if (!e.shiftKey && body.scrollHeight > body.clientHeight + 1) return;
  e.preventDefault();
  sc.scrollLeft += e.deltaY;
  tlHandMoved = true;
}, { passive: false });
$("tl-scroll").addEventListener("pointerdown", e => {
  if (e.button !== 1) return;
  e.preventDefault();
  const sc = $("tl-scroll"), body = $("tl-lanes");
  const x0 = e.clientX, y0 = e.clientY, l0 = sc.scrollLeft, t0 = body.scrollTop;
  try { sc.setPointerCapture(e.pointerId); } catch {}
  document.body.style.cursor = "grabbing";
  const move = ev => { sc.scrollLeft = l0 - (ev.clientX - x0); body.scrollTop = t0 - (ev.clientY - y0); tlHandMoved = true; };
  const up = () => { sc.removeEventListener("pointermove", move); sc.removeEventListener("pointerup", up); document.body.style.cursor = ""; };
  sc.addEventListener("pointermove", move);
  sc.addEventListener("pointerup", up);
});
// The middle button would otherwise start the browser's own scrolling.
$("tl-scroll").addEventListener("mousedown", e => { if (e.button === 1) e.preventDefault(); });
// The row of seconds: pressed and dragged, the playhead goes with the hand.
$("tl-scroll").addEventListener("pointerdown", e => {
  if (e.button !== 0 || e.target.closest(".clip, .wa-h, .wa-bar")) return;
  const cv = $("tl-canvas"), r = cv.getBoundingClientRect();
  if (e.clientY - r.top > 38) return;
  e.preventDefault();
  if (scene) stopAll();
  const sc = $("tl-scroll");
  try { sc.setPointerCapture(e.pointerId); } catch {}
  const to = ev => { tlTime = Math.max(0, (ev.clientX - cv.getBoundingClientRect().left) / PPS); paintPlayhead(); };
  to(e);
  const up = () => { sc.removeEventListener("pointermove", to); sc.removeEventListener("pointerup", up); };
  sc.addEventListener("pointermove", to);
  sc.addEventListener("pointerup", up);
});
// While playing, the view goes on with the playhead when it nears the right edge, until moved by hand.
function followPlayhead() {
  if (!scene || tlHandMoved) return;
  const sc = $("tl-scroll"), x = tlTime * PPS;
  if (x > sc.scrollLeft + sc.clientWidth - 40 || x < sc.scrollLeft) sc.scrollLeft = x - 40;
}

// The middle button held over the script: it goes up and down with the hand, as the timeline does.
for (const box of [$("editor"), $("plain-wrap")]) {
  box.addEventListener("mousedown", e => { if (e.button === 1) e.preventDefault(); });
  box.addEventListener("auxclick", e => { if (e.button === 1) e.preventDefault(); });
  box.addEventListener("pointerdown", e => {
    if (e.button !== 1) return;
    e.preventDefault();
    const y0 = e.clientY, t0 = box.scrollTop;
    try { box.setPointerCapture(e.pointerId); } catch {}
    document.body.style.cursor = "grabbing";
    const move = ev => { box.scrollTop = t0 - (ev.clientY - y0); };
    const up = () => { box.removeEventListener("pointermove", move); box.removeEventListener("pointerup", up); document.body.style.cursor = ""; };
    box.addEventListener("pointermove", move);
    box.addEventListener("pointerup", up);
  });
}

// ---------- the timeline's height and the video's width ----------
// Each an edge to drag, like the sidebar's; double-click for the usual size. Kept in this browser.
function grip(id, cursor, start, move, key, reset) {
  const g = $(id);
  g.addEventListener("mousedown", e => {
    if (e.button !== 0) return;
    e.preventDefault();
    g.classList.add("held");
    document.body.style.cursor = cursor;
    const s0 = start(e);
    let v = null;
    const mv = ev => { v = move(s0, ev); };
    const up = () => {
      document.removeEventListener("mousemove", mv);
      document.removeEventListener("mouseup", up);
      g.classList.remove("held");
      document.body.style.cursor = "";
      if (v != null) localStorage.setItem(key, String(v));
      paintTimeline();
    };
    document.addEventListener("mousemove", mv);
    document.addEventListener("mouseup", up);
  });
  g.addEventListener("dblclick", () => { localStorage.removeItem(key); reset(); paintTimeline(); });
}
function setTlHeight(h) {
  if (h == null) { document.body.style.removeProperty("--tl-h"); return null; }
  h = Math.round(Math.max(90, Math.min(innerHeight * 0.7, h)));
  document.body.style.setProperty("--tl-h", `${h}px`);
  return h;
}
function setVidWidth(w) {
  if (w == null) { document.body.style.removeProperty("--vid-w"); return null; }
  w = Math.round(Math.max(160, Math.min(innerWidth * 0.5, w)));
  document.body.style.setProperty("--vid-w", `${w}px`);
  return w;
}
if (localStorage.getItem("cue.tlHeight")) setTlHeight(Number(localStorage.getItem("cue.tlHeight")));
if (localStorage.getItem("cue.vidWidth")) setVidWidth(Number(localStorage.getItem("cue.vidWidth")));
grip("tl-grip", "row-resize", e => [e.clientY, document.querySelector(".tl-body").offsetHeight],
  ([y, h], ev) => setTlHeight(h + y - ev.clientY), "cue.tlHeight", () => setTlHeight(null));
grip("vid-grip", "col-resize", e => [e.clientX, $("tl-video").offsetWidth],
  ([x, w], ev) => setVidWidth(w + x - ev.clientX), "cue.vidWidth", () => setVidWidth(null));

// ---------- copy: whole lines go out as the script has them ----------
// A selection over more than one line (or a whole line) is copied as those lines of the file, with
// who speaks and the line's acting: @名前(演技) セリフ. Inside one line's words, the words alone.
editor.addEventListener("copy", e => {
  const s = getSelection();
  if (!s.rangeCount || s.isCollapsed) return;
  const r = s.getRangeAt(0);
  const hit = rows.filter(x => r.intersectsNode(x.el));
  if (!hit.length) return;
  const one = hit.length === 1 && hit[0].el.querySelector(".text").contains(r.startContainer) && hit[0].el.querySelector(".text").contains(r.endContainer);
  if (one) {
    const t = hit[0].el.querySelector(".text");
    if (s.toString().length < typedLength(t)) return;
  }
  e.preventDefault();
  e.clipboardData.setData("text/plain", hit.map(x => lstrip(readRow(x))).join("\n"));
});

