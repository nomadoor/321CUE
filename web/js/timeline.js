// ---------- the timeline: its time, its view, the part played, and its drags ----------
// Pixels per second: the ends of the timeline's scrollbar, or the wheel with Ctrl over the lanes.
// Kept in this browser. 4 to 256.
let PPS = Math.min(256, Math.max(4, Number(localStorage.getItem("cue.pps")) || 25));
// Zoomed so that the time t stands x px from the left of the view. Not while a clip is in the hand.
function zoom(pps, t, x) {
  if (holding) return;
  PPS = Math.min(256, Math.max(4, pps));
  localStorage.setItem("cue.pps", String(Math.round(PPS * 100) / 100));
  timelineKey = "";
  paintTimeline();
  $("tl-scroll").scrollLeft = Math.max(0, t * PPS - x);
  paintZoomBar();
}
// Around a time that stays where it is on the screen (the playhead, or where the hand is).
const zoomTo = (pps, about) => zoom(pps, about, about * PPS - $("tl-scroll").scrollLeft);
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
    zs.classList.add("held");
    const t = about();
    hold(e, { slack: 0, move: ev => zoomTo(4 * Math.pow(64, at(ev)), t), done: () => zs.classList.remove("held") });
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
// The timeline's button and the persona page's are the same one in two places.
{
  const btns = [$("tl-master"), $("p-vol")];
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
    for (const btn of btns) btn.querySelector("use").setAttribute("href", `#i-${name}`);
    for (const btn of btns) btn.setAttribute("aria-label", hearVol === 0 ? T`再生音量、消音中。クリックで解除` : T`再生音量 ${pc}。クリックで消音`);
    if (box) { box.querySelector(".slider").style.setProperty("--v", String(hearVol)); box.querySelector(".n").textContent = pc; }
    audio.volume = hearLevel();
    if (scene && scene.master) scene.master.gain.value = MUTED ? 0 : hearLevel();
  };
  const keep = () => {
    if (hearVol > 0) { back = hearVol; localStorage.setItem("cue.vol.back", String(back)); }
    localStorage.setItem("cue.vol", String(Math.round(hearVol * 1000) / 1000));
  };
  show();
  const open = btn => {
    stay();
    if (box && box.isConnected) return;
    const ms = el("div", "slider up");
    ms.setAttribute("role", "slider");
    ms.setAttribute("aria-label", T`再生音量`);
    ms.setAttribute("aria-orientation", "vertical");
    ms.innerHTML = '<i class="track"></i><i class="knob"></i>';
    const n = el("span", "n");
    showMenu(btn.getBoundingClientRect(), menu => { box = menu; box.classList.add("vol"); box.append(n, ms); show(); }, { side: btn.id === "p-vol" ? "below" : "above", align: "center", gap: 6 });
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
  for (const btn of btns) {
    btn.onclick = () => { open(btn); keep(); hearVol = hearVol > 0 ? 0 : back; show(); keep(); };
    // Another window open is not shut by a hand passing over.
    btn.addEventListener("mouseenter", () => later(() => { if (!floating()) open(btn); }, box && box.isConnected ? 0 : 120));
    btn.addEventListener("mouseleave", leave);
  }
}
{
  const bar = $("tl-bar"), th = $("tl-thumb");
  // The part in view, from a to b seconds, fills the lanes.
  const showSpan = (a, b) => zoom($("tl-scroll").clientWidth / Math.max(0.05, b - a), a, 0);
  bar.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    const sc = $("tl-scroll");
    tlHandMoved = true;
    const bw = bar.clientWidth, cw = $("tl-canvas").offsetWidth, vis = sc.clientWidth;
    const D = cw / PPS;
    if (!th.contains(e.target)) {
      // Pressed beside the thumb: the view centres there.
      const x = e.clientX - bar.getBoundingClientRect().left;
      sc.scrollLeft = x / bw * cw - vis / 2;
      return;
    }
    const which = e.target.classList.contains("l") ? "l" : e.target.classList.contains("r") ? "r" : "m";
    const a0 = sc.scrollLeft / PPS, b0 = (sc.scrollLeft + vis) / PPS;
    th.classList.add("held");
    hold(e, { slack: 0, done: () => th.classList.remove("held"), move: (ev, dx) => {
      const dt = dx / bw * D;
      if (which === "m") sc.scrollLeft = (a0 + dt) * PPS;
      else if (which === "l") showSpan(Math.max(0, Math.min(b0 - 0.2, a0 + dt)), b0);
      else showSpan(a0, Math.max(a0 + 0.2, b0 + dt));
    } });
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
  hearChange();
}
function paintInOut() {
  const set = tlIn !== null || tlOut !== null;
  $("tl-in").classList.toggle("on", tlIn !== null);
  $("tl-out").classList.toggle("on", tlOut !== null);
  $("tl-in").dataset.tip = tlIn !== null ? T`IN ${fmt(tlIn)} · 今の位置に (I)` : T`今の位置を IN にする (I)`;
  $("tl-out").dataset.tip = tlOut !== null ? T`OUT ${fmt(tlOut)} · 今の位置に (O)` : T`今の位置を OUT にする (O)`;
  $("tl-inout-x").toggleAttribute("aria-disabled", !set);
  $("tl-inout-x").dataset.tip = set ? T`IN と OUT を外す` : T`IN と OUT は設定されていません`;
  const lp = $("tl-loop");
  lp.querySelector("use").setAttribute("href", tlLoop ? "#i-repeat" : "#i-repeat-off");
  lp.setAttribute("aria-checked", tlLoop ? "true" : "false");
  lp.dataset.tip = tlLoop ? T`くり返し：オン` : T`くり返し：オフ`;
  const band = $("tl-range");
  band.hidden = !set;
  band.classList.toggle("no-in", tlIn === null);
  band.classList.toggle("no-out", tlOut === null);
  const a = tlIn ?? 0, b = tlOut ?? tlEnd();
  band.style.left = `${a * PPS}px`;
  band.style.width = `${Math.max(2, (b - a) * PPS)}px`;
}
const cents = t => Math.round(t * 100) / 100;
// The stretch between IN and OUT, held on the ruler and dragged: both move together, the start
// catching on the playhead and the clips' ends. Let go without moving, the playhead goes there.
$("tl-range").querySelector(".wa-bar").addEventListener("pointerdown", e => {
  if (e.button !== 0) return;
  e.stopPropagation();
  const grab = e.currentTarget, a0 = tlIn ?? 0, b0 = tlOut ?? tlEnd(), was = [tlIn, tlOut];
  hold(e, { still: true,
    move: (ev, dx) => {
      grab.classList.add("moving");
      const d = dx / PPS, a1 = snapTime(a0 + d, new Set()), b1 = snapTime(b0 + d, new Set());
      const a = Math.max(0, cents(Math.abs(b1 - b0 - d) < Math.abs(a1 - a0 - d) ? b1 - (b0 - a0) : a1));
      tlIn = a; tlOut = cents(a + b0 - a0);
      paintInOut();
      badge(ev, T`${fmt(tlIn)} 〜 ${fmt(tlOut)}`);
    },
    done: () => { grab.classList.remove("moving"); badge(null); },
    drop: () => { saveInOut(); },
    press: ev => { if (scene) stopAll(); tlTime = timeAt(ev); paintPlayhead(); },
    lost: () => { [tlIn, tlOut] = was; },
  });
});
// An end of it dragged along the ruler; it catches on the playhead and the clips' ends.
for (const side of ["l", "r"]) $("tl-range").querySelector(`.wa-h.${side}`).addEventListener("pointerdown", e => {
  if (e.button !== 0) return;
  e.stopPropagation();
  const t0 = side === "l" ? tlIn ?? 0 : tlOut ?? tlEnd(), was = [tlIn, tlOut];
  hold(e, { still: true, slack: 0,
    move: (ev, dx) => {
      const t = cents(Math.max(0, snapTime(t0 + dx / PPS, new Set())));
      if (side === "l") tlIn = Math.min(t, (tlOut ?? tlEnd()) - 0.1); else tlOut = Math.max(t, (tlIn ?? 0) + 0.1);
      paintInOut();
      badge(ev, `${side === "l" ? "IN" : "OUT"} ${fmt(side === "l" ? tlIn : tlOut)}`);
    },
    done: () => badge(null),
    drop: () => { saveInOut(); },
    lost: () => { [tlIn, tlOut] = was; },
  });
});
$("tl-in").onclick = () => { const t = scene ? sceneTime() : tlTime; tlIn = cents(t); if (tlOut !== null && tlOut <= tlIn) tlOut = null; saveInOut(); };
$("tl-out").onclick = () => { const t = scene ? sceneTime() : tlTime; tlOut = cents(t); if (tlIn !== null && tlIn >= tlOut) tlIn = null; saveInOut(); };
$("tl-inout-x").onclick = () => { if (tlIn === null && tlOut === null) return; tlIn = tlOut = null; saveInOut(); };
$("tl-loop").onclick = () => { tlLoop = !tlLoop; localStorage.setItem("cue.loop", tlLoop ? "1" : "0"); paintInOut(); };
$("tl-stop").onclick = () => { stopAll(); tlTime = areaIn() ?? 0; paintPlayhead(); };
const fmt = s => {
  const m = Math.floor(s / 60), r = s - m * 60;
  return `${String(m).padStart(2, "0")}:${r.toFixed(1).padStart(4, "0")}`;
};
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
// A value: dragged sideways it changes (Shift: finer), let go without moving it takes typing.
function numField(o, onInput, onCommit) {
  const f = el("span", "fld");
  f.dataset.k = o.k;
  // The number sits over an unseen copy of its widest form ("-24.0", "+12.0"), right-aligned,
  // so the field keeps one width whatever it shows, typed into or not.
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
    const v0 = value;
    hold(e, {
      move: (ev, dx) => {
        f.classList.add("dragging");
        const per = o.slider ? o.step / 2 : o.step;
        f._show(clamp(Math.round((v0 + dx * per * (ev.shiftKey ? 0.1 : 1)) / (o.step / 10)) * (o.step / 10)));
        onInput(value);
      },
      done: () => f.classList.remove("dragging"),
      drop: () => { if (value !== v0) onCommit(value); },
      press: () => edit(),
      lost: () => { f._show(v0); onInput(v0); },
    });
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
// ---------- the playhead ----------
// Moved with a transform, so a frame of playing costs no layout.
let clockAt = 0;
function paintPlayhead() {
  $("playhead").style.transform = `translateX(${tlTime * PPS}px)`;
  followPlayhead();
  // The figures are written four times a second while playing: writing text asks for layout, and a
  // frame of playing should not.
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
// While playing, the view goes on with the playhead when it nears the right edge, until moved by hand.
let tlHandMoved = false;
function followPlayhead() {
  if (!scene || tlHandMoved || holding) return;
  const sc = $("tl-scroll"), x = tlTime * PPS;
  if (x > sc.scrollLeft + sc.clientWidth - 40 || x < sc.scrollLeft) sc.scrollLeft = x - 40;
}
// The time under the hand.
const timeAt = ev => Math.max(0, (ev.clientX - $("tl-canvas").getBoundingClientRect().left) / PPS);
// The row of seconds: pressed and dragged, the playhead goes with the hand.
$("tl-scroll").addEventListener("pointerdown", e => {
  if (e.button !== 0 || e.target.closest(".clip, .wa-h, .wa-bar")) return;
  if (e.clientY - $("tl-canvas").getBoundingClientRect().top > 38) return;
  if (scene) stopAll();
  hold(e, { slack: 0, move: ev => { tlTime = timeAt(ev); paintPlayhead(); } });
});

// ---------- moving about ----------
// The wheel with Ctrl (or a pinch): zoomed about where the hand is. The wheel alone: sideways, unless
// the lanes are taller than the timeline, when it goes up and down as a page does (with Shift,
// sideways). The middle button held: the view is taken by the hand.
$("tl-scroll").addEventListener("wheel", e => {
  const sc = $("tl-scroll");
  if (e.ctrlKey || e.metaKey) {
    e.preventDefault();
    tlHandMoved = true;
    zoomTo(PPS * Math.exp(-e.deltaY * 0.002), timeAt(e));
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
  const sc = $("tl-scroll"), body = $("tl-lanes"), l0 = sc.scrollLeft, t0 = body.scrollTop;
  document.body.style.cursor = "grabbing";
  hold(e, { slack: 0,
    move: (ev, dx, dy) => { sc.scrollLeft = l0 - dx; body.scrollTop = t0 - dy; tlHandMoved = true; },
    done: () => { document.body.style.cursor = ""; } });
});
// The middle button would otherwise start the browser's own scrolling.
$("tl-scroll").addEventListener("mousedown", e => { if (e.button === 1) e.preventDefault(); });

