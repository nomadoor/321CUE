// 321CUE: write a script, hear it as you write.
sayPage();
// Words said outside the page: the menu bar of a Mac.
if (window.ipc && /^Mac/.test(navigator.platform)) window.ipc.postMessage(JSON.stringify(SERVER[LANG] || {}));

const $ = id => document.getElementById(id);
const editor = $("editor");
// WebKit (a Mac) tells of the Enter that settles a conversion after the composition has ended, so it
// looks like a plain one. It belongs to the typing: no handler here is to see it.
addEventListener("keydown", e => { if (e.keyCode === 229 && !e.isComposing) e.stopImmediatePropagation(); }, true);
const MAC = /^Mac/.test(navigator.platform);
const MUTED = new URLSearchParams(location.search).has("mute");
const svg = (name, cls = "ic") => `<svg class="${cls}"><use href="#i-${name}"/></svg>`;
// The same icon as a node, made once and copied: drawing hundreds (one for each clip or row) parses
// no HTML.
const icons = {};
function icon(name, cls = "ic") {
  const k = `${name} ${cls}`;
  if (!icons[k]) { const t = document.createElement("template"); t.innerHTML = svg(name, cls); icons[k] = t.content.firstChild; }
  return icons[k].cloneNode(true);
}
function esc(s) {
  return String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}
// What stands in a button, written again only when it changes: made anew between a press and its end,
// it would swallow the press.
function inside(b, html) { if (b.madeFrom !== html) { b.madeFrom = html; b.innerHTML = html; } }
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

// A call to the server, with its body as JSON. The answer is the caller's to look at.
// Those not answered yet are kept, and whether one was refused, for 321CUE not to end over them (`leave`).
const sending = new Set();
let refused = false;
// `ending`: the page is being left. What is sent then still arrives, if it is short enough.
let ending = false;
const request = (method, url, body) => {
  const text = body === undefined ? undefined : JSON.stringify(body);
  return fetch(url, { method, headers: { "Content-Type": "application/json" }, body: text, keepalive: ending && (text || "").length < 20000 });
};
function send(method, url, body) {
  const p = request(method, url, body);
  sending.add(p);
  p.then(r => { if (!r.ok) refused = true; }, () => { refused = true; }).finally(() => sending.delete(p));
  return p;
}
// A conversion (IME) is going on: what is written is not settled, and is not saved by itself.
let composing = false;
addEventListener("compositionstart", () => { composing = true; }, true);
addEventListener("compositionend", () => { composing = false; }, true);
// The voice software being fetched or loaded: what is done now, and how far a download has got.
function paintPrep(box, h) {
  const on = !!(h && h.preparing);
  box.hidden = !on;
  if (!on) return;
  if (!box.firstChild) box.append(el("span", "pr-text"), el("i", "pr-bar"));
  box.firstChild.textContent = h.detail;
  const pct = /(\d+)%/.exec(h.detail);
  box.lastChild.classList.toggle("some", !!pct);
  box.lastChild.style.setProperty("--pct", pct ? `${pct[1]}%` : "100%");
}
// The same, its refusal told in the notice. True when it was done.
async function api(method, url, body) {
  const res = await send(method, url, body).catch(() => null);
  if (!res || !res.ok) flash(res ? await said(res) : T`321CUE から返事がありません`);
  return !!res && res.ok;
}
async function getJson(url) { return (await fetch(url)).json(); }
const personApi = (name, what) => `/api/personas/${encodeURIComponent(name)}${what ? `/${what}` : ""}`;
const personPage = name => `#/person/${encodeURIComponent(name)}`;

