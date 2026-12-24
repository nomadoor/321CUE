
// ---------- the guides, shown again from 設定 ----------
// One over the sample script at the very first start, one on the persona pages when they are first come to.
// Each step asks for one thing, done on the page itself, and goes on when it is done. One that cannot
// be done now is passed over.
let guideAt = -1, guideFrom = null, guideRow = null, guideHeard = false, guideChose = false;
const spoken = () => rows.map(r => ({ r, p: parseRaw(readRow(r)) })).filter(x => x.p.kind === "dialogue");
const wordsOf = x => plainWords(x.p.body).trim();
const guideNow = xs => ({
  words: new Set(xs.map(wordsOf)), count: xs.length, written: xs.filter(wordsOf).length,
  who: xs.map(x => x.p.speaker).join("|"), line: xs.map(x => x.p.acting || "").join("|"),
  part: xs.map(x => pieces(x.p.body).filter(q => q.t === "range").map(q => q.acting).join()).join("|"),
});
const guideDid = what => guideNow(spoken())[what] !== guideFrom[what];
const rewritten = () => spoken().find(x => wordsOf(x) && !guideFrom.words.has(wordsOf(x)));
const guideTakes = () => { const l = guideRow && lineState(rows.indexOf(guideRow)); return l && l.takes.some(Boolean); };
const asking = () => selbar.classList.contains("asking") || !$("pop").hidden;
// Clear of the window that opens under what is pressed.
const besideWindow = () => (asking() ? "above" : "below");
const GUIDE = [
  { at: () => $("tl-play"), side: "above", pass: () => !layoutTimeline().some(x => x.url),
    say: () => scene ? "読みあげています。" : "まず、全部を聴いてみましょう。ここを押してください。",
    done: () => { if (scene) guideHeard = true; return guideHeard && !scene; } },
  { at: () => guideRow.el.querySelector(".side"), align: "right", pass: () => !guideTakes(),
    say: () => "1行だけ聴くこともできます。太い数字に、カーソルをのせてください。",
    done: () => { const on = !scene && current && !audio.paused; if (on) guideHeard = true; return guideHeard && !on; } },
  { typed: true, at: () => guideRow.el.querySelector(".text"),
    say: () => rewritten() && !state.auto ? `声を作りましょう。${state.health.loaded ? "" : "最初の1回だけ、約2GBをダウンロードします。"}` : "このセリフを押して、好きな言葉に書きかえてください。",
    act: () => (rewritten() && !state.auto ? ["声を作る", async () => { for (const r of rows) commitRow(r); await saving; await api("POST", "/api/auto", { on: true }); }] : null),
    done: () => { const x = rewritten(); if (x) guideRow = x.r; return x && state.auto; } },
  { at: () => guideRow.el.querySelector(".who"), side: besideWindow,
    say: () => asking() ? "話す人を選んでください。" : "話す人を変えてみましょう。名前を押してください。",
    done: () => !asking() && guideDid("who") },
  { at: () => guideRow.el.querySelector(".lineact"), side: besideWindow,
    say: () => asking() ? "言い方を選んでください。" : "セリフ全体の言い方を変えてみましょう。ここを押してください。",
    done: () => !asking() && guideDid("line") },
  { drag: true, at: () => guideRow.el.querySelector(".text"), side: besideWindow,
    say: () => guideDid("part") ? "付きました。ほかの場所を押すと、一覧が閉じます。" : asking() ? "言い方を選んでください。"
      : selbar.hidden ? "一部だけ変えることもできます。お手本のように、押したまま文字をなぞってください。" : "上に出た「演技」を押してください。",
    done: () => selbar.hidden && guideDid("part") },
  { typed: true, at: () => (rows[focusedIndex()] || guideRow).el.querySelector(".text"),
    say: () => spoken().length > guideFrom.count ? "続きのセリフを書いてください。" : "行を足しましょう。セリフの終わりで Enter を押してください。",
    done: () => spoken().filter(wordsOf).length > guideFrom.written },
  { at: () => guideRow.el.querySelector(".side"), align: "right", prep: true, pass: () => !state.auto && !guideTakes(),
    say: () => guideTakes() ? "声ができました。聴きくらべて、気に入った数字を押してください。"
      : (lineState(rows.indexOf(guideRow)) || {}).error ? "声を作れませんでした。" : "声を作っています。",
    done: () => guideChose },
  { at: () => $("export"), align: "right", say: () => "これで、ひととおりです。音声にするときは、ここから書き出します。新しい声は、左の「ペルソナ」で作れます。録音した声をまねることもできます。" },
];
const onPersonas = () => /^#\/(people|person\/)/.test(location.hash);
const voiced = () => state && state.personas.find(p => p.voice_url);
const byAudio = () => !$("p-by-audio").inert;
// Each of these stands on what the one before opened, so 次へ does what is asked for (go).
const VOICE_GUIDE = [
  { at: () => voiced() && $("tiles").querySelector(`[data-name="${CSS.escape(voiced().name)}"]`),
    pass: () => location.hash.startsWith("#/person/") || !voiced(),
    say: () => `ペルソナは、セリフを話す人です。${voiced().name}を押してください。`,
    go: () => { location.hash = personPage(voiced().name); }, done: () => !$("view-person").hidden },
  { at: () => $("p-change"), pass: () => person && casting(person),
    say: () => `${person.name}の声は、別の声に変えられます。ここを押してください。`,
    go: () => $("p-change").click(), done: () => casting(person) },
  { at: () => $("p-how").parentElement,
    say: () => `声の作り方は2つあります。どんな声かを文章で書く方法と、録音した声をまねる方法（ボイスクローン）です。${guideFrom.audio ? "" : "「音声から作る」を押してください。"}`,
    go: () => (guideFrom.audio ? stepGuide(guideAt + 1) : $("p-how").querySelector("[data-how=audio]").click()), done: () => !guideFrom.audio && byAudio() },
  { at: () => $("p-how").parentElement,
    say: () => "ここに録音を入れると、その人の声で、どんなセリフも話せるようになります。自分の声か、使う許可のある声を入れてください。",
    done: () => person.candidates.length > guideFrom.made },
  { at: () => $("p-cands"), till: () => $("p-take"),
    say: () => `できた声は、ここに並びます。選んで「${person.name}の声にする」を押すまで、${person.voice_url ? "いまの声は変わりません" : "声は決まりません"}。` },
];
let steps = GUIDE;
document.addEventListener("click", e => { if (steps[guideAt] && steps[guideAt].prep && e.target.closest(".cell.ready")) guideChose = true; }, true);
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
  if (last) button("btn small main", "閉じる", endGuide);
  else {
    button("g-skip", "ガイドを終える", endGuide);
    button("btn small", "次へ", s.go || (() => stepGuide(guideAt + 1)));
    if (act) button("btn small main", act[0], act[1]);
  }
  box.appendChild(foot);
}
const guideFirst = () => (spoken().find(x => !x.p.acting && wordsOf(x)) || spoken()[0] || { r: rows[0] }).r;
function stepGuide(n) {
  while (steps[n].pass && steps[n].pass()) n++;
  guideAt = n;
  guideFrom = steps === GUIDE ? guideNow(spoken()) : { made: person ? person.candidates.length : 0, audio: byAudio() };
  guideHeard = guideChose = false;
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
    const seen = () => { const e = steps[guideAt].at(); return e && e.offsetParent; };
    // The voice is chosen, or the page left with all said: that was it.
    if (guideAt === steps.length - 1 && !seen()) { endGuide(); return; }
    // Left for another page: it is told from the start the next time.
    if (!onPersonas()) { hideGuide(); return; }
    guideFrame = requestAnimationFrame(followGuide);
    // Gone back a page, or the page is not in yet.
    if (!seen()) stepGuide(0);
    // Not over a persona being named.
    $("guide").hidden = $("guide-spot").hidden = !seen() || document.activeElement === $("p-name");
    if ($("guide").hidden) return;
  }
  // Not in the middle of a word: a step of writing is done once the hand has stopped.
  const text = currentText();
  if (text !== guideText) { guideText = text; guideStill = t; }
  const s = steps[guideAt];
  if (s.done && s.done() && (!s.typed || t - guideStill > 1500)) stepGuide(guideAt + 1);
  paintGuide();
  showDrag(t);
  // Its name and its place for acting are there to be pressed, though the hand is not on the line.
  const row = steps === GUIDE ? guideRow.el : null;
  document.querySelectorAll(".row.guided").forEach(e => { if (e !== row) e.classList.remove("guided"); });
  if (row) row.classList.add("guided");
  const { at, till, side, align } = steps[guideAt], box = $("guide"), spot = $("guide-spot"), on = at();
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
  place(box, c, { side: to, align, gap: 14 });
  if (box.dataset.stand !== stand) { if (r) on.scrollIntoView({ block: "nearest" }); box.dataset.stand = stand; box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" }); }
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
  await openScript("321CUEへようこそ！", true);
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
