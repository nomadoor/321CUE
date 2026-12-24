// ---------- text: the script file as it is ----------
// One text to write in, as the file is. Its marks (@名前, (演技), [ ](…), # , //) are drawn faint in a
// layer behind it; nothing moves the caret. Written back a moment after typing stops.
const plain = $("plain"), plainBack = $("plain-back"), plainWrap = $("plain-wrap");
let view = localStorage.getItem("cue-view") === "text" ? "text" : "rich";
let plainTimer = 0;
// A line of the text view, letter by letter: what it is drawn as, and what is wrong with it (as a
// type checker tells: the letters stay as typed, the wrong part gets a wavy line and, under the
// hand, why).
function plainMarks(line, judge) {
  const n = line.length, cls = new Array(n).fill(""), bad = new Array(n).fill("");
  const set = (a, b, c) => { for (let k = Math.max(0, a); k < Math.min(n, b); k++) cls[k] = c; };
  const wrong = (a, b, why) => { if (judge) for (let k = Math.max(0, a); k < Math.min(n, b); k++) if (!bad[k]) bad[k] = why; };
  const t = lstrip(line), L = n - t.length, p = parseRaw(line);
  if (p.kind === "heading") { const k = L + t.length - p.body.length; set(L, k, "m"); set(k, n, "h"); }
  else if (p.kind === "memo") { set(L, n, "memo"); if (/^([>＞]|\/\/|／／)/.test(t)) set(L, L + t.length - p.body.length, "m"); }
  else if (p.kind === "dialogue") {
    const head = t.slice(0, t.length - p.body.length), B = L + head.length;
    const m = /^([@＠])([^(（ 　\t]*)(.*)$/s.exec(head) || ["", "", "", ""];
    const N = L + 1, A = N + m[2].length;
    set(L, N, "m"); set(N, A, "n"); set(A, B, "a");
    const conv = (state && state.acting) || null;
    const name = m[2], act = m[3].replace(/[ 　\t]+$/, "");
    if (OPEN(act[0]) && closingParen(act, 0) < 0) wrong(A, A + act.length, T`かっこが閉じていません`);
    if (state && name) {
      if (!persona(name)) wrong(N, A, T`ペルソナがまだありません`);
      else if (personaMissing(name)) wrong(N, A, T`声が設定されていません`);
    }
    if (conv && p.acting && !conv.acting[p.acting]) wrong(A, A + act.length, T`演技タグに変換できません`);
    const body = p.body;
    for (const x of body.matchAll(/(\[|\]|[(（][^)）]*[)）])/g)) set(B + x.index, B + x.index + x[0].length, x[0].length > 1 ? "a" : "m");
    // A bracket never closed: from it to the end of the line.
    for (let i = 0; i < body.length; i++) {
      const c = body[i];
      if (c === "\\" && i + 1 < body.length && isEsc(body[i + 1])) { i++; continue; }
      if ((c === "[" && closingAt(body, i) < 0) || (OPEN(c) && closingParen(body, i) < 0)) { wrong(B + i, n, T`かっこが閉じていません`); break; }
    }
    if (conv) for (const q of pieces(body)) {
      if (q.t === "point" && !conv.sound[q.w]) wrong(B + q.o, B + q.o + q.len, T`演技タグに変換できません`);
      if (q.t === "range" && !conv.acting[q.acting]) wrong(B + q.to + q.wl + 1, B + q.o + q.len, T`演技タグに変換できません`);
    }
  }
  return { cls, bad };
}
// The line the caret is on is not judged: a line half typed is not yet wrong.
function plainCaretLine() {
  if (document.activeElement !== plain) return -1;
  return plain.value.slice(0, plain.selectionStart).split("\n").length - 1;
}
let plainJudged = -2;
function paintPlain() {
  const out = [];
  const skip = plainJudged = plainCaretLine();
  plain.value.split("\n").forEach((line, li) => {
    const { cls, bad } = plainMarks(line, li !== skip);
    let h = "";
    for (let a = 0; a < line.length;) {
      let b = a + 1;
      while (b < line.length && cls[b] === cls[a] && bad[b] === bad[a]) b++;
      const c = [cls[a], bad[a] ? "bad" : ""].filter(Boolean).join(" ");
      const piece = esc(line.slice(a, b));
      h += c ? `<span class="${c}"${bad[a] ? ` data-why="${esc(bad[a])}"` : ""}>${piece}</span>` : piece;
      a = b;
    }
    out.push(`<span class="ln">${h}</span>`);
  });
  plainBack.innerHTML = out.join("\n") + "\n";
  paintPlainSideSoon();
  plain.style.height = "auto";
  plain.style.height = `${plain.scrollHeight}px`;
}
// The script the text was filled with, or last saved as: what a change here is made to.
let plainAt = { text: null, version: "" };
function setPlain() {
  plain.value = state ? state.text : "";
  plainAt = { text: plain.value, version: state ? state.version : "" };
}
// Someone else's change comes into the text at once, unless something typed here is still to be saved.
function followPlain() {
  if (plain.value === state.text) { plainAt = { text: state.text, version: state.version }; return; }
  if (plain.value !== plainAt.text) return;
  // The caret stays by its words: moved by what came in or went above it.
  const a = plain.value, b = state.text, top = plainWrap.scrollTop, focused = document.activeElement === plain;
  let head = 0, tail = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const move = p => (p <= head ? p : p >= a.length - tail ? p + b.length - a.length : Math.min(p, b.length - tail));
  const [s, e] = [move(plain.selectionStart), move(plain.selectionEnd)];
  setPlain();
  paintPlain();
  if (focused) plain.setSelectionRange(s, e);
  plainWrap.scrollTop = top;
}
function savePlain() {
  clearTimeout(plainTimer);
  return inTurn(async () => {
    const path = state && state.path, text = plain.value;
    if (!state || text === state.text || text === plainAt.text) return;
    sentText = text;
    keepStep();
    const res = await send("PUT", "/api/script", { path, text, base: plainAt.version });
    if (res.status === 409) {
      await overtaken(text);
      if (!entering) { setPlain(); paintPlain(); }
      return;
    }
    if (!res.ok) throw await refusal(res);
    const v = await saved(res);
    if (path !== state.path) return;
    plainAt = { text, version: v };
    await refresh(false).catch(console.error);   // it is saved all the same
  });
}
function savePlainSoon() {
  clearTimeout(plainTimer);
  plainTimer = setTimeout(() => (composing ? savePlainSoon() : savePlain()), 700);
}
plain.addEventListener("input", () => { paintPlain(); savePlainSoon(); });
// The takes of the text view, at the right of each line as in the rich view: only for a line as it
// was saved (a line being typed has none until it is saved and its voice made anew).
const plainSide = el("div", "plain-side");
plainWrap.appendChild(plainSide);
let plainSideFrame = 0;
function paintPlainSideSoon() {
  if (plainSideFrame) return;
  plainSideFrame = requestAnimationFrame(() => { plainSideFrame = 0; paintPlainSide(); });
}
function paintPlainSide() {
  if (view !== "text" || !state || $("view-script").hidden) { plainSide.textContent = ""; plainSide.madeFrom = null; return; }
  const lines = plain.value.split("\n");
  const top0 = plainBack.offsetTop;
  // Drawn again only for what changed: a press on a take is not lost to a drawing in between.
  const from = JSON.stringify([top0, plainBack.offsetWidth, isDark(), plain.value, state.path, rows.map((r, i) => rowKey(i))]);
  if (plainSide.madeFrom === from) return;
  plainSide.madeFrom = from;
  plainSide.textContent = "";
  plainBack.querySelectorAll(":scope > .ln").forEach((ln, i) => {
    const row = rows[i];
    if (!row || row.raw !== lines[i] || !lineState(i)) return;
    const p = parseRaw(row.raw);
    if (p.kind !== "dialogue" || !plainWords(p.body)) return;
    const box = el("div", "ps");
    // The line's own height is 30px, its letters' box less.
    box.style.top = `${top0 + ln.offsetTop - (30 - ln.getClientRects()[0].height) / 2}px`;
    paintSide1(i, box);
    for (const b of box.querySelectorAll("button, [tabindex]")) b.tabIndex = -1;
    plainSide.appendChild(box);
  });
}
addEventListener("resize", () => { if (view === "text") paintPlainSideSoon(); });
// The caret going to another line: the line left is judged, the line entered is not.
for (const ev of ["keyup", "mouseup", "focus", "blur"]) plain.addEventListener(ev, () => { if (plainCaretLine() !== plainJudged) paintPlain(); });
// Under the hand, why a part is marked wrong.
plainWrap.addEventListener("mousemove", e => {
  for (const b of plainBack.querySelectorAll(".bad")) for (const r of b.getClientRects()) {
    if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
      const key = { plain: true, why: b.dataset.why, el: b };
      if (tipOn && tipOn.plain && tipOn.el === b) return;
      showTip(key, r, b.dataset.why);
      return;
    }
  }
  if (tipOn && tipOn.plain) hideTip();
});
plainWrap.addEventListener("mouseleave", () => { if (tipOn && tipOn.plain) hideTip(); });

