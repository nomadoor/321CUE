// ---------- editing ----------
// Characters the hand types: in a line shown rich, not the acting names, readings or points over
// and between them.
const ATOM = ".lab, .del, .yomi, .pt";
function typedNodes(t) {
  const out = [];
  const walk = document.createTreeWalker(t, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walk.nextNode())) if (!n.parentElement.closest(ATOM)) out.push(n);
  return out;
}
function caretOffset(t) {
  const s = getSelection();
  if (!s.rangeCount) return 0;
  const sel = s.getRangeAt(0);
  const before = document.createRange();
  before.setStart(t, 0);
  before.setEnd(sel.endContainer, sel.endOffset);
  let n = 0;
  for (const x of typedNodes(t)) {
    if (x === sel.endContainer) return n + sel.endOffset;
    if (before.comparePoint(x, x.length) !== 0) break;
    n += x.length;
  }
  return n;
}
function typedLength(t) { return typedNodes(t).reduce((n, x) => n + x.length, 0); }
function placeCaret(t, offset) {
  t.focus();
  let node = t, at = 0;
  for (const x of typedNodes(t)) {
    node = x; at = Math.min(offset, x.length);
    if (offset <= x.length) break;
    offset -= x.length;
  }
  const r = document.createRange();
  r.setStart(node, node === t ? 0 : at);
  // At the end of a line's head the caret goes past the room after it, where the words are typed.
  const gap = node !== t && at === node.length && node.nextSibling;
  if (gap && gap.classList && gap.classList.contains("gap")) {
    if (gap.nextSibling && gap.nextSibling.nodeType === 3) r.setStart(gap.nextSibling, 0);
    else r.setStartAfter(gap);
  }
  r.collapse(true);
  const s = getSelection();
  s.removeAllRanges();
  s.addRange(r);
}

