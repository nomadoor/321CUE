"use strict";
const V = new URL(document.currentScript.src).search.slice(1);   // names this build of the files (build.py)
const APP = new URL("app/", document.currentScript.src);   // the page may be in en/
const L = (ja, en) => (document.documentElement.lang === "en" ? en : ja);
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const ICON = {
  again: '<path d="M19.9 13A8 8 0 1 1 18 6.7L20 9"/><path d="M20 4v5h-5"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
};

// ---------- sound: asked when the page is opened, as a browser lets nothing sound before a press ----------
let loud = false, vol = .8;
const file = url => new URL(url, APP).href;
const box = document.getElementById("sound"), slide = box.querySelector("input"), mute = box.querySelector("button");
function paintSound() {
  const v = loud ? vol : 0;
  slide.value = v;
  slide.style.setProperty("--v", v);
  box.classList.toggle("off", !loud);
  box.classList.toggle("low", v < .5);
  mute.setAttribute("aria-label", loud ? L("音を消す", "Mute") : L("音を出す", "Sound on"));
}
function setLoud(on) {
  const was = loud;
  loud = on;
  paintSound();
  for (const f of figs) {
    if (!f.cue() || !f.cue().ready) continue;
    f.cue().volume(vol);
    if (on === was) continue;
    // Shown on a clock without sound, it cannot be given any on the way: shown again from its start.
    if (on && f.state === "show") f.show(); else f.cue().sound(on);
  }
}
slide.oninput = () => { const v = +slide.value; if (v) vol = v; setLoud(v > 0); };
mute.onclick = () => setLoud(!loud);
// The first voice comes at once, so how loud the page is is known before anything else.
const hello = new Audio();
async function greet() {
  if (new URLSearchParams(location.search).has("mute")) return;
  hello.src = file("voices/001.mp3");
  hello.volume = vol * vol;
  slide.addEventListener("input", () => { hello.volume = loud ? vol * vol : 0; });
  mute.addEventListener("click", () => { hello.volume = loud ? vol * vol : 0; });
  await new Promise(done => { hello.onended = hello.onerror = done; hello.play().catch(done); });
}

// The agent's side of its figure: any one that speaks MCP, so it has no name and no face.
function talk(frame) {
  const box = document.createElement("div");
  box.className = "chat";
  box.innerHTML = `<b>${L("AIエージェント", "AI agent")}</b><div class="said"></div><div class="ask"></div>`;
  frame.before(box);
  const said = box.querySelector(".said"), ask = box.querySelector(".ask");
  const add = (kind, words) => {
    said.querySelectorAll(".wait").forEach(n => n.remove());
    const n = said.appendChild(document.createElement("p"));
    n.className = kind;
    n.textContent = words;
    said.scrollTop = said.scrollHeight;
  };
  const chat = {
    clear() { said.textContent = ""; ask.textContent = ""; },
    type(c) { ask.textContent += c; },
    send() { add("you", ask.textContent); ask.textContent = ""; add("wait", L("考え中…", "Thinking…")); },
    wrote(lines) { add("wrote", `${L("台本に書き込みました", "Wrote in the script")}\n${lines.join("\n")}`); add("wait", L("考え中…", "Thinking…")); },
    reply(words) { add("it", words); },
  };
  return chat;
}