// A row of buttons of which one is chosen (.seg): each says its value in data-<key>.
const yesNo = v => v ? "1" : "0";
function paintChoice(box, key, now) {
  for (const b of box.querySelectorAll("button")) b.classList.toggle("on", b.dataset[key] === now);
}
function onChoice(box, key, fn) {
  for (const b of box.querySelectorAll("button")) b.onclick = () => fn(b.dataset[key]);
}
// A folder's path to type, with the button at its right end, inside the field, that has it chosen
// in the system's own window instead (Windows and a Mac have that). What is chosen counts as typed.
function folderField(path) {
  const inp = el("input", "path-in");
  inp.value = path;
  inp.spellcheck = false;
  const pick = el("button", "tb");
  pick.append(icon("folder"));
  pick.dataset.tip = T`フォルダを選ぶ`;
  pick.setAttribute("aria-label", T`フォルダを選ぶ`);
  pick.hidden = !(state && state.can_pick);
  pick.onclick = async () => {
    pick.disabled = true;
    const r = await send("POST", "/api/pick-folder", { start: inp.value, label: T`このフォルダにする` });
    pick.disabled = false;
    if (!r.ok) { flash(await said(r), 5000); return; }
    if (r.status === 204) return;
    inp.value = await r.json();
    for (const t of ["input", "change"]) inp.dispatchEvent(new Event(t));
  };
  const field = el("div", "path-f");
  field.append(inp, pick);
  return [field, inp];
}
// The ▶ beside a name in a list of voices: heard without choosing it. No voice yet: faint.
function hearMark(cls, url) {
  const p = el("span", cls);
  p.innerHTML = svg("play");
  p.title = url ? T`サンプルセリフを再生` : T`声が設定されていません`;
  p.classList.toggle("off", !url);
  p.onclick = e => { e.stopPropagation(); if (url) toggleOrPlay(url, null); };
  return p;
}

let state = null;        // last state from the server
let version = "";        // version of the text the rows were built from, or last saved as
let baseText = null;     // that text: the rows are untouched since while they say the same
let rows = [];           // [{raw, el, dirty}]
let trailingNewline = true;
// The script is saved one change after another. A save that gets no answer, or is refused, does not
// stop those after it: it is said, and what is on the screen is sent again until it is in.
let saving = Promise.resolve();
let unsent = false, inHand = 0;
function inTurn(f) {
  inHand++;
  saving = saving.then(f).finally(() => { inHand--; }).then(() => {
    if (unsent) $("notice").hidden = true;
    unsent = false;
  }, err => {
    console.error(err);
    if (!unsent) flash(T`台本を保存できませんでした。自動でもう一度保存します。` + (err.refusal ? T`（${err.refusal}）` : ""), 0);
    unsent = true;
    setTimeout(() => { if (unsent) (view === "text" ? savePlain : save)(); }, 3000);
  });
  return saving;
}

const refusal = async res => Object.assign(new Error("not saved"), { refusal: await said(res) });
// The page closed or loaded again: what is being typed is sent first. Asked about only when that
// cannot be done.
addEventListener("beforeunload", e => {
  if (!state || !$("ended").hidden) return;
  ending = true;
  setTimeout(() => { ending = false; });
  if (document.activeElement) document.activeElement.blur();
  for (const r of rows) commitRow(r);
  if (view === "text") savePlain();
  if (unsent || (inHand && state.text.length > 18000)) e.preventDefault();
});