// What the text cell holds while editing: the words alone. Who speaks and the line's acting are in
// their own columns; a scene's or a memo's mark is drawn by the line.
function editBody(row) {
  return parseRaw(row.raw).body;
}
// A dialogue line being written shows its head (`@名前(演技) `) where the name and acting are drawn,
// a little fainter than the words.
function fitHead(row, composing) {
  const t = row.el.querySelector(".text");
  const k = t.dataset.rendered || document.activeElement !== t ? 0 : headLen(t.textContent);
  if (window.CSS && CSS.highlights) CSS.highlights.delete("cue-head");
  t.classList.toggle("nowords", !!k && k === t.textContent.length);
  let gap = t.dataset.rendered ? null : t.querySelector(":scope > .gap");
  if (!k) { if (!t.dataset.rendered) t.style.textIndent = ""; if (gap && !composing) gap.remove(); return; }
  // The head (@name and the acting) starts where the drawn name starts, and a room of no letters
  // after it brings the words to where every line's words start: nothing moves when a line is opened.
  const r0 = document.createRange();
  if (gap) { r0.setStart(t, 0); r0.setEndBefore(gap); }
  if (!gap || r0.toString().length !== k) {
    if (composing) return;
    const off = caretOffset(t), s = t.textContent;
    t.textContent = "";
    t.append(document.createTextNode(s.slice(0, k)));
    gap = el("span", "gap");
    gap.contentEditable = "false";
    t.append(gap);
    if (s.length > k) t.append(document.createTextNode(s.slice(k)));
    placeCaret(t, off);
  }
  const room = parseFloat(getComputedStyle(t).paddingLeft) - 12;
  t.style.textIndent = `${-room}px`;
  const r = rangeAt(t, 0, k);
  if (!r) return;
  gap.style.width = `${Math.max(0, room - r.getBoundingClientRect().width)}px`;
  if (window.CSS && CSS.highlights) CSS.highlights.set("cue-head", new Highlight(r));
}
// Who would speak a new line at i: the speaker of the line, else the last one above, else the first
// one below, else the first persona.
function speakerNear(i) {
  for (let k = i; k >= 0; k--) { const q = parseRaw(rows[k].raw); if (q.kind === "dialogue") return q.speaker; }
  for (let k = i + 1; k < rows.length; k++) { const q = parseRaw(rows[k].raw); if (q.kind === "dialogue") return q.speaker; }
  return state && state.personas[0] ? state.personas[0].name : null;
}
// A script as it is usually written, 名前「セリフ」 or 名前：セリフ (its acting in parens beside it), as
// lines of this one. A name no persona has is taken for one when it comes twice; one that comes once
// is, too, with 「」 in a script of them. What else such a script holds is not said by anybody: its
// other lines, 登場人物：… and SE：… are notes. A text with nobody speaking is left as it is.
const CAST = /^[ 　\t]*([^ 　\t「」『』（）()：:、。，．,.!?！？…[\]\\/／*"<>＜＞|@＠#＃]{1,20})(?:[ 　\t]*[（(]([^（）()]*)[）)])?[ 　\t]*(?:(?:[：:][ 　\t]*)?「(.*)」(?:[ 　\t]*[（(]([^（）()]*)[）)])?|[：:](?!\/\/|\\)(.+))[ 　\t]*$/;
const CUE = /^(\d+|SE|ＳＥ|BGM|ＢＧＭ|効果音|場所|場面|時間|注)$/i;
function castLines(given, known) {
  // Words in 「」 may go on over some lines.
  const lines = given.join("\n").replace(/^[^\n「」]+「[^「」]*」/gm, q => q.replace(/[ 　\t]*\n[ 　\t]*/g, "")).split("\n");
  const found = lines.map(l => CAST.exec(l));
  const times = new Map();
  for (const f of found) if (f) times.set(f[1], (times.get(f[1]) || 0) + 1);
  const sure = f => !!f && !CUE.test(f[1]) && (known(f[1]) || times.get(f[1]) > 1);
  const quoted = f => !!f && f[3] !== undefined;
  const play = found.some(f => quoted(f) && sure(f)) || (found.filter(quoted).length > 1 && lines.every((l, i) => quoted(found[i]) || !l.trim()));
  if (!play && !found.some(sure)) return given;
  return lines.map((l, i) => {
    const f = found[i];
    if (!sure(f) && !(play && quoted(f) && !CUE.test(f[1]))) return (play || f) && l.trim() && !MARK.test(lstrip(l)) ? `// ${l.trim()}` : l;
    // 「はい」「どうぞ」: two of them, not one with 」「 in it.
    let depth = 0;
    const one = quoted(f) && [...f[3]].every(c => (depth += (c === "「") - (c === "」")) >= 0);
    const acting = [f[2], f[4]].map(x => (x || "").trim()).filter(Boolean).join("、");
    return `@${f[1]}${acting ? `(${acting})` : ""} ${!quoted(f) ? f[5].trim() : one ? f[3].trim() : `「${f[3]}」`}`;
  });
}
const castByPersona = lines => castLines(lines, who => !!persona(who));
function pasteLines(row, s) {
  const text = row.el.querySelector(".text");
  if (!getSelection().isCollapsed) document.execCommand("delete");
  const body = text.textContent, off = Math.max(caretOffset(text), headLen(body));
  const lines = castByPersona(s.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n"));
  const marked = l => /^[ 　\t]*([@＠#＃>＞]|\/\/|／／)/.test(l);
  const after = body.slice(off);
  let i = rows.indexOf(row);
  // A marked line pasted where nothing is written yet takes the line's place, name and all.
  const empty = !body.slice(headLen(body), off).trim();
  if (!empty && marked(lines[0])) lines.unshift("");   // else it begins on a line of its own
  text.textContent = (empty && marked(lines[0]) ? lines[0] : body.slice(0, off) + lines[0]) + (lines.length === 1 ? after : "");
  row.dirty = true;
  row.raw = readRow(row);
  row.dirty = false;
  row.live = null;
  paintRow(i);
  let speaker = speakerNear(i);
  for (let j = 1; j < lines.length; j++) {
    const l = lines[j];
    let raw = marked(l) ? lstrip(l) : l.trim() ? (speaker ? `@${speaker} ${l}` : l) : "";
    const q = parseRaw(raw);
    if (q.kind === "dialogue") speaker = q.speaker;
    if (j === lines.length - 1) raw += after;
    const nr = makeRow(raw);
    rows.splice(i + 1, 0, nr);
    rows[i].el.after(nr.el);
    paintRow(i + 1);
    i++;
  }
  const t = openText(rows[i]);
  placeCaret(t, t.textContent.length - (lines.length > 1 ? after.length : 0));
  fitHead(rows[i]);
  save();
}
// The caret at the head of the line's words (after the name and acting of a dialogue line).
function placeHead(row) {
  const t = openText(row);
  placeCaret(t, headLen(t.textContent));
  return t;
}
// The line turned to its source, to be typed in.
function openText(row) {
  const t = row.el.querySelector(".text");
  if (edgeOf && t.contains(edgeOf)) { edgeHover = null; hideEdges(); }
  if (t.dataset.rendered) {
    delete t.dataset.rendered;
    t.classList.remove("ph");
    t.textContent = editBody(row);
  }
  return t;
}

// ---------- the rich line: drawn from its words, with a caret of its own ----------
// A dialogue line in the rich view is not edited by the browser. Its words as the script has them
// are kept here (row.live while it is being typed in, else its line), and the line is drawn from them
// after every key. The caret is a place in them. Between every two letters there is a mark of no
// width (i.a) standing for a place: the caret is drawn on one, a press finds the nearest one, ← →
// go to the one before or after. An acting's name sits over its words and takes no room in the
// line, so nothing moves sideways when one is put in or taken off.
const textOf = row => row.el.querySelector(".text");
const bodyOf = row => (row.live != null ? row.live : editBody(row));
function setBody(row, body) { row.live = body; row.dirty = true; }
// The caret of its own a drawn line used to have is not used: the line being edited is its source.
// The line's words as the script has them, whatever the line shows now.
function srcBody(row) {
  const text = textOf(row);
  return text.dataset.rendered ? editBody(row) : text.textContent;
}

// ---- drawing ----
function anchor(k) {
  const a = document.createElement("i");
  a.className = "a";
  a.dataset.i = k;
  return a;
}
// The letters of body[from, to), each after a place to stand. An escape is one letter.
function drawWords(parent, body, from, to) {
  for (let k = from; k < to;) {
    const n = (body[k] === "\\" && k + 1 < to && isEsc(body[k + 1])) || body.codePointAt(k) > 0xffff ? 2 : 1;
    parent.appendChild(anchor(k));
    const c = el("span", "c", n === 2 && body[k] === "\\" ? body[k + 1] : body.slice(k, k + n));
    c.dataset.k = k;
    parent.appendChild(c);
    k += n;
  }
}
// Its characters, and the reading faint after them. The reading is not typed in: pressed, it is asked for.
function drawReading(parent, body, p) {
  const rb = el("span", "rb");
  rb.dataset.o = p.o;
  rb.dataset.len = p.len;
  rb.dataset.y = p.y;
  const base = el("span", "rbb");
  drawWords(base, body, p.bo, p.bo + p.bsrc.length);
  base.appendChild(anchor(p.bo + p.bsrc.length));
  rb.append(base, el("span", "yomi", `《${p.y}》`));
  parent.appendChild(rb);
}
function drawMarks(parent, body, ps) {
  const conv = (state && state.acting) || { acting: {}, sound: {} };
  for (const p of ps) {
    if (p.t === "text") { drawWords(parent, body, p.o, p.o + p.s.length); continue; }
    parent.appendChild(anchor(p.o));
    if (p.t === "reading") { drawReading(parent, body, p); continue; }
    if (p.t === "point") {
      const c = conv.sound[p.w];
      // The sound drawn with the very letters the script has, at their size: going into the line to
      // type turns it to its source, and only its colour may change then, not its shape.
      const s = el("span", "pt" + (c ? "" : " err"), body.slice(p.o, p.o + p.len) || `（${p.w}）`);
      s.title = c ? T`音：${p.w} → ${c.tag}` : T`音：${p.w}（まだ変換されていません）`;
      s.dataset.o = p.o;
      s.dataset.len = p.len;
      s.dataset.w = p.w;
      parent.appendChild(s);
      continue;
    }
    // Not told yet but put in from the window: its colour already, not grey or orange meanwhile.
    const c = conv.acting[p.acting] || (actingKnown(p.acting) ? { group: actingGroup(p.acting) || actingGroup(splitActing(p.acting)[0]), tag: "…" } : null);
    const g = el("span", "rg");
    if (c) g.style.background = groupColor(c.group)[0];
    g.dataset.o = p.o;
    g.dataset.to = p.to;
    g.dataset.acting = p.acting;
    g.title = c ? T`演技：${p.acting} → ${c.tag}` : T`演技：${p.acting}（まだ変換されていません）`;
    // Taken off from the window its name opens (the × there), not from a mark of its own.
    const lab = el("span", "lab" + (c ? "" : " err"));
    fillRangeLabel(lab, p.acting);
    g.append(lab);
    for (const q of p.words) {
      if (q.t === "reading") { g.appendChild(anchor(q.o)); drawReading(g, body, q); }
      else drawWords(g, body, q.o, q.o + q.s.length);
    }
    g.appendChild(anchor(p.to + p.wl));
    parent.appendChild(g);
  }
}
// A range's name over its words, as written.
function fillRangeLabel(lab, acting) {
  lab.textContent = acting;
}
// The whole line. A range being made is drawn as a range whose name is still empty (or is what is
// being typed in its window).
function drawLine(text, body) {
  text.textContent = "";
  text.dataset.rendered = "1";
  text.style.textIndent = "";
  text.classList.remove("nowords");
  text.classList.toggle("ph", !body.slice(headLen(body)));
  drawHead(text, body);
  drawMarks(text, body, pieces(body));
  text.appendChild(anchor(body.length));
}
// A dialogue line's head as it is shown, in the line itself: the portrait and name of who speaks,
// then the line's acting in （ ）. Pressed, the name opens the window of who speaks and the acting
// its window, as a link would. A line of the same person as the line above shows only its acting.
function drawHead(text, src) {
  if (!/^[@＠]/.test(src)) return;
  const p = parseRaw(src);
  if (p.kind !== "dialogue") return;
  const hd = el("span", "hd");
  const nm = el("span", "nm");
  nm.append(avatar(p.speaker), el("span", "nmt", p.speaker));
  const unknown = !!state && !persona(p.speaker);
  nm.classList.toggle("unknown", unknown);
  nm.classList.toggle("missing", !unknown && personaMissing(p.speaker));
  nm.title = unknown ? T`「${p.speaker}」のペルソナはまだありません。クリックで作成` : personaMissing(p.speaker) ? T`「${p.speaker}」の声が設定されていません` : T`話す人を変更`;
  hd.appendChild(nm);
  if (p.acting) {
    const c = state && state.acting && state.acting.acting[p.acting];
    const la = el("span", "la" + (c ? "" : " err"), p.acting);
    la.title = c ? T`この行全体の演技：${p.acting} → ${c.tag}` : T`この行全体の演技：${p.acting}（まだ変換されていません）`;
    hd.appendChild(la);
  } else hd.appendChild(el("span", "la none"));
  text.appendChild(hd);
}
// A line as it is shown: acting over its words, sounds as small tags, readings over their letters.
function drawRich(row, fits) {
  const text = textOf(row);
  drawLine(text, bodyOf(row));
  if (fits) fits.push(text); else fitLabels(text);
}

// The place nearest a point. A press on a range's words stays in the range; one beside it, outside.
function hitAt(text, x, y, target) {
  let scope = target && target.closest ? target.closest(".rg, .rb") : null;
  if (scope && !text.contains(scope)) scope = null;
  let best = null;
  for (const a of text.querySelectorAll("i.a[data-i]")) {
    const r = a.getBoundingClientRect();
    const dy = y < r.top - 4 ? r.top - 4 - y : y > r.bottom + 4 ? y - r.bottom - 4 : 0;
    const home = scope ? scope.contains(a) : a.parentElement === text;
    const s = dy * 4 + Math.abs(x - r.left) + (home ? 0 : 0.5);
    if (!best || s < best.s) best = { s, i: +a.dataset.i };
  }
  return best ? best.i : 0;
}

// ---- brackets ----
// [ opens a range where the caret is; what is typed goes into it. ] after its words moves the keyboard
// to its name (the acting window, the name shown over the words as it is typed); ] with no words asks
// for a sound instead. A full-width ［, and 「 (what the [ key gives on a
// Japanese keyboard; it can be turned off in the settings) are the same as [. With letters chosen, [
// puts them in a range and asks its name at once.
let kagiAsBracket = localStorage.getItem("cue.kagi") !== "0";
const isOpenKey = ch => ch === "[" || ch === "［" || (ch === "「" && kagiAsBracket);
const isCloseKey = ch => ch === "]" || ch === "］" || (ch === "」" && kagiAsBracket);


// Acting labels sit over the start of their range, never left of the line. When two on the same line
// would touch, the first is cut short with "…". Nothing moves, nothing overlaps.
function fitLabels(text) { fitLabelsAll([text]); }
// Many lines at once: every label is let go first, then all are measured, then all are placed, so
// the page is laid out once for all of them and not once for each line.
function fitLabelsAll(texts) {
  const lines = texts.map(t => [t, [...t.querySelectorAll(".rg > .lab")]]).filter(x => x[1].length);
  if (!lines.length) return;
  for (const [, labs] of lines) for (const l of labs) { l.style.maxWidth = ""; l.style.left = ""; }
  // A line not on the screen (another view is open) has no boxes: it is fitted when it shows.
  const plans = lines.map(([text, labs]) => {
    const edge = text.getBoundingClientRect().left;
    return { edge, at: labs.map(l => {
      const box = l.parentElement.getClientRects()[0];
      const w = l.getBoundingClientRect().width;
      return box && { l, box, w, x: Math.max(edge, box.left), max: "" };
    }).filter(Boolean) };
  });
  for (const { edge, at } of plans) {
    for (let k = 0; k < at.length - 1; k++) {
      const a = at[k], b = at.slice(k + 1).find(r => Math.abs(r.box.top - a.box.top) < 4);
      if (!b || a.x + a.w + 6 <= b.x) continue;
      a.x = Math.max(edge, a.box.left);
      const room = b.x - a.x - 6;
      if (a.w > room) { a.max = `${Math.max(14, room)}px`; a.w = room; }
    }
  }
  for (const { at } of plans) for (const a of at) {
    a.l.style.maxWidth = a.max;
    a.l.style.left = `${a.x - a.box.left}px`;
    const del = a.l.nextElementSibling;
    if (del && del.classList.contains("del")) del.style.left = `${a.x - a.box.left + a.w + 2}px`;
  }
}
function fitAllLabels() {
  fitLabelsAll(rows.map(r => r.el.querySelector(".text")).filter(t => t.dataset.rendered));
}


// A mark typed at the head of a line (# for a scene, // for a memo) makes it that line at once: the
// left shows SCENE or メモ while the words are still being typed, and the mark itself is drawn by
// the line, as everywhere else. @ opens the window of who speaks.
function liveKind(row) {
  const text = row.el.querySelector(".text");
  if (text.dataset.rendered) return false;
  const p = parseRaw(row.raw);
  const body = text.textContent;
  // @ at the head: who speaks is chosen at once, in the window by the name on the left.
  if (/^[@＠]/.test(body) && caretOffset(text) === 1) {
    text.textContent = body.slice(1);
    placeCaret(text, 0);
    row.dirty = true;
    const i = rows.indexOf(row);
    pickKind(i);
    const inp = $("pop").querySelector("input");
    if (inp) inp.focus();
    return true;
  }
  // @ at the head of a dialogue line's words: who says this line is chosen, as by pressing the name.
  const h0 = headLen(body);
  if (p.kind === "dialogue" && h0 > 0 && /^[@＠]/.test(body.slice(h0)) && caretOffset(text) === h0 + 1) {
    text.textContent = body.slice(0, h0) + body.slice(h0 + 1);
    placeCaret(text, h0);
    row.dirty = true;
    pickKind(rows.indexOf(row));
    const inp = $("pop").querySelector("input");
    if (inp) inp.focus();
    return true;
  }
  // The space usually typed after the mark is the mark's, not the words'.
  if (row.before != null && /^[ 　]/.test(body) && caretOffset(text) === 1) {
    text.textContent = body.slice(1);
    placeCaret(text, 0);
    return true;
  }
  // On a dialogue line the mark is looked for at the head of its words: the name goes with it.
  const h = headLen(body);
  const m = /^([#＃]|\/\/|／／)[ 　]?/.exec(body.slice(h));
  if (!m) return false;
  const kind = /[#＃]/.test(m[1]) ? "heading" : "memo";
  if (p.kind === kind) return false;
  const at = caretOffset(text) - h;
  if (at < m[1].length) return false;
  row.before = row.raw;
  const rest = body.slice(h + m[0].length);
  row.raw = kind === "heading" ? `# ${rest}` : `// ${rest}`;
  text.textContent = rest;
  row.dirty = true;
  paintRow(rows.indexOf(row));
  placeCaret(text, Math.max(0, at - m[0].length));
  idleCommit(row);
  return true;
}
function readRow(row) {
  if (!row.dirty) return row.raw;
  // Words set by hand while the line is shown drawn (a range's end dragged) are kept apart: the
  // drawn line holds names and marks that are not words.
  const body = row.live != null ? row.live : row.el.querySelector(".text").textContent;
  const p = parseRaw(row.raw);
  return p.kind === "blank" ? body : rawFrom(p.kind, p.speaker, body, p.acting);
}

function commitRow(row) {
  if (!row.dirty) return;
  // A range still being made is not written until it is made or given up.
  row.raw = readRow(row);
  row.live = null;
  row.dirty = false;
  const i = rows.indexOf(row);
  if (i >= 0) paintRow(i);
  save();
}

// Keys in a line the browser edits: text mode, and the lines that are not dialogue.
function onKey(e, row) {
  if (e.isComposing || e.keyCode === 229) return;
  if (historyKey(e, row)) return;
  const i = rows.indexOf(row);
  const text = row.el.querySelector(".text");
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); commitRow(row); playFrom(i); return; }
  if (e.key === "Escape") { stopAll(); hidePop(); return; }
  // → at the end of a range's words whose acting is still empty, [words|](): the caret steps over ]( into
  // the parens, where the acting is offered, as typing ] there does.
  if (e.key === "ArrowRight" && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && parseRaw(readRow(row)).kind === "dialogue") {
    const sel = getSelection();
    if (sel.rangeCount && sel.isCollapsed) {
      const body = text.textContent, at = caretOffset(text);
      if (body[at] === "]" && OPEN(body[at + 1]) && CLOSE(body[at + 2]) && body.lastIndexOf("[", at) >= 0) {
        e.preventDefault();
        placeCaret(text, at + 2);
        acUpdate();
        return;
      }
    }
  }
  // Enter among the words of a range whose acting is still empty would cut the mark in two lines:
  // it goes on to the acting instead, as → at its end does.
  if (e.key === "Enter" && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && parseRaw(readRow(row)).kind === "dialogue") {
    const sel = getSelection();
    if (sel.rangeCount && sel.isCollapsed) {
      const body = text.textContent, at = caretOffset(text);
      const o = body.lastIndexOf("[", at - 1);
      const j = o >= 0 ? closingAt(body, o) : -1;
      if (o >= 0 && j >= at && OPEN(body[j + 1]) && CLOSE(body[j + 2])) {
        e.preventDefault();
        placeCaret(text, j + 2);
        acUpdate();
        return;
      }
    }
  }
  if (e.key === "Enter") {
    e.preventDefault();
    const body = text.textContent;
    // In the name or the acting of the line: cut at the head of its words.
    const off = Math.max(caretOffset(text), headLen(body));
    text.textContent = body.slice(0, off);
    const rest = body.slice(off);
    row.dirty = true;               // the text was just cut at the caret: read it, not row.raw
    row.raw = readRow(row);
    row.dirty = false;
    paintRow(i);
    // A new line keeps the speaker of the line above, or of the last one who spoke above it (after a
    // scene or a memo), so a line almost always has someone; @ at its head changes who.
    const speaker = speakerNear(i);
    const nraw = speaker ? `@${speaker} ${rest}` : rest;
    const nr = makeRow(nraw);
    rows.splice(i + 1, 0, nr);
    row.el.after(nr.el);
    paintRow(i + 1);
    placeHead(nr);
    save();
    return;
  }
  // Backspace at the head of a line just turned into a scene or a memo by its mark: back as it was.
  if (e.key === "Backspace" && row.before != null && caretOffset(text) === 0 && getSelection().isCollapsed) {
    e.preventDefault();
    const body = text.textContent, mark = parseRaw(row.raw).kind === "heading" ? "#" : "//";
    const was = lstrip(row.before), head = was.slice(0, headLen(was));
    row.raw = row.before; row.before = null;
    text.textContent = head + mark + body;
    row.dirty = true;
    paintRow(i);
    placeCaret(text, head.length + mark.length);
    return;
  }
  // Backspace at the head of a dialogue line's words does not eat into its name: an empty line goes,
  // else the words join the line above, as in any editor.
  if (e.key === "Backspace" && getSelection().isCollapsed && parseRaw(row.raw).kind === "dialogue" && caretOffset(text) === headLen(text.textContent) && text.textContent !== "" && rows.length > 1 && i > 0 && parseRaw(rows[i - 1].raw).kind === "dialogue") {
    e.preventDefault();
    const words = text.textContent.slice(headLen(text.textContent));
    const prev = rows[i - 1];
    rows.splice(i, 1);
    row.el.remove();
    if (words) {
      const pt = openText(prev);
      const was = pt.textContent;
      pt.textContent = was + words;
      // The join is one step of the script's history: written now, so Ctrl+Z takes it back.
      prev.raw = readRow(Object.assign(prev, { dirty: true }));
      prev.dirty = false;
      pt.focus();
      placeCaret(pt, was.length);
      fitHead(prev);
    } else {
      const pt = openText(prev);
      pt.focus();
      placeCaret(pt, pt.textContent.length);
    }
    save();
    return;
  }
  // Delete at the end of a line takes in the line below, as Backspace at its head would: an empty one
  // goes, a dialogue line's words join this one without its name.
  if (e.key === "Delete" && getSelection().isCollapsed && caretOffset(text) === text.textContent.length && i + 1 < rows.length) {
    const next = rows[i + 1], nb = srcBody(next);
    const both = parseRaw(row.raw).kind === "dialogue" && parseRaw(next.raw).kind === "dialogue";
    if (nb === "" || text.textContent === "" || both) {
      e.preventDefault();
      const was = text.textContent;
      if (was === "" && nb !== "") { rows.splice(i, 1); row.el.remove(); placeCaret(openText(next), 0); save(); return; }
      rows.splice(i + 1, 1);
      next.el.remove();
      if (nb !== "") {
        text.textContent = was + nb.slice(headLen(nb));
        row.raw = readRow(Object.assign(row, { dirty: true }));
        row.dirty = false;
        placeCaret(text, was.length);
        fitHead(row);
      }
      save();
      return;
    }
  }
  if (e.key === "Backspace" && text.textContent === "" && rows.length > 1) {
    e.preventDefault();
    rows.splice(i, 1);
    row.el.remove();
    const prev = rows[Math.max(0, i - 1)];
    placeCaret(prev.el.querySelector(".text"), 1e9);
    save();
    return;
  }
  // Alt+↑↓ moves the line, as in Cosense.
  // Home goes to the head of the words first, then to the head of the line (the name).
  if (e.key === "Home" && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const h = headLen(text.textContent), at = caretOffset(text);
    if (h > 0 && at !== h) { e.preventDefault(); placeCaret(text, h); return; }
  }
  if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
    e.preventDefault();
    const j = e.key === "ArrowUp" ? i - 1 : i + 1;
    if (j < 0 || j >= rows.length) return;
    const off = caretOffset(text);
    commitRow(row);
    [rows[i], rows[j]] = [rows[j], rows[i]];
    if (j < i) rows[i].el.before(row.el); else rows[i].el.after(row.el);
    placeCaret(row.el.querySelector(".text"), off);
    save();
    return;
  }
  if ((e.key === "ArrowUp" && i > 0) || (e.key === "ArrowDown" && i < rows.length - 1)) {
    const d = e.key === "ArrowUp" ? -1 : 1;
    // Where the caret stands, read before anything changes. In a line that wraps, ↑ and ↓ move
    // between its own rows first, as the browser does; only from its top or bottom row to the next line.
    const sel = getSelection();
    const cr = sel.rangeCount ? (sel.getRangeAt(0).getClientRects()[0] || null) : null;
    const tb = text.getBoundingClientRect();
    const padTop = t => parseFloat(getComputedStyle(t).paddingTop) || 0;
    if (cr && (d < 0 ? cr.top > tb.top + padTop(text) + 13 : cr.bottom < tb.bottom - 18)) return;
    const was = caretOffset(text);
    const next = rows[i + d];
    e.preventDefault();
    const nt = openText(next);
    // The next line is opened and takes the keyboard first, so its head hangs out to the left and
    // its words are where they are drawn: the caret goes to the same place on the screen, among the
    // words, never into the name or the acting (← goes there).
    const head = headLen(nt.textContent);
    if (!cr) { placeCaret(nt, Math.max(head, Math.min(was, typedLength(nt)))); return; }
    const x = cr.left;
    nt.focus();
    fitHead(next);
    const nb = nt.getBoundingClientRect();
    const y = d < 0 ? nb.bottom - 18 : nb.top + padTop(nt) + 13;
    const words = rangeAt(nt, head, head);
    const wl = words ? (words.getClientRects()[0] || words.getBoundingClientRect()).left : nb.left;
    const cx = Math.max(wl + 1, Math.min(nb.right - 1, x));
    let off = offsetAtPoint(nt, cx, y);
    if (off === null) off = x <= wl + 6 ? head : typedLength(nt);
    placeCaret(nt, Math.max(head, off));
  }
}

function currentText() {
  return rows.map(r => (r.dirty ? readRow(r) : r.raw)).join("\n") + (trailingNewline ? "\n" : "");
}

// Undo works on the whole script: each save remembers the text before it.
// While a row is being typed in, the browser's own undo handles that row.
const undoStack = [];
const redoStack = [];
// The script as it is now, kept as a step to go back to; not twice, when a change is sent again.
function keepStep(step = snapshot()) {
  const top = undoStack[undoStack.length - 1];
  redoStack.length = 0;
  if (top && JSON.stringify(top) === JSON.stringify(step)) return;
  undoStack.push(step);
  if (undoStack.length > 200) undoStack.shift();
}
// Changed so much elsewhere that the two cannot be put together. What was written here is a step to
// go back to; not when another script is about to stand here.
async function overtaken(text) {
  await refresh(true);
  if (entering) { flash(T`「${$("title").textContent}」がほかで書き換えられたため、直前の編集を保存できませんでした`, 8000); return; }
  undoStack.push({ text, tl: snapshot().tl });
  flash(T`台本がほかで大きく書き換えられたため、読み込み直しました。「元に戻す」で、あなたの編集に戻せます。`, 8000);
}
function save(fromHistory) {
  return inTurn(async () => {
    const path = state && state.path, text = rows.map(r => r.raw).join("\n") + (trailingNewline ? "\n" : "");
    if (state && text === state.text) { version = state.version; baseText = text; return; }
    sentText = text;
    if (state && !fromHistory) keepStep();
    const res = await send("PUT", "/api/script", { path, text, base: version });
    if (res.status === 409) return overtaken(text);
    if (!res.ok) throw await refusal(res);
    const v = await saved(res);
    if (path !== state.path) return;
    version = v;
    baseText = text;
    await refresh(false).catch(console.error);   // it is saved all the same
  });
}
// A step of the history: the script's words and the timeline as they were. Undone, both are put
// back: a line taken away comes back with its takes, its gap and its level.
const snapshot = () => ({ text: state.text, tl: JSON.parse(JSON.stringify(TL())) });
// A change made on the timeline, kept as a step to undo, one after another. `now` puts it in what is
// known of the timeline at once; an older answer does not take it back while it is being sent.
let tlQueue = Promise.resolve(), settling = 0;
async function numbering() {
  await saving;
  const { lines, path } = await getJson("/api/state");
  if (path !== state.path) throw new Error("another script is open");
  return row => {
    const i = rows.indexOf(row);
    let at = null;
    lines.forEach((l, k) => { if (l.raw === row.raw && (at === null || Math.abs(k - i) < Math.abs(at - i))) at = k; });
    return at === null ? null : lines[at].dialogue;
  };
}
// `send` is given what finds a line's number in the script as it is by then: lines above it may have
// come or gone, here or by another program, since it was pressed.
function tlEdit(send, now) {
  const tl = now && snapshot().tl;
  if (now) { settling++; now(); timelineKey = ""; paintTimeline(); }
  const done = tlQueue.then(async () => {
    try {
      await saving;
      keepStep(tl ? { text: state.text, tl } : snapshot());
      await send(await numbering());
    } finally { if (now) settling--; }
    await refresh(false);
  });
  tlQueue = done.catch(err => { console.error(err); flash(T`タイムラインの変更を保存できませんでした`); });
  return done;
}
async function stepHistory(from, to, label) {
  // A line being typed is a step of its own.
  for (const r of rows) commitRow(r);
  await tlQueue;
  await saving;
  if (!from.length) { flash(label === "undo" ? T`これ以上は戻せません` : T`やり直せる操作がありません`, 1500); return; }
  const keep = focusedIndex();
  const snap = from.pop();
  to.push(snapshot());
  timelineKey = "";
  if (snap.text === state.text) { await api("PUT", "/api/timeline", snap.tl); await refresh(false); return; }
  const text = snap.text;
  const was = state.text;
  makeRows(text);
  paintRows(true);
  version = state.version;   // from the script as it is now to the one before
  await save(true);
  await api("PUT", "/api/timeline", snap.tl);
  await refresh(false);
  // The caret where the script changed: the first line that differs, at its first different letter.
  const a = was.split("\n"), b = text.split("\n");
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (i >= rows.length) i = Math.min(keep ?? rows.length - 1, rows.length - 1);
  const row = rows[i];
  const was1 = a[i] || "";
  {
    const ob = (parseRaw(was1).kind === "dialogue" ? lstrip(was1) : parseRaw(was1).body) || "", nb = editBody(row);
    let k = 0;
    while (k < ob.length && k < nb.length && ob[k] === nb[k]) k++;
    placeCaret(openText(row), k);
  }
}
// One after another, however fast they are asked for.
let stepping = Promise.resolve();
const inSteps = (...a) => (stepping = stepping.then(() => stepHistory(...a)).catch(console.error));
const undo = () => inSteps(undoStack, redoStack, "undo");
const redo = () => inSteps(redoStack, undoStack, "redo");
$("undo").onmousedown = e => e.preventDefault();
$("redo").onmousedown = e => e.preventDefault();
// In the text the buttons do what the text's own Ctrl+Z / Ctrl+Y do, so they are always there and always mean the same.
$("undo").onclick = () => { if (view === "text") { plain.focus(); document.execCommand("undo"); } else undo(); };
$("redo").onclick = () => { if (view === "text") { plain.focus(); document.execCommand("redo"); } else redo(); };
function historyKey(e, row) {
  const k = e.key.toLowerCase();
  if (!(e.ctrlKey || e.metaKey) || (k !== "z" && k !== "y")) return false;
  // Text mode: the line is typed as it is, and the browser's own undo goes back a key at a time.
  // Rich: the line is drawn again at each key, so the browser has nothing to go back to; what was
  // typed is kept as a step of the script's history and that is undone.
  // Once all that was typed is taken back so (not by hand), the next step back is the script's; so is
  // what was written into the line here (a mark's other half, a word chosen), which the browser cannot take back.
  const forth = k === "y" || e.shiftKey;
  if (row && row.dirty && forth) return false;
  e.preventDefault();
  if (row && row.dirty) {
    const was = readRow(row);
    if (!row.undone || was !== row.raw) {
      document.execCommand("undo");
      if (readRow(row) !== was) return true;
    }
    // Nothing before it either: the line is left as it is, for the browser to redo.
    if (!undoStack.length && state.text.split("\n")[rows.indexOf(row)] === was) return true;
  }
  if (forth) redo(); else undo();
  return true;
}
document.addEventListener("keydown", e => {
  if (!$("view-script").hidden && !e.target.closest("input, textarea, .text, [contenteditable]")) historyKey(e, null);
  if (e.key === "Escape") { stopAll(); hidePop(); $("selbar").hidden = true; }
});

setPaintContext();
paintMarks();

