// 321CUE's own page runs here without its server: what the page asks for is answered in this file.
// The voices were made beforehand with Irodori-TTS (voices.js); a line that has none says so.
"use strict";
const FIG = (window.frameElement && frameElement.dataset.fig) || "write";
document.documentElement.dataset.fig = FIG;
localStorage.setItem("cue.theme", "dark");
localStorage.setItem("cue-view", "rich");   // kept for all the figures at once: one left in text is not the others' view
// In the language of the page this stands in (build.py puts it on <html>). The acting and the sounds
// have their English names there; the lines and their voices are the same.
const L = (ja, en) => (document.documentElement.lang === "en" ? en : ja);
const named = ja => L(ja, ([...ACTING.known, ...ACTING.sound.items].find(c => c.label === ja) || { en: ja }).en);
const inNames = text => text.replace(/\(([^)]+)\)/g, (_, w) => `(${named(w)})`);
if (!location.hash) location.hash = "#/";
{
  const NAME = { text: L("終電", "Last train"), agent: L("鍵がない", "The lost key") }[FIG] || L("通話中", "On the phone");
  const SCENE = `# ${NAME}\n@ニナ(眠そうに、ゆっくり) (あくび)ふわあ……ごめん、いま寝てた。\n@イチ(呆れて) 知ってる。寝息、聞こえてたし。\n@ニナ(慌てて) えっ、うそ。いつから？\n`;
  const START = inNames({
    write: SCENE,
    acting: "@ニナ もういい、勝手にして。でも、ちゃんと帰ってきてね。\n",
    filler: "@ニナ(ゆっくり) ごめん、いま寝てた。\n",
    timeline: SCENE + "@ニナ ていうか、起こしてよ。\n",
    text: `# ${NAME}\n@ニナ(慌てて) 待って、乗ります！\n@イチ(冷静に) もう出たよ。今のが最後。\n@ニナ (深いため息)うそでしょ。[どうやって帰ろう](泣きそうに)。\n@イチ(優しく) 歩く？　三駅だけど。\n@ニナ じゃあ、歩こっか。\n`,
    agent: `# ${NAME}\n@イチ(焦って) ごめん、鍵なくした。\n@ニナ(呆れて) また？　今月、三回目だよ。\n@イチ(申し訳なさそうに) ちゃんと、ポケットに入れたはずなんだけど。\n`,
  }[FIG]);
  const NONE = L("このページの見本には、この声がありません。アプリでは、どのセリフも声になります", "This demo has no voice for this line. In the app, every line gets one");
  // A space between the marks and the words changes nothing in the voice, nor does a 。 chosen with them.
  const bare = raw => raw.replace(/[\s　]+/g, "").replace(/。(\]\([^)]*\))/g, "$1。");
  const BY = Object.fromEntries(Object.entries(VOICES).map(([k, v]) => [bare(inNames(k)), v]));
  const why = raw => raw.includes(inNames("(あくび)")) ? L("あくびのあとに「ふわあ……」と文字でも書くと、声になります", "Write “ふわあ……” after the yawn, and this line gets its voice") : NONE;
  const voicesOf = raw => BY[bare(raw)] || null;
  const COLOR = { ニナ: 0, イチ: 1 };
  const people = ["ニナ", "イチ"].map(name =>
    ({ name, has_voice: true, voice_url: "", image_url: "", color: COLOR[name], voice_caption: "", refused: null, changed: "" }));
  let text, version = 0, auto = true, tl, made, chosen, told = false;
  const spokenRaws = () => text.split("\n").filter(l => /^[@＠]/.test(l));
  const events = new Set();
  const tell = () => { for (const e of events) if (e.onmessage) e.onmessage({ data: "" }); };
  // The takes of a line come one after another, quicker than they are really made.
  function make(raw) {
    raw = raw.trim();
    if (raw in made || !voicesOf(raw)) return;
    made[raw] = 0;
    const mine = made;
    const next = () => { if (made !== mine) return; made[raw]++; tell(); if (made[raw] < 4) setTimeout(next, 200); };
    setTimeout(next, 500);
  }
  function reset() {
    text = START; made = {}; chosen = {}; version++;
    tl = { lines: spokenRaws().map((_, i) => ({ gap: i ? 0.35 : null })), sounds: [], lanes: {} };
    for (const l of spokenRaws()) made[l.trim()] = 4;
  }
  reset();
  function state() {
    let n = -1;
    const lines = text.replace(/\n$/, "").split("\n").map(raw => {
      const p = parseRaw(raw), talk = p.kind === "dialogue", words = talk && plainWords(p.body).replace(/[()（）]/g, "");
      const o = { kind: p.kind, speaker: p.speaker, body: p.body, raw, acting: p.acting || null, dialogue: talk ? ++n : null, key: null, takes: [], old_takes: [], generating: 0, adopted: null, stale: false, error: null, failed: 0, failure: null, sent: null, base: null, gap: null, at: null };
      if (!talk) return o;
      const e = tl.lines[n] || {};
      o.gap = e.gap ?? null; o.at = e.at ?? null;
      o.takes = [null, null, null, null];
      if (!words) return o;
      const v = voicesOf(raw), k = raw.trim();
      if (!v) { o.error = why(raw); return o; }
      o.key = k;
      const done = made[k] || 0;
      o.takes = v.map((t, i) => i < done ? { id: t.f, url: `voices/${t.f}.mp3`, seconds: t.s } : null);
      o.generating = k in made ? 4 - done : 0;
      o.adopted = v.some(t => t.f === chosen[n]) ? chosen[n] : null;
      return o;
    });
    const busy = lines.filter(l => l.generating).length;
    return {
      path: `C:/台本/${NAME}.txt`, version: String(version), text, lines, queued: 0, running: busy,
      health: { software: "speech.cpp", ok: true, model: "", detail: "", preparing: false, models: [], loaded: "", switchable: true, by_model: {}, inputs: {}, params: [], groups: [] },
      takes_per_line: 4, personas: people, lines_waiting: 0, lines_generating: busy, auto, always_manual: false, can_pick: false,
      acting: { acting: Object.fromEntries(ACTING.known.map(c => [named(c.label), c])), sound: Object.fromEntries(ACTING.sound.items.map(c => [named(c.label), c])) },
      acting_status: "", video: null, timeline: tl,
    };
  }
  const line = i => tl.lines[i] ||= {};
  function write(words) {
    const was = spokenRaws(), old = tl.lines, picks = chosen;
    text = words; version++; chosen = {};
    // A line keeps its place on the timeline and its take: found by its whole, else by its place.
    const now = spokenRaws();
    tl.lines = now.map((l, i) => {
      const k = was.indexOf(l), from = k >= 0 ? k : now.length === was.length ? i : -1;
      if (from >= 0 && picks[from]) chosen[i] = picks[from];
      return { ...(from >= 0 ? old[from] : { gap: i ? 0.35 : null }) };
    });
    for (const l of now) {
      if (auto) make(l);
      if (!voicesOf(l) && !was.includes(l) && plainWords(parseRaw(l).body) && !told && !CUE.showing()) { told = true; setTimeout(() => flash(why(l), 5000), 300); }
    }
    setTimeout(tell);
    return { version: String(version), lost: [] };
  }
  const NOT_HERE = L("このページの見本では使えません", "Not available in this demo");
  const answers = {
    "GET /api/state": state,
    "GET /api/scripts": () => ({ root: "C:/台本", current: `${NAME}.txt`, scripts: [`${NAME}.txt`, "雨宿り.txt", "ラジオ/第1回.txt", "ラジオ/第2回.txt"], changed: {}, dirs: ["ラジオ"], order: {}, recent: [] }),
    "GET /api/settings": () => ({ guide: false, nsfw: false, auto, always_manual: null, samples: [], backend: { kind: "speech", models: [] }, personas: "", root: "" }),
    "GET /api/acting": (_, q) => {
      const all = ACTING[q.get("want")], w = q.get("q");
      return w ? { groups: all.groups, items: all.items.filter(c => named(c.label).includes(w)) } : all;
    },
    "PUT /api/script": b => write(b.text),
    "POST /api/generate": b => { (b.raw ? [b.raw] : spokenRaws()).forEach(make); setTimeout(tell); return {}; },
    "POST /api/auto": b => { auto = b.on; if (auto) spokenRaws().forEach(make); setTimeout(tell); return {}; },
    "POST /api/adopt": b => { chosen[b.dialogue] = b.take; setTimeout(tell); return {}; },
    "POST /api/gap": b => { line(b.dialogue).gap = b.gap; setTimeout(tell); return {}; },
    "POST /api/pin": b => { line(b.dialogue).at = b.at; setTimeout(tell); return {}; },
    "POST /api/linegain": b => { line(b.dialogue).gain = b.gain; setTimeout(tell); return {}; },
    "POST /api/lane": ({ key, ...l }) => { tl.lanes[key] = l; setTimeout(tell); return {}; },
    "PUT /api/timeline": b => { tl = structuredClone(b); setTimeout(tell); return {}; },
    "POST /api/focus": () => ({}),
  };
  const realFetch = window.fetch.bind(window);
  window.fetch = async (url, o = {}) => {
    if (typeof url !== "string" || !url.startsWith("/api/")) return realFetch(url, o);
    const [path, q] = url.split("?"), f = answers[`${o.method || "GET"} ${path}`];
    if (!f) return new Response(NOT_HERE, { status: 501 });
    // Copied, as an answer over the wire is.
    return new Response(JSON.stringify(f(o.body ? JSON.parse(o.body) : {}, new URLSearchParams(q))), { status: 200 });
  };
  window.EventSource = class { constructor() { events.add(this); setTimeout(() => this.onopen && this.onopen({})); } close() { events.delete(this); } addEventListener() {} };
  window.CUE = {
    reset, voicesOf, showing: () => false,
    // Lines written by an agent, over MCP: the page hears of them as of any change it did not make.
    agent: (lines, from) => { const all = text.trimEnd().split("\n"); all.splice(from ?? all.length, lines.length, ...lines.map(inNames)); write(all.join("\n") + "\n"); return lines.map(inNames); },
  };
  // Only the script's own screen is here: the ways out of it say so instead.
  addEventListener("click", e => {
    if (!e.target.closest("a, #to-settings, #export, #new-script, #new-folder, #scripts, #title-edit, #search-ico, #tv-empty, .redo") && !/(のページを開く|のペルソナを作る|'s page)$|^Create the persona /.test((e.target.closest(".pk-free") || {}).textContent)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    flash(NOT_HERE);
  }, true);
  addEventListener("contextmenu", e => { if (e.target.closest("#side")) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  // The wheel scrolls the page this stands in, not the timeline.
  addEventListener("wheel", e => { if (!e.ctrlKey && e.target.closest("#timeline")) e.stopImmediatePropagation(); }, true);
}