// ---------- candidates as the marks are typed, in both views ----------
// After @ the names, after a line's ( or a range's ]( the acting, after a ( in the words the
// sounds (in the rich view, a range's ]( and a ( in the line being edited): a list under the caret, which the typing goes on through (the keyboard stays in the
// text, and typed letters narrow it). Tab lights the next, Enter takes the one lit; a list with none lit lets
// Enter be a new line. Only what is taken closes its bracket: a ( typed alone stays alone.
const acEl = document.createElement("div");
acEl.id = "ac";
acEl.hidden = true;
document.body.appendChild(acEl);
let acCtx = null, acList = [], acHot = -1, acShut = null, acSeq = 0;
// The line being edited in the rich view: its words only, the name and line acting being apart.
// What stands before the caret in an acting or a sound begun. An English name has spaces in it:
// (cheerful, an|
const NAME_BEGUN = LANG === "ja" ? "([^ 　\\t()（）\\[\\]\\\\]*)$" : "((?:[A-Za-z,] |[^ 　\\t()（）\\[\\]\\\\])*)$";
const IN_ACTING = new RegExp(`\\][(（]${NAME_BEGUN}`), IN_SOUND = new RegExp(`(^|[^\\\\\\]])[(（]${NAME_BEGUN}`), IN_HEAD = new RegExp(`^[ 　\\t]*[@＠][^ 　\\t()（）\\[\\]]+[(（]${NAME_BEGUN}`);
function richContext() {
  const t = document.activeElement;
  const row = t && t.classList.contains("text") && rows.find(r => r.el.contains(t));
  const s = getSelection();
  if (!row || t.dataset.rendered || !s.rangeCount || !s.isCollapsed) return null;
  if (parseRaw(readRow(row)).kind !== "dialogue") return null;
  const body = t.textContent, at = caretOffset(t);
  if (at <= headLen(body)) return null;
  const before = body.slice(0, at), after = body.slice(at);
  let m;
  if ((m = IN_ACTING.exec(before))) return { want: "acting", q: m[1], from: at - m[1].length, at, after, row, t };
  if ((m = IN_SOUND.exec(before))) return { want: "sound", q: m[2], from: at - m[2].length, at, after, row, t };
  return null;
}
function plainContext() {
  const v = plain.value, at = plain.selectionStart;
  if (at !== plain.selectionEnd) return null;
  const ls = v.lastIndexOf("\n", at - 1) + 1;
  let le = v.indexOf("\n", at);
  if (le < 0) le = v.length;
  const before = v.slice(ls, at), after = v.slice(at, le);
  let m;
  if ((m = /^[ 　\t]*[@＠]([^ 　\t()（）\[\]]*)$/.exec(before))) return { want: "name", q: m[1], from: at - m[1].length, at, after };
  if ((m = IN_HEAD.exec(before))) return { want: "acting", head: true, q: m[1], from: at - m[1].length, at, after };
  // In the words of a line someone says (after its head).
  if (!/^[ 　\t]*[@＠][^ 　\t]*[ 　\t]/.test(before)) return null;
  if ((m = IN_ACTING.exec(before))) return { want: "acting", q: m[1], from: at - m[1].length, at, after };
  if ((m = IN_SOUND.exec(before))) return { want: "sound", q: m[2], from: at - m[2].length, at, after };
  return null;
}
async function acCandidates(ctx) {
  if (ctx.want === "name") {
    const used = rows.map(r => parseRaw(r.raw)).filter(x => x.kind === "dialogue").map(x => x.speaker);
    const names = [...new Set([...used, ...((state && state.personas) || []).map(x => x.name)])].filter(Boolean);
    return names.filter(n => n.includes(ctx.q)).map(n => ({ label: n, name: n }));
  }
  const pal = await loadPalette(ctx.want);
  const seen = new Set(), out = [];
  for (const c of [...usedInScript(ctx.want, pal).map(([c]) => c), ...pal.items]) {
    if (seen.has(c.label) || !c.label.includes(ctx.q.toLowerCase())) continue;
    seen.add(c.label);
    out.push({ label: c.label, group: c.group });
  }
  // Then the nearest in meaning, as the window's search finds them.
  if (ctx.q) {
    const r = await actingLike(ctx.want, ctx.q);
    for (const c of (r && r.items) || []) if (!seen.has(c.label)) { seen.add(c.label); out.push({ label: c.label, group: c.group }); }
  }
  return out;
}
// An answer still on its way does not open it again.
function acHide() { acSeq++; acEl.hidden = true; acCtx = null; acList = []; acHot = -1; }
// Where the caret is drawn: the same letter in the layer under the text.
function plainCaretRect(at, root = plainBack) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n = 0, node;
  while ((node = w.nextNode())) {
    const l = node.nodeValue.length;
    if (n + l >= at) {
      const r = document.createRange();
      const o = at - n;
      if (o > 0 && node.nodeValue[o - 1] !== "\n") { r.setStart(node, o - 1); r.setEnd(node, o); const b = r.getBoundingClientRect(); return { left: b.right, right: b.right, top: b.top, bottom: b.bottom }; }
      r.setStart(node, o); r.setEnd(node, o);
      const b = r.getBoundingClientRect();
      if (b.height) return b;
    }
    n += l;
  }
  return root.getBoundingClientRect();
}
const acContext = () => (view === "text" ? (document.activeElement === plain ? plainContext() : null) : richContext());
async function acUpdate() {
  const ctx = acContext();
  const key = ctx && `${ctx.want}:${ctx.from}`;
  // Shut with Esc, it stays shut while that mark is typed in; a mark typed anew opens it again.
  if (!ctx) acShut = null;
  if (!ctx || key === acShut) { acHide(); return; }
  acShut = null;
  const seq = ++acSeq;
  const list = await acCandidates(ctx);
  if (seq !== acSeq) return;
  if (!list.length) { acHide(); return; }
  const same = acCtx && acCtx.want === ctx.want && acCtx.from === ctx.from;
  acCtx = ctx;
  acList = list.slice(0, 40);
  acHot = ctx.q ? 0 : same && acHot < acList.length ? acHot : -1;
  acEl.textContent = "";
  // Three to a row, three rows in sight, the rest below.
  acEl.classList.toggle("wide", acList.length > 3);
  acList.forEach((c, k) => {
    const b = el("div", "ac-item" + (k === acHot ? " hot" : ""));
    if (c.name) b.appendChild(avatar(c.name));
    else { const d = el("span", "ac-dot"); d.style.background = groupDot(c.group); b.appendChild(d); }
    b.appendChild(el("span", "ac-label", c.label));
    b.onmousedown = e => { e.preventDefault(); acPick(k); };
    acEl.appendChild(b);
  });
  acEl.hidden = false;
  const r = ctx.t ? plainCaretRect(ctx.from, ctx.t) : plainCaretRect(ctx.from);
  const h = acEl.offsetHeight, w = acEl.offsetWidth;
  // Its middle over the caret.
  const caret = ctx.t ? plainCaretRect(ctx.at, ctx.t) : plainCaretRect(ctx.at);
  acEl.style.left = Math.max(6, Math.min(innerWidth - w - 6, caret.left - w / 2)) + "px";
  if (!same) acEl.scrollTop = 0;
  acPaintHot();
  // Above the line: under the caret is where the system's own conversion window opens.
  acEl.style.top = (r.top - 4 - h < 0 ? r.bottom + 4 : r.top - 4 - h) + "px";
}
function acPaintHot() {
  [...acEl.children].forEach((b, k) => b.classList.toggle("hot", k === acHot));
  if (acEl.children[acHot]) acEl.children[acHot].scrollIntoView({ block: "nearest" });
}
// Taken: the typed part becomes the name or label; a bracket is closed (once: one already there
// is stepped over), and a line's head gets the space before its words.
function acPick(k) {
  // What was typed since the list was made goes too: an answer may be slower than the hand.
  const now = acContext(), ctx = now && acCtx && now.want === acCtx.want && now.from === acCtx.from ? now : acCtx, c = acList[k];
  if (!ctx || !c) return;
  acHide();
  (ctx.t || plain).focus();
  const after = ctx.after;
  let put = c.label, end = ctx.at;
  if (ctx.want === "name") {
    if (!after || !(SPACE(after[0]) || after[0] === "\t" || OPEN(after[0]))) put += " ";
  } else {
    const shut = CLOSE(after[0]);
    if (shut) end += 1;
    put += ")";
    // After a line's head and after a sound, a space (one already there is kept).
    if (ctx.head || ctx.want === "sound") { const nx = after[shut ? 1 : 0]; if (nx && SPACE(nx)) end += 1; put += nx === "　" ? "　" : " "; }
  }
  if (ctx.t) {
    const body = ctx.t.textContent;
    ctx.t.textContent = body.slice(0, ctx.from) + put + body.slice(end);
    placeCaret(ctx.t, ctx.from + put.length);
    ctx.row.dirty = true;
    fitHead(ctx.row);
    idleCommit(ctx.row);
    paintThreads();
    return;
  }
  plain.setSelectionRange(ctx.from, end);
  // Through the text's own typing, so its own undo (Ctrl+Z) takes it back.
  document.execCommand("insertText", false, put);
  acShut = null;
}
// ← → that went from column to column in the list, not along the line.
const acAte = e => (e.key === "ArrowLeft" || e.key === "ArrowRight") && !acEl.hidden && acHot >= 0;
function acKey(e) {
  if (acEl.hidden || e.isComposing || e.keyCode === 229) return;
  const n = acList.length;
  // Read as text is, along each row and then down: ↑↓ a row, ←→ along it once one is lit, Tab and
  // Shift+Tab through them all. ↓ stops at the last row, ↑ above the first lights none.
  const cols = n > 3 ? 3 : 1;
  const go = k => { e.preventDefault(); e.stopPropagation(); acHot = k; acPaintHot(); };
  if (e.key === "Tab") go(acHot < 0 ? (e.shiftKey ? n - 1 : 0) : (acHot + (e.shiftKey ? -1 : 1) + n) % n);
  else if (e.key === "ArrowDown") go(acHot < 0 ? 0 : acHot + cols < n ? acHot + cols : acHot);
  else if (e.key === "ArrowUp") go(acHot < 0 ? 0 : acHot - cols >= 0 ? acHot - cols : -1);
  else if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && acHot >= 0) {
    const k = acHot + (e.key === "ArrowRight" ? 1 : -1);
    go(k >= 0 && k < n && Math.floor(k / cols) === Math.floor(acHot / cols) ? k : acHot);
  } else if (e.key === "Enter" && acHot >= 0) {
    e.preventDefault();
    e.stopPropagation();
    acPick(Math.max(0, acHot));
  } else if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    acShut = acCtx ? `${acCtx.want}:${acCtx.from}` : null;
    acHide();
  } else if (e.key === "Enter") acHide();
}
plain.addEventListener("keydown", acKey, true);
editor.addEventListener("keydown", acKey, true);
plain.addEventListener("input", acUpdate);
editor.addEventListener("input", acUpdate);
editor.addEventListener("compositionend", () => setTimeout(acUpdate));
editor.addEventListener("keyup", e => { if (["ArrowLeft", "ArrowRight", "Home", "End", "Backspace", "Delete"].includes(e.key) && !acAte(e)) acUpdate(); });
editor.addEventListener("mouseup", () => setTimeout(acUpdate));
editor.addEventListener("focusout", () => setTimeout(() => { if (view === "rich" && !editor.contains(document.activeElement)) acHide(); }));
document.addEventListener("scroll", e => { if (view === "rich" && e.target !== acEl && !acEl.hidden) acHide(); }, true);
plain.addEventListener("keyup", e => { if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key) && !acAte(e)) acUpdate(); });
plain.addEventListener("mouseup", () => setTimeout(acUpdate));
plain.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== plain) acHide(); }));
plainWrap.addEventListener("scroll", acHide);
plain.addEventListener("blur", savePlain);
// The line being read stays the one in front, from one view to the other: the line with the caret,
// or else the first line in sight.
function lineInSight() {
  const f = focusedIndex();
  if (f !== null) return f;
  const top = editor.getBoundingClientRect().top;
  const i = rows.findIndex(r => r.el.getBoundingClientRect().bottom > top + 8);
  return Math.max(0, i);
}
async function setView(v) {
  if (v === view && (v === "rich" ? plainWrap.hidden : !plainWrap.hidden)) { paintView(); return; }
  hideEdges();
  const line = v === "text" ? lineInSight() : plain.value.slice(0, plain.selectionStart).split("\n").length - 1;
  if (v === "text") {
    for (const r of rows) commitRow(r);
    await saving;
    if (document.activeElement && editor.contains(document.activeElement)) document.activeElement.blur();
    setPlain();
  } else {
    await savePlain();
    await refresh(true);
  }
  view = v;
  localStorage.setItem("cue-view", v);
  paintView();
  if (v === "text") {
    paintPlain();
    const lines = plain.value.split("\n");
    const at = lines.slice(0, line).reduce((n, l) => n + l.length + 1, 0);
    plain.focus({ preventScroll: true });
    plain.setSelectionRange(at, at);
    const ln = plainBack.querySelectorAll(".ln")[line];
    plainWrap.scrollTop = ln ? ln.offsetTop - 80 : 0;
  } else if (rows[line]) {
    rows[line].el.scrollIntoView({ block: "center" });
    placeHead(rows[line]);
  }
}
function paintView() {
  editor.hidden = view === "text";
  $("scrollbar").hidden = view === "text";
  plainWrap.hidden = view !== "text";
  paintChoice($("view"), "view", view);
}
for (const b of document.querySelectorAll("#view button")) {
  // Pressing it leaves the caret where it is, so the line being written is the one shown next.
  b.onmousedown = e => e.preventDefault();
}
onChoice($("view"), "view", setView);
// The view last used comes back once the script is loaded, before anything is shown.
async function firstView() {
  if (view === "text") { view = "rich"; await setView("text"); } else paintView();
  viewReady = true;
  // The choices were set while hidden, without their move; they are shown as they are.
  void document.body.offsetWidth;
  document.body.classList.remove("loading");
}