// ---------- the figures: 321CUE itself in a frame, first shown by a hand, then given over ----------
const figs = [...document.querySelectorAll("figure")].map(box => {
  const kind = box.dataset.fig;
  box.innerHTML = `<div class="frame"><button class="veil" aria-label="${L("実演を止めて、自分で動かす", "Stop the demo and try it yourself")}"></button></div>
    <figcaption><span class="now" aria-live="polite"></span><button class="again"></button></figcaption>`;
  const veil = box.querySelector(".veil"), now = box.querySelector(".now"), again = box.querySelector(".again");
  const frame = document.createElement("iframe");
  frame.dataset.fig = kind;
  frame.title = `${L("321CUE の画面：", "321CUE: ")}${box.parentElement.querySelector("h2").textContent}`;
  frame.src = `${APP}index.html${location.search ? `${location.search}&` : "?"}${V}#/`;
  veil.before(frame);
  const chat = kind === "agent" ? talk(frame) : null;
  const f = { box, frame, seen: false, inView: false, state: "wait", cue: () => frame.contentWindow && frame.contentWindow.DEMO };
  const button = (icon, text) => { again.innerHTML = `<svg viewBox="0 0 24 24">${ICON[icon]}</svg>${text}`; };
  const say = (text, over) => { now.textContent = text; now.classList.toggle("over", !!over); };
  f.idle = () => {
    f.state = "yours";
    veil.hidden = true;
    say(L("ここからは、自分で動かせます", "Now try it yourself"), true);
    button("again", L("もう一度見る", "Watch again"));
  };
  f.show = async () => {
    const cue = f.cue();
    if (!cue || !cue.ready) return;
    for (const o of figs) if (o !== f && o.cue() && o.cue().ready) { if (o.state === "show") o.stop(); else if (o.cue().sounding().length) o.cue().end(); }
    f.state = "show";
    f.seen = true;
    const me = f.turn = Symbol();
    veil.hidden = false;
    button("stop", L("止める", "Stop"));
    cue.volume(vol);
    if (kind !== "write") hello.pause();
    if (chat) chat.clear();
    const how = await cue.play({ loud, chat, onsay: t => { if (f.turn === me) say(t); } });
    if (f.turn !== me || how === "stopped") return;
    f.idle();
    if (kind === "write") lead();
  };
  f.stop = () => { f.turn = null; f.cue().end(); f.cue().volume(vol); f.idle(); };
  // Left for another figure before its end: its voice sinks, and it is shown from the start the next time.
  f.leave = async () => {
    const me = f.turn;
    f.state = "leave";
    for (let k = 9; k >= 0 && f.turn === me; k--) { f.cue().volume(vol * k / 10); await new Promise(r => setTimeout(r, 35)); }
    // Stopped or shown again by hand meanwhile: that stands.
    if (f.turn === me) { f.stop(); f.seen = false; }
  };
  const on = () => f.state === "show" || f.state === "leave";
  veil.onclick = () => { if (on()) f.stop(); };
  again.onclick = () => on() ? f.stop() : f.show();
  button("again", L("実演を見る", "Watch the demo"));
  if (still) veil.hidden = true;
  return f;
});

// The first figure shown to its end, the page leads on to the one below it.
const next = document.getElementById("next");
function lead() {
  const below = figs[1].box.parentElement;
  if (looked() === figs[1]) return;   // already there: it goes on by itself
  const y = scrollY, gone = () => { if (Math.abs(scrollY - y) < 40) return; next.classList.remove("on"); removeEventListener("scroll", gone); };
  next.firstElementChild.onclick = () => below.scrollIntoView();
  addEventListener("scroll", gone);
  next.classList.add("on");
}

