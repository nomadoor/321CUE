
// ---------- the guides, shown again from 設定 ----------
// One over the sample script at the very first start, one on the persona pages when they are first come to.
// Each step asks for one thing, done on the page itself, and goes on when it is done. One that cannot
// be done now is passed over.
// guideHalf: the first of a step's two parts is done.
let guideAt = -1, guideFrom = null, guideRow = null, guideHalf = false, guideChose = false;
const spoken = () => rows.map(r => ({ r, p: parseRaw(readRow(r)) })).filter(x => x.p.kind === "dialogue");
const wordsOf = x => plainWords(x.p.body).trim();
const guideNow = xs => ({
  words: new Set(xs.map(wordsOf)), count: xs.length, written: xs.filter(wordsOf).length,
  who: xs.map(x => x.p.speaker).join("|"), line: xs.map(x => x.p.acting || "").join("|"),
  part: xs.map(x => pieces(x.p.body).filter(q => q.t === "range").map(q => q.acting).join()).join("|"),
  fillers: xs.flatMap(x => pieces(x.p.body)).filter(q => q.t === "point").length,
  gaps: layoutTimeline().map(x => [x.gap, x.at]).join(),
});
const guideDid = what => guideNow(spoken())[what] !== guideFrom[what];
const rewritten = () => spoken().find(x => wordsOf(x) && !guideFrom.words.has(wordsOf(x)));
const guideTakes = (row = guideRow) => { const l = row && lineState(rows.indexOf(row)); return l && l.takes.some(Boolean); };
// The hand has stopped writing.
const rested = () => performance.now() - guideStill > 1500;
const asking = () => selbar.classList.contains("asking") || !$("pop").hidden;
// Clear of the window that opens under what is pressed.
const besideWindow = () => (asking() ? "above" : "below");
const GUIDE = [
  { at: () => $("tl-play"), side: "above", pass: () => !layoutTimeline().some(x => x.url),
    say: () => scene ? T`再生しています。下のタイムラインには、声が話す順に並んでいます。` : T`まず、全部を聴いてみましょう。ここを押してください。`,
    done: () => { if (scene) guideHalf = true; return guideHalf && !scene; } },
  { typed: true, at: () => guideRow.el.querySelector(".text"),
    say: () => rewritten() && !state.auto ? T`声を作りましょう。${state.health.loaded ? "" : T`最初の1回だけ、約2GBをダウンロードします。`}` : T`このセリフを押して、好きな言葉に書きかえてください。`,
    act: () => (rewritten() && !state.auto ? [T`声を作る`, async () => { for (const r of rows) commitRow(r); await saving; await api("POST", "/api/auto", { on: true }); }] : null),
    done: () => { const x = rewritten(); if (x) guideRow = x.r; return x && state.auto; } },
  { at: () => guideRow.el.querySelector(".who"), side: besideWindow,
    say: () => asking() ? T`話す人を選んでください。` : T`話す人を変えてみましょう。名前を押してください。`,
    done: () => !asking() && guideDid("who") },
  { at: () => guideRow.el.querySelector(".lineact"), side: besideWindow,
    say: () => asking() ? T`言い方を選んでください。` : T`セリフ全体の言い方を変えてみましょう。ここを押してください。`,
    done: () => !asking() && guideDid("line") },
  { drag: true, at: () => guideRow.el.querySelector(".text"), side: besideWindow,
    say: () => guideDid("part") ? T`付きました。ほかの場所を押すと、一覧が閉じます。` : asking() ? T`言い方を選んでください。`
      : selbar.hidden ? T`一部だけ変えることもできます。お手本のように、押したまま文字をなぞってください。` : T`上に出た「演技」を押してください。`,
    done: () => selbar.hidden && guideDid("part") },
  { typed: true, at: () => (rows[focusedIndex()] || (asking() && selTarget ? selTarget.row : guideRow)).el.querySelector(".text"), side: besideWindow,
    say: () => asking() ? T`入れたいものを選んでください。` : guideHalf ? T`セリフの終わりに出る「＋」を押すと、ため息や笑いなどのフィラーを入れられます。`
      : spoken().length > guideFrom.count ? T`続きのセリフを書いてください。` : T`行を足しましょう。セリフの終わりで Enter を押してください。`,
    done: () => { if (rested() && spoken().filter(wordsOf).length > guideFrom.written) guideHalf = true; return !asking() && guideDid("fillers"); } },
  // With no voice asked for, a line that came with one is there to be heard.
  { at: () => guideRow.el.querySelector(".side"), align: "right", prep: true, press: ".cell.ready",
    pass: () => { if (!state.auto && !guideTakes()) guideRow = rows.find(guideTakes) || guideRow; return !state.auto && !guideTakes(); },
    say: () => guideTakes() ? T`${state.auto ? T`声ができました。` : ""}数字にカーソルをのせると、その声を聴けます。気に入った数字を押してください。`
      : (lineState(rows.indexOf(guideRow)) || {}).again && !state.health.preparing ? T`声を作れませんでした。「!」を押すと、もう一度試します。`
      : (lineState(rows.indexOf(guideRow)) || {}).error ? T`声を作れませんでした。` : T`声を作っています。`,
    done: () => guideChose },
  { at: () => clipEls.get(`l${guideRow.id}`), side: "above",
    say: () => T`この行の声は、タイムラインではここにあります。左右にドラッグすると、前のセリフとの間を変えられます。`,
    done: () => guideDid("gaps") },
  { at: () => $("export"), align: "right", say: () => T`ガイドはここまでです。できあがった音声は、「書き出し」からファイルに保存できます。新しい声を作るときは、左の「ペルソナ」を開いてください。` },
];
const onPersonas = () => /^#\/(people|person\/)/.test(location.hash);
const hasVoices = () => person && (person.generating > 0 || person.candidates.some(c => c.seed !== person.chosen));
// As it is seen: while others are made in its place, the one put on is not there.
const chosenVoice = () => person && wornBy(person) && $("p-cands").querySelector(".say.on");
const firstLoad = () => (state.health.loaded ? "" : T`最初の1回だけ、約2GBをダウンロードします。`);
// A new persona is made, given a voice, and told where that is changed. What only the reader can
// decide (hand) has no 次へ.
const makes = { at: () => $("p-how").parentElement, till: () => ($("p-error").textContent ? $("p-error") : $("p-how")).parentElement };
// The voices and the lines they speak are seen together: the box stands in the empty column beside
// them, or, where there is none, over the reader's own line, which is not needed yet.
const besideLines = () => $("p-hear").getBoundingClientRect().left - $("view-person").getBoundingClientRect().left > 330;
const picks = { hand: true, till: () => $("p-lines"), near: () => $(besideLines() ? "p-hear" : "p-own"), side: () => (besideLines() ? "left" : "over") };
const VOICE_GUIDE = [
  { at: () => $("tiles").querySelector(".add"), pass: () => location.hash.startsWith("#/person/"),
    say: () => T`ペルソナは、セリフを話す人です。1人作ってみましょう。「新しいペルソナ」を押してください。`,
    go: () => newPerson(), done: () => !$("view-person").hidden },
  { at: () => person && casting(person) && $("p-name"), pass: () => document.activeElement !== $("p-name"),
    say: () => T`名前を付けて、Enter を押してください。`,
    go: () => $("p-name").blur(), done: () => document.activeElement !== $("p-name") },
  { ...makes, press: "#p-how [data-how]", pass: () => hasVoices() || makeError || person && person.error,
    say: () => T`声の作り方は2つあります。どんな声かを文章で書く方法と、録音した声をまねる方法（ボイスクローン）です。どちらかを選んでください。`,
    done: () => guideChose || hasVoices() || $("p-caption").value !== guideFrom.caption },
  { ...makes, hand: true, pass: hasVoices,
    say: () => ($("p-by-audio").inert ? T`性別や年齢、声の高さや響きを書いて、「声を作る」を押してください。たとえば「二十代の女性の声。やや高めで、明るく澄んだ声質。」のように書きます。` : T`録音を入れてください。その人の声で、どんなセリフも話せるようになります。自分の声か、使う許可のある声を使ってください。`) + firstLoad(),
    done: hasVoices },
  { ...picks, at: () => hasVoices() && $("p-cands"), prep: true,
    say: () => { const n = $("p-cands").querySelectorAll(".say").length, order = T`「候補が話すセリフ」を上から順に話します。`; return !n ? T`声を作っています。できた声は、${order}` : n > 1 || person.generating ? T`声ができました。どの声も、${order}聴きくらべて、気に入った声を押してください。` : T`声ができました。押すと、${order}`; },
    done: chosenVoice },
  { ...picks, at: () => (taking || chosenVoice()) && $("p-cands"),
    say: () => T`この声でよければ、「${person.name}の声にする」を押してください。`,
    done: () => !casting(person) && person.voice_url !== guideFrom.voice && $("p-change").offsetParent },
  { at: () => $("p-change"), say: () => T`${person.name}の声が決まりました。あとで変えたくなったら、ここから変えられます。` },
];
let steps = GUIDE;
document.addEventListener("click", e => { const s = steps[guideAt]; if (s && s.press && e.target.closest(s.press)) guideChose = true; }, true);
function paintGuide() {
  const s = steps[guideAt], box = $("guide"), say = s.say(), act = s.act && s.act();
  const now = `${guideAt} ${say}`;
  if (box.dataset.now === now) return;
  box.dataset.now = now;
  box.textContent = "";
  box.append(el("div", "g-say", say));
  if (s.prep) { const p = el("div", "prep"); p.id = "g-prep"; box.appendChild(p); }
  const foot = el("div", "g-foot"), last = guideAt === steps.length - 1;
  const button = (cls, label, fn) => { const b = el("button", cls, label); b.onclick = fn; foot.appendChild(b); };
  foot.append(el("span", "g-n", last ? "" : `${guideAt + 1} / ${steps.length - 1}`));
  if (last) button("btn small main", T`閉じる`, endGuide);
  else {
    button("g-skip", T`ガイドを終える`, endGuide);
    if (!s.hand) button("btn small", T`次へ`, s.go || (() => stepGuide(guideAt + 1)));
    if (act) button("btn small main", act[0], act[1]);
  }
  box.appendChild(foot);
}
const guideFirst = () => (spoken().find(x => !x.p.acting && wordsOf(x)) || spoken()[0] || { r: rows[0] }).r;
function stepGuide(n) {
  while (steps[n].pass && steps[n].pass()) n++;
  guideAt = n;
  guideFrom = steps === GUIDE ? guideNow(spoken()) : { caption: $("p-caption").value, voice: person && person.voice_url };
  guideHalf = guideChose = false;
}
// How letters are chosen, shown on the line itself: a hand goes over a few of them, again and again,
// until the reader's own does.
function showDrag(t) {
  const place = dragAt(t);
  // Hidden only when there is nothing to show: put away and back at each frame, they flicker.
  for (const id of ["guide-hand", "guide-mark"]) if ($(id).hidden !== !place) $(id).hidden = !place;
  if (!place) return;
  const { from, x, seen } = place;
  Object.assign($("guide-mark").style, { left: `${from.left}px`, top: `${from.top}px`, width: `${x - from.left}px`, height: `${from.height}px`, opacity: seen });
  Object.assign($("guide-hand").style, { left: `${x - 3}px`, top: `${from.top + from.height * .55}px`, opacity: seen });
}
function dragAt(t) {
  const N = 5;
  const text = guideAt >= 0 && steps[guideAt].drag && selbar.hidden && !guideDid("part") ? guideRow.el.querySelector(".text") : null;
  if (!text || !text.offsetParent || text.matches(":active")) return null;
  const src = srcBody(guideRow);
  let a = headLen(src);
  while (a + N <= src.length && !canTake(src, a, a + N).acting) a++;
  if (a + N > src.length) return null;
  const letter = k => (text.dataset.rendered ? text.querySelector(`.c[data-k="${k}"]`) : rangeAt(text, k, k + 1));
  const [from, to] = [letter(a), letter(a + N - 1)].map(x => x && x.getBoundingClientRect());
  if (!from || !to || to.top > from.bottom) return null;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const part = (a, b) => Math.max(0, Math.min(1, (t % 3000 - a) / (b - a)));
  // Comes in, goes over the letters, stays a while, and goes out before it starts again.
  return { from, x: from.left + (to.right - from.left) * (still ? 1 : part(500, 1600)), seen: still ? 1 : Math.min(part(0, 250), 1 - part(2650, 3000)) };
}
// Rows are drawn again as takes come in, so the thing told of is found anew at each frame.
let guideText = "", guideStill = 0;
let guideFrame = 0;
function followGuide(t) {
  if (guideAt < 0) return;
  if (steps === GUIDE) {
    guideFrame = requestAnimationFrame(followGuide);
    if (!rows.length) return;
    if (!rows.includes(guideRow)) guideRow = guideFirst();
  } else {
    const box = $("guide"), done = steps[guideAt].done, seen = () => { const e = steps[guideAt].at(); return e && e.offsetParent; };
    if (!box.hidden && done && done()) stepGuide(guideAt + 1);
    // Left for another page: it is told from the start the next time, unless all was done.
    if (guideAt === steps.length - 1 && !seen()) { endGuide(); return; }
    if (!onPersonas()) { if (fromScript && changing === false) endGuide(); else hideGuide(); return; }
    guideFrame = requestAnimationFrame(followGuide);
    // Gone back a page, or the page is not in yet: it goes on from what is there.
    if (box.hidden || !seen()) stepGuide(0);
    box.hidden = $("guide-spot").hidden = !seen();
    if (box.hidden) return;
  }
  // Not in the middle of a word: a step of writing is done once the hand has stopped.
  const text = currentText();
  if (text !== guideText) { guideText = text; guideStill = t; }
  const s = steps[guideAt];
  if (steps === GUIDE && s.done && s.done() && (!s.typed || rested())) stepGuide(guideAt + 1);
  paintGuide();
  showDrag(t);
  // Its name and its place for acting are there to be pressed, though the hand is not on the line.
  const row = steps === GUIDE ? guideRow.el : null;
  document.querySelectorAll(".row.guided").forEach(e => { if (e !== row) e.classList.remove("guided"); });
  if (row) row.classList.add("guided");
  const { at, till, near, side, align } = steps[guideAt], box = $("guide"), spot = $("guide-spot"), on = at();
  let r = on && on.offsetParent ? on.getBoundingClientRect() : null;
  if (r && till) { const q = till().getBoundingClientRect(); r = { left: r.left, top: r.top, right: Math.max(r.right, q.right), bottom: q.bottom }; }
  // While the script is read aloud, all of it is there to be followed.
  spot.classList.toggle("none", !r || !!scene);
  // Another page is open: the words stand in the middle.
  const c = r || { left: innerWidth / 2, right: innerWidth / 2, top: innerHeight / 2, bottom: innerHeight / 2 };
  const pad = r ? 6 : 0;
  Object.assign(spot.style, { left: `${c.left - pad}px`, top: `${c.top - pad}px`, width: `${c.right - c.left + pad * 2}px`, height: `${c.bottom - c.top + pad * 2}px` });
  if ($("g-prep")) paintPrep($("g-prep"), state.health);
  const to = typeof side === "function" ? side() : side, stand = `${guideAt} ${to}`;
  place(box, near ? near().getBoundingClientRect() : c, { side: to, align, gap: near ? 20 : 14 });
  if (box.dataset.stand !== stand) { if (r) for (const e of [till && till(), on]) if (e) e.scrollIntoView({ block: "nearest" }); box.dataset.stand = stand; box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" }); }
}
function hideGuide() {
  guideAt = -1;
  $("guide").hidden = $("guide-spot").hidden = $("guide-hand").hidden = $("guide-mark").hidden = true;
  document.querySelectorAll(".row.guided").forEach(e => e.classList.remove("guided"));
}
function endGuide() {
  hideGuide();
  if (steps === VOICE_GUIDE) voiceGuideDue = false;
  send("PATCH", "/api/settings", { [steps === GUIDE ? "guide" : "guide_voice"]: false });
}
async function startGuide() {
  if (!$("view-settings").hidden) closeSettings();
  await openScript(T`321CUEへようこそ！`, true);
  if (view !== "rich") await setView("rich");
  guideRow = guideFirst();
  runGuide(GUIDE);
}
function runGuide(which) {
  steps = which;
  $("guide").hidden = $("guide-spot").hidden = false;
  stepGuide(0);
  cancelAnimationFrame(guideFrame);
  guideFrame = requestAnimationFrame(followGuide);
}
// The first time on the persona pages. Not over the other guide, unless that has said all it has.
let voiceGuideDue = false;
function offerVoiceGuide() {
  if (!voiceGuideDue || !onPersonas()) return;
  if (guideAt >= 0) { if (steps !== GUIDE || guideAt < GUIDE.length - 1) return; endGuide(); }
  runGuide(VOICE_GUIDE);
}
addEventListener("hashchange", offerVoiceGuide);
$("set-guide").onclick = startGuide;
$("set-guide-voice").onclick = () => { closeSettings(); location.hash = "#/people"; runGuide(VOICE_GUIDE); };
scriptsFirst.then(async () => {
  const c = await loadSettings();
  if (!c) return;
  voiceGuideDue = c.guide_voice;
  if (c.guide) startGuide(); else offerVoiceGuide();
});