// ---------- the note under the hand ----------
// What an element's title says, drawn in the app's own way: shown only to the hand resting on it,
// a moment later, and gone at once when the hand moves on, presses or a key is pressed.
const tipEl = document.createElement("div");
tipEl.id = "tip";
tipEl.hidden = true;
document.body.appendChild(tipEl);
let tipOn = null, tipTimer = 0, tipGone = 0;
function hideTip() { if (!tipEl.hidden) tipGone = performance.now(); clearTimeout(tipTimer); tipTimer = 0; tipOn = null; tipEl.classList.remove("show"); tipEl.hidden = true; }
// Shown under rect (over it when there is no room below; on the timeline over it first), after a
// moment unless now, or unless another note went just now (passing along a row of buttons).
function showTip(key, rect, text, now, above) {
  if (tipOn === key) return;
  hideTip();
  tipOn = key;
  const put = () => {
    if (tipOn !== key) return;
    if (MAC) text = text.replace("Ctrl+Y", "Shift+Cmd+Z").replace("Ctrl+", "Cmd+").replace("Alt+", "Option+");
    // "Name (Key)": the key drawn after the words as a faint mark.
    const m = /^(.*\S)\s*\(([^()]+)\)$/.exec(text);
    const isKey = m && m[2].split(/, |\+/).every(k => k.length === 1 || /^(Ctrl|Shift|Alt|Option|Cmd|Space|Del|Esc|Enter|Tab|Drag|Wheel|Click|Double-click)$/.test(k));
    tipEl.textContent = isKey ? m[1] : text;
    if (isKey) tipEl.appendChild(el("span", "tip-k", m[2]));
    tipEl.hidden = false;
    const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    tipEl.style.left = Math.max(6, Math.min(innerWidth - w - 6, rect.left + rect.width / 2 - w / 2)) + "px";
    const up = above ? rect.top - 12 - h >= 6 : rect.bottom + 12 + h > innerHeight;
    tipEl.style.top = (up ? rect.top - 12 - h : rect.bottom + 12) + "px";
    requestAnimationFrame(() => tipEl.classList.add("show"));
  };
  if (now || performance.now() - tipGone < 300) put(); else tipTimer = setTimeout(put, 800);
}
document.addEventListener("mouseover", e => {
  const t = e.target.closest && e.target.closest("[title], [data-tip]");
  if (t && t.title) { t.dataset.tip = t.title; t.removeAttribute("title"); }
  if (t === tipOn) return;
  if (!t || !t.dataset.tip) { if (!(tipOn && tipOn.plain)) hideTip(); return; }
  showTip(t, t.getBoundingClientRect(), t.dataset.tip, false, !!t.closest("#timeline"));
});
for (const ev of ["mousedown", "keydown", "wheel", "blur"]) addEventListener(ev, hideTip, true);
document.addEventListener("mouseleave", hideTip);