// ---------- dragging ----------
// One drag, from its press to its end; every drag of the page goes through this. What it does is
// told in: move(ev, dx, dy) once the hand has gone `slack` px, then at the end done(), and one of
// drop(ev) (moved), press(ev) (let go where it was) or lost() (taken away: another window, a touch
// that became a scroll). Heard by the window, so it ends whatever became of what was pressed.
// still: something of the script is in the hand. It stays under it when the timeline's view moves,
// and nothing is drawn over it meanwhile, nor until what drop() returns is done.
let holding = null;
function hold(e, { move, drop, press, lost, done, slack = 3, still = false }) {
  e.preventDefault();
  const sc = $("tl-scroll"), s0 = sc.scrollLeft, me = {}, of = e.currentTarget, kind = e.pointerId === undefined ? "mouse" : "pointer";
  let last = e, moved = false;
  if (still) holding = me;
  const tell = () => {
    const dx = last.clientX - e.clientX + (still ? sc.scrollLeft - s0 : 0), dy = last.clientY - e.clientY;
    if (!moved && Math.hypot(dx, dy) < slack) return;
    // Held by what was pressed, so the cursor stays and nothing passed over lights up.
    if (!moved && kind === "pointer") { try { of.setPointerCapture(e.pointerId); } catch { /* a pointer the page did not see start */ } }
    moved = true;
    move(last, dx, dy);
  };
  const end = async ev => {
    removeEventListener(`${kind}move`, on, true);
    removeEventListener(`${kind}up`, off, true);
    removeEventListener("pointercancel", off, true);
    if (still) sc.removeEventListener("scroll", tell);
    if (done) done();
    const then = !ev ? lost : moved ? drop : press, wait = then && then(ev);
    if (!still) return;
    if (wait) await Promise.resolve(wait).catch(() => {});
    if (holding !== me) return;
    holding = null;
    if (moved) timelineKey = "";
    paintTimeline();
  };
  const mine = ev => kind === "mouse" || ev.pointerId === e.pointerId;
  const on = ev => {
    if (!mine(ev)) return;
    // Its end was not told here.
    if (!ev.buttons) { end(null); return; }
    last = ev;
    tell();
  };
  const off = ev => { if (mine(ev) && (ev.type !== "mouseup" || ev.button === e.button)) end(ev.type === "pointercancel" ? null : ev); };
  addEventListener(`${kind}move`, on, true);
  addEventListener(`${kind}up`, off, true);
  if (kind === "pointer") addEventListener("pointercancel", off, true);
  if (still) sc.addEventListener("scroll", tell);
  if (!slack) tell();
}