const eye = new IntersectionObserver(es => {
  for (const e of es) {
    const f = figs.find(x => x.box === e.target);
    f.inView = e.intersectionRatio >= .4;
    if (f.state === "show" && e.intersectionRatio < .15) f.leave();
  }
}, { threshold: [0, .15, .4] });
for (const f of figs) eye.observe(f.box);
const ask = document.getElementById("ask");
ask.addEventListener("close", () => { ask.remove(); });
let greeting = false;
for (const b of ask.querySelectorAll("[data-loud]")) b.addEventListener("click", async () => {
  ask.close();
  if (b.dataset.loud === "0") return;
  greeting = true;
  setLoud(true);
  greet();
  // It goes on while the hand writes; the first voice of the figure comes after it.
  setTimeout(() => { greeting = false; }, 900);
});
ask.showModal();
ask.focus();   // neither button looks chosen already
paintSound();
// The figure looked at: of those in view, the one nearest the middle of the window.
function looked() {
  const far = f => { const r = f.box.getBoundingClientRect(); return Math.abs(r.top + r.height / 2 - innerHeight / 2); };
  return figs.filter(f => f.inView).sort((a, b) => far(a) - far(b))[0];
}
let scrolled = 0, deepest = 0;
addEventListener("scroll", () => { scrolled = performance.now(); }, { passive: true });
// Shown once each, when the page has come to rest on it; one still going on elsewhere gives way.
// Back up the page nothing starts by itself: only the lowest one reached and those below it do.
if (!still) setInterval(() => {
  if (ask.open || greeting || document.hidden || performance.now() - scrolled < 200) return;
  const f = looked(), on = figs.find(o => o.state === "show" || o.state === "leave");
  if (!f || f === on || f.seen || figs.indexOf(f) < deepest || !f.cue() || !f.cue().ready) return;
  if (!on) { deepest = figs.indexOf(f); f.show(); } else if (on.state === "show") on.leave();
}, 100);

// ---------- the dots at the sides: still, until a voice spreads through them ----------
const LOUD = {};         // url → the loudness of each 1/50 s, once read
function loudness({ url, t }) {
  if (!(url in LOUD)) {
    LOUD[url] = null;
    fetch(file(url)).then(r => r.arrayBuffer()).then(b => new OfflineAudioContext(1, 1, 24000).decodeAudioData(b)).then(b => {
      const d = b.getChannelData(0), n = b.sampleRate / 50, out = [];
      for (let i = 0; i < d.length; i += n) { let s = 0; for (let k = i | 0; k < i + n && k < d.length; k++) s += d[k] * d[k]; out.push(Math.min(1, Math.sqrt(s / n) * 4)); }
      LOUD[url] = out;
    }).catch(() => {});
  }
  return (LOUD[url] && LOUD[url][t * 50 | 0]) || 0;
}
const heard = new Float32Array(240);   // the loudness of the last frames, the newest at `head`
let head = 0, quiet = 240, from = null;
function drawDots() {
  const c = $("dots"), r = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
  if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); }
  const g = c.getContext("2d");
  g.setTransform(r, 0, 0, r, 0, 0);
  g.clearRect(0, 0, w, h);
  const m = document.querySelector("main").getBoundingClientRect();
  const L = m.left - 8, R = m.right + 8, step = 22;
  if (L < 40) return;
  const at = from && from.getBoundingClientRect(), sy = at ? Math.min(h, Math.max(0, at.top + at.height / 2)) : h / 2;
  for (const side of [-1, 1]) for (let i = 0; i * step < L; i++) for (let y = step / 2; y < h; y += step) {
    const x = side < 0 ? L - i * step : R + i * step, far = Math.hypot(i * step, y - sy);
    const v = heard[(head - Math.min(239, Math.round(far / 9)) + 240) % 240] * Math.max(0, 1 - far / 900);
    g.fillStyle = `rgba(236,236,236,${(.10 + v * .42) * Math.min(1, (i + 1) / 4)})`;
    g.beginPath();
    g.arc(x, y, .9 + v * 2.4, 0, 7);
    g.fill();
  }
}
function $(id) { return document.getElementById(id); }
function listen() {
  let level = 0;
  if (!hello.paused) { quiet = 0; level = loudness({ url: "voices/001.mp3", t: hello.currentTime }); }
  for (const f of figs) {
    const now = f.cue() && f.cue().ready ? f.cue().sounding() : [];
    if (now.length) { from = f.box; quiet = 0; }
    for (const s of now) level = Math.max(level, loudness(s));
  }
  if (quiet < 240) { quiet++; head = (head + 1) % 240; heard[head] = level; drawDots(); }
  requestAnimationFrame(listen);
}
if (!still) listen();
addEventListener("resize", drawDots);
drawDots();