// ---------- parsing (mirror of src/script.rs) ----------
const lstrip = s => s.replace(/^[ 　\t]+/, "");
// Any line that is not a heading or dialogue is a memo: words for people to read, sent to no voice.
// A line with no mark (or an old "> …" line) is read as a memo too.
function parseRaw(raw) {
  const t = lstrip(raw);
  if (t === "") return { kind: "blank", speaker: null, body: "" };
  for (const p of ["//", "／／"]) if (t.startsWith(p)) return { kind: "memo", speaker: null, body: lstrip(t.slice(p.length)) };
  for (const p of ["#", "＃"]) if (t.startsWith(p)) return { kind: "heading", speaker: null, body: lstrip(t.slice(p.length)) };
  for (const p of ["@", "＠"]) if (t.startsWith(p)) {
    const rest = t.slice(p.length);
    const m = rest.search(/[ 　\t]/);
    const end = m < 0 ? rest.length : m;
    // `@名前(演技) セリフ`: the line's own acting, right after the name with no space.
    const q = rest.slice(0, end).search(/[(（]/);
    if (q >= 0) {
      const k = closingParen(rest, q);
      if (k >= 0) return { kind: "dialogue", speaker: rest.slice(0, q), acting: unesc(rest.slice(q + 1, k)).trim() || null, body: lstrip(rest.slice(k + 1)) };
    }
    return { kind: "dialogue", speaker: rest.slice(0, end), acting: null, body: m < 0 ? "" : lstrip(rest.slice(m)) };
  }
  for (const p of [">", "＞"]) if (t.startsWith(p)) return { kind: "memo", speaker: null, body: lstrip(t.slice(p.length)) };
  return { kind: "memo", speaker: null, body: t };
}
const MARK = /^([#＃>＞@＠]|\/\/|／／)/;
function rawFrom(kind, speaker, body, acting) {
  if (MARK.test(body)) return body;            // typed a marker: the line changes kind
  switch (kind) {
    case "dialogue": return `@${speaker}${acting ? `(${escWords(acting)})` : ""} ${body}`;
    case "heading": return `# ${body}`;
    case "memo": return `// ${body}`;
    default: return body;
  }
}
const KIND_LABEL = { heading: T`場面`, memo: T`メモ`, blank: "" };
const PLACEHOLDER = {
  dialogue: T`セリフ`,
  heading: T`場面`,
  memo: T`メモ（読み上げません）`,
  blank: T`@ で話す人　# で場面　// でメモ`,
};

// A dialogue body as pieces, each knowing where it starts in the body (UTF-16 offsets). Each mark has
// its start and its end written: [words](acting) a range (a Markdown link's form), a paren standing
// alone (あくび) a point, [words =よみ] a reading. （） is the same as (). \[ \] \( \) \（ \） \\ write
// the character itself.
// {t:"text", s, o}                         s as the script has it (escapes still in)
// {t:"reading", base, y, o, len, bo, bsrc}  bo: where the base starts, bsrc: the base as written
// {t:"range", acting, o, len, to, wl, text, words}  to: where the words start, wl: their length,
//                                          text: the words as written, words: their pieces
// {t:"point", w, o, len}
const SPACE = c => c === " " || c === "　";
const OPEN = c => c === "(" || c === "（";
// Actings put together: 得意げに,早口で, with 、 and ， as the IME types them.
const splitActing = w => w.split(/[,、，]/).map(x => x.trim()).filter(Boolean);
// The group (colour) of an acting word: what the server told, else what the window knew when it
// was picked, so a word just put in has its colour at once, not grey until the server answers.
const pickedGroup = new Map();
const actingGroup = w => { const c = state && state.acting && state.acting.acting[w]; return c ? c.group : pickedGroup.get(w) || ""; };
// Known by its whole name first: an English one may have a comma in it (cheerful, animated).
const actingKnown = w => pickedGroup.has(w) || splitActing(w).every(x => pickedGroup.has(x));
const CLOSE = c => c === ")" || c === "）";
const isEsc = c => c === "[" || c === "]" || c === "\\" || OPEN(c) || CLOSE(c);
const unesc = s => s.replace(/\\([\[\]\\()（）])/g, "$1");
const escWords = w => w.replace(/[\[\]\\()（）]/g, "\\$&");
// Where the ] closing the [ at i is, minding escapes and nested brackets; -1 if never, or where more
// than `most` stand inside it (no mark is written so, and a line of nothing but [ is read in no time).
function closingAt(s, i, end = s.length, most = Infinity) {
  let d = 0;
  for (let j = i + 1; j < end; j++) {
    const c = s[j];
    if (c === "\\" && j + 1 < end && isEsc(s[j + 1])) { j++; continue; }
    if (c === "[") { if (++d > most) return -1; }
    else if (c === "]") { if (!d) return j; d--; }
  }
  return -1;
}
// Where the paren opened at i closes; -1 if never (a paren holds no other).
function closingParen(s, i, end = s.length) {
  for (let j = i + 1; j < end; j++) {
    const c = s[j];
    if (c === "\\" && j + 1 < end && isEsc(s[j + 1])) { j++; continue; }
    if (CLOSE(c)) return j;
    if (OPEN(c)) return -1;
  }
  return -1;
}
function hasBracket(s, a, b) {
  for (let j = a; j < b; j++) {
    if (s[j] === "\\" && j + 1 < b && isEsc(s[j + 1])) { j++; continue; }
    if (s[j] === "[" || s[j] === "]" || OPEN(s[j]) || CLOSE(s[j])) return true;
  }
  return false;
}
const blank = (s, a, b) => { for (let j = a; j < b; j++) if (!SPACE(s[j])) return false; return true; };
// The note of a paren: something written, holding no mark.
const noteIn = (s, a, b) => (blank(s, a, b) || hasBracket(s, a, b) ? null : unesc(s.slice(a, b)).replace(/^[ 　]+|[ 　]+$/g, ""));
// [base =よみ] inside s[a, b), or null.
function readingIn(s, a, b) {
  let sp = -1;
  for (let j = a; j < b; j++) if (SPACE(s[j])) sp = j;
  if (sp < 0 || !(s[sp + 1] === "=" || s[sp + 1] === "＝")) return null;
  if (blank(s, a, sp) || hasBracket(s, a, sp) || sp + 2 >= b || hasBracket(s, sp + 2, b)) return null;
  return { t: "reading", base: unesc(s.slice(a, sp)), y: unesc(s.slice(sp + 2, b)), bo: a, bsrc: s.slice(a, sp) };
}
// The words of a range, s[a, b): text and readings, nothing else; null if anything else is there.
function rangeWords(s, a, b) {
  if (blank(s, a, b)) return null;
  const out = [];
  let start = a, i = a;
  const flush = at => { if (at > start) out.push({ t: "text", s: s.slice(start, at), o: start }); };
  while (i < b) {
    const c = s[i];
    if (c === "\\" && i + 1 < b && isEsc(s[i + 1])) { i += 2; continue; }
    if (c === "[") {
      const j = closingAt(s, i, b, 1);
      const r = j >= 0 ? readingIn(s, i + 1, j) : null;
      if (!r) return null;
      flush(i);
      out.push({ ...r, o: i, len: j + 1 - i });
      i = start = j + 1;
      continue;
    }
    if (c === "]" || OPEN(c) || CLOSE(c)) return null;
    i++;
  }
  flush(b);
  return out;
}
// The length of a dialogue line's head as typed (`@名前(演技) `): what comes before its words. A line
// being edited holds its whole source, so its words start there; other strings start with words.
function headLen(src) {
  if (!/^[@＠]/.test(src)) return 0;
  return src.length - parseRaw(src).body.length;
}
function pieces(body) {
  // A whole line, head and all: the pieces of its words, placed where they are in it.
  if (/^[@＠]/.test(body)) { const k = headLen(body); if (k > 0) return piecesAt(body.slice(k), k); }
  const s = body, out = [];
  let start = 0, i = 0;
  const flush = at => { if (at > start) out.push({ t: "text", s: s.slice(start, at), o: start }); };
  while (i < s.length) {
    const c = s[i];
    if (c === "\\" && i + 1 < s.length && isEsc(s[i + 1])) { i += 2; continue; }
    if (c === "[") {
      const j = closingAt(s, i, s.length, 1);
      if (j >= 0) {
        if (OPEN(s[j + 1])) {
          const k = closingParen(s, j + 1);
          const words = k >= 0 ? rangeWords(s, i + 1, j) : null;
          const acting = words ? noteIn(s, j + 2, k) : null;
          if (acting) {
            flush(i);
            out.push({ t: "range", acting, o: i, len: k + 1 - i, to: i + 1, wl: j - i - 1, text: s.slice(i + 1, j), words });
            i = start = k + 1;
            continue;
          }
        }
        const r = readingIn(s, i + 1, j);
        if (r) { flush(i); out.push({ ...r, o: i, len: j + 1 - i }); i = start = j + 1; continue; }
      }
    }
    if (OPEN(c)) {
      const k = closingParen(s, i);
      const w = k >= 0 ? noteIn(s, i + 1, k) : null;
      if (w) { flush(i); out.push({ t: "point", w, o: i, len: k + 1 - i }); i = start = k + 1; continue; }
    }
    i++;
  }
  flush(s.length);
  return out;
}
// Pieces of a part of a body, placed where the part starts.
function piecesAt(s, base) {
  const shift = p => ({ ...p, o: p.o + base, ...(p.bo !== undefined ? { bo: p.bo + base } : {}), ...(p.to !== undefined ? { to: p.to + base, words: p.words.map(shift) } : {}) });
  return pieces(s).map(shift);
}
const written = p => p.t === "text" ? unesc(p.s) : p.t === "reading" ? p.base : p.t === "range" ? p.words.map(written).join("") : "";
// The words as written, without acting, points or readings.
function plainWords(body) {
  return pieces(body).map(written).join("").trim();
}

// ---------- theme ----------
// Light, dark, or as the system is ("auto", the default). Kept in this browser.
let theme = localStorage.getItem("cue.theme") || "auto";
const darkQuery = matchMedia("(prefers-color-scheme: dark)");
const isDark = () => theme === "dark" || (theme === "auto" && darkQuery.matches);
function applyTheme() {
  document.documentElement.dataset.theme = isDark() ? "dark" : "light";
  // The two beside 設定: the one the page now is lit, "auto" too.
  paintChoice($("side-theme"), "theme", isDark() ? "dark" : "light");
  // In 321CUE's own window: its title bar follows.
  if (window.ipc) window.ipc.postMessage(isDark() ? "dark" : "light");
}
function setTheme(t) {
  theme = t;
  localStorage.setItem("cue.theme", theme);
  applyTheme();
  repaintForTheme();
  if (typeof paintSettings === "function") paintSettings();
}
onChoice($("side-theme"), "theme", setTheme);
applyTheme();
darkQuery.addEventListener("change", () => { applyTheme(); if (theme === "auto" && typeof paintRows === "function") repaintForTheme(); });
// A pale fill and its ink, turned for the dark page: the fill sinks toward the page, the pale
// colour becomes the ink.
function mixHex(a, b, t) {
  const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const x = p(a), y = p(b);
  return "#" + x.map((v, i) => Math.round(v * (1 - t) + y[i] * t).toString(16).padStart(2, "0")).join("");
}
const forTheme = pair => isDark() ? [mixHex(pair[0], "#181818", 0.72), pair[0]] : pair;
function repaintForTheme() {
  for (const r of rows) r.painted = null;
  paintRows(true);
  for (const d of document.querySelectorAll(".pk-sw[data-g]")) d.style.background = groupDot(d.dataset.g);
  if (typeof paintPeople === "function" && !$("view-people").hidden) paintPeople();
  if (typeof paintPerson === "function" && person && !$("view-person").hidden) paintPerson(false);
  if (typeof paintTimeline === "function") paintTimeline();
}

// ---------- persona colours ----------
const COLORS = [["#E9C9A8", "#6B4A2B"], ["#B9D0E6", "#2F4A66"], ["#C9DDB8", "#3D5A2B"], ["#D9C9E8", "#4D3A66"], ["#EAD9A2", "#5E4F17"], ["#E8C0C4", "#6A2F36"], ["#BFE0DA", "#245A52"], ["#D6D6D6", "#444444"]];
// The colour chosen on the persona's page; else from the name alone, so a person keeps the colour
// when others are added or the list is sorted.
function colorIndex(name) {
  const p = persona(name);
  if (p && Number.isInteger(p.color)) return p.color;
  let k = 0;
  for (const c of name) k = (k * 31 + c.codePointAt(0)) >>> 0;
  return k % COLORS.length;
}
function colorOf(name) { return forTheme(COLORS[colorIndex(name)]); }
function persona(name) { return state && state.personas.find(p => p.name === name); }
// The first letter of a name, its own shape in the middle of what it stands in. Drawn, as a line of text
// is put by the font's heights, in whole pixels, and ニ or イ hangs below the middle.
const letterAt = new Map();   // letter -> where it begins from the middle, in em
function letterPlace(letter) {
  if (letterAt.has(letter)) return letterAt.get(letter);
  // Read from the letter drawn: Safari measures one that stands clear of the baseline, 一, down to it.
  const c = Object.assign(el("canvas"), { width: 200, height: 200 }), g = c.getContext("2d", { willReadFrequently: true });
  g.font = "500 100px " + getComputedStyle(document.body).fontFamily;
  g.fillText(letter, 50, 130);
  const d = g.getImageData(0, 0, 200, 200).data, xs = [], ys = [];
  for (let k = 0; k < 40000; k++) if (d[k * 4 + 3] > 127) { xs.push(k % 200); ys.push(k / 200 | 0); }
  const middle = v => v.reduce((m, x) => [Math.min(m[0], x), Math.max(m[1], x + 1)], [200, 0]).reduce((a, b) => (a + b) / 2);
  const at = xs.length ? [(50 - middle(xs)) / 100, (130 - middle(ys)) / 100] : [-.5, .38];
  letterAt.set(letter, at);
  return at;
}
function letterOf(name) {
  const letter = [...name][0] || "?";
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), t = document.createElementNS(s.namespaceURI, "text");
  s.setAttribute("class", "letter");
  letterPlace(letter).forEach((v, k) => { t.setAttribute("xy"[k], "50%"); t.setAttribute(["dx", "dy"][k], `${v}em`); });
  t.textContent = letter;
  s.appendChild(t);
  return s;
}
function avatar(name, cls = "av") {
  const s = el("span", cls);
  const [bg, fg] = colorOf(name);
  const p = persona(name);
  // The colour is under a picture too: where the portrait shrinks to a dot, the dot is this colour.
  s.style.background = bg;
  if (p && p.image_url) {
    const img = el("img");
    img.src = p.image_url;
    img.alt = "";
    s.appendChild(img);
  } else {
    s.style.color = fg;
    s.appendChild(letterOf(name));
  }
  return s;
}

