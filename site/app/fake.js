// 321CUE's own page runs here without its server: what the page asks for is answered in this file.
// The voices were made beforehand with Irodori-TTS (voices.js); a line that has none says so.
"use strict";
const FIG = (window.frameElement && frameElement.dataset.fig) || "write";
document.documentElement.dataset.fig = FIG;
localStorage.setItem("cue.theme", "dark");
if (FIG === "voice") history.replaceState(null, "", `#/person/${encodeURIComponent(CASTING.name)}`);
else if (!location.hash) location.hash = "#/";
{
  const SCENE = "# 通話中\n@ニナ(眠そうに、ゆっくり) (あくび)ふわあ……ごめん、いま寝てた。\n@イチ(呆れて) 知ってる。寝息、聞こえてたし。\n@ニナ(慌てて) えっ、うそ。いつから？\n";
  const START = {
    write: SCENE,
    acting: "@ニナ もういい、勝手にして。でも、ちゃんと帰ってきてね。\n",
    filler: "@ニナ(ゆっくり) ごめん、いま寝てた。\n",
    voice: "",
    timeline: SCENE + "@ニナ ていうか、起こしてよ。\n",
  }[FIG];
  const NAME = "通話中";
  const NONE = "このページの見本には、この声がありません。アプリでは、どのセリフも声になります";
  // A space between the marks and the words changes nothing in the voice, nor does a 。 chosen with them.
  const bare = raw => raw.replace(/[\s　]+/g, "").replace(/。(\]\([^)]*\))/g, "$1。");
  const BY = Object.fromEntries(Object.entries(VOICES).map(([k, v]) => [bare(k), v]));
  const why = raw => /\(あくび\)/.test(raw) ? "あくびのあとに「ふわあ……」と文字でも書くと、声になります" : NONE;
  const voicesOf = raw => BY[bare(raw)] || null;
  const COLOR = { ニナ: 0, イチ: 1 };
  const people = ["ニナ", "イチ"].map(name =>
    ({ name, has_voice: true, voice_url: "", image_url: "", color: COLOR[name], voice_caption: "", refused: null, changed: "" }));
  // The one a voice is made for: only the voices made beforehand are here, whatever else is written.
  let cast, tried;
  const own = `/api/personas/${encodeURIComponent(CASTING.name)}`, clip = (seed, k) => `voices/5${seed % 10}${k}.mp3`;
  const casting = () => ({ name: CASTING.name, voice_caption: "", sample: CASTING.sample, voice_url: null, chosen: null, voice_file: null, voice_seconds: null, candidates: [], drawn_from: null, drawn_model: null,
    generating: 0, making: [], error: null, model: CASTING.model, cast_model: CASTING.model, image: null, image_url: null, color: 6, params: {}, free: [], changed: null, used: [] });
  const persons = () => FIG === "voice" ? [{ ...people[0], name: cast.name, has_voice: !!cast.voice_url, voice_url: cast.voice_url, color: cast.color }] : people;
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
    cast = casting(); tried = new Set();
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
      health: { software: "speech.cpp", ok: true, model: "", detail: "", preparing: false, models: [CASTING.model], loaded: "", switchable: true, by_model: { [CASTING.model]: { inputs: { reference: true, voice_caption: true }, params: [] } }, inputs: {}, params: [], groups: [] },
      takes_per_line: 4, personas: persons(), lines_waiting: 0, lines_generating: busy, auto, always_manual: false, can_pick: false,
      acting: { acting: Object.fromEntries(ACTING.known.map(c => [c.label, c])), sound: Object.fromEntries(ACTING.sound.items.map(c => [c.label, c])) },
      acting_status: "", video: null, timeline: tl,
    };
  }
  const line = i => tl.lines[i] ||= {};
  const NOT_HERE = "このページの見本では使えません";
  const no = why => new Response(why, { status: 501 });
  const said = (seed, words) => { const k = TRIAL_SETS.find(s => s[1][0][1] === CASTING.sample)[1].findIndex(l => l[1] === words); return k < 0 ? null : clip(seed ?? cast.chosen, k + 1); };
  const answers = {
    "GET /api/state": state,
    "GET /api/scripts": () => ({ root: "C:/台本", current: `${NAME}.txt`, scripts: [`${NAME}.txt`, "雨宿り.txt", "ラジオ/第1回.txt", "ラジオ/第2回.txt"], changed: {}, dirs: ["ラジオ"], order: {}, recent: [] }),
    "GET /api/settings": () => ({ guide: false, nsfw: false, auto, always_manual: null, samples: [], backend: { kind: "speech", models: [] }, personas: "", root: "" }),
    "GET /api/acting": (_, q) => {
      const all = ACTING[q.get("want")], w = q.get("q");
      return w ? { groups: all.groups, items: all.items.filter(c => c.label.includes(w)) } : all;
    },
    "PUT /api/script": b => {
      const was = spokenRaws(), old = tl.lines, picks = chosen;
      text = b.text; version++; chosen = {};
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
    },
    "POST /api/generate": b => { (b.raw ? [b.raw] : spokenRaws()).forEach(make); setTimeout(tell); return {}; },
    "POST /api/auto": b => { auto = b.on; if (auto) spokenRaws().forEach(make); setTimeout(tell); return {}; },
    "POST /api/adopt": b => { chosen[b.dialogue] = b.take; setTimeout(tell); return {}; },
    "POST /api/gap": b => { line(b.dialogue).gap = b.gap; setTimeout(tell); return {}; },
    "POST /api/pin": b => { line(b.dialogue).at = b.at; setTimeout(tell); return {}; },
    "POST /api/linegain": b => { line(b.dialogue).gain = b.gain; setTimeout(tell); return {}; },
    "POST /api/lane": ({ key, ...l }) => { tl.lanes[key] = l; setTimeout(tell); return {}; },
    "PUT /api/timeline": b => { tl = structuredClone(b); setTimeout(tell); return {}; },
    "POST /api/focus": () => ({}),
    [`GET ${own}`]: () => cast,
    [`PATCH ${own}`]: b => { Object.assign(cast, b); return {}; },
    [`POST ${own}/candidates`]: () => {
      if (!cast.voice_caption.trim()) return no("声の特徴を入力してください");
      if (cast.voice_caption.trim() !== CASTING.caption || cast.candidates.length) return no("このページの見本では、ほかの声は作れません");
      const mine = cast;
      Object.assign(cast, { making: [0, 1, 2, 3], generating: 4, candidates: [], drawn_from: CASTING.caption, drawn_model: CASTING.model });
      setTimeout(tell);
      CASTING.seeds.forEach((seed, k) => setTimeout(() => {
        if (cast !== mine) return;
        cast.making = cast.making.filter(x => x !== k);
        cast.generating--;
        cast.candidates.push({ seed, url: clip(seed, 0), held: false, file: null, model: CASTING.model });
        tell();
      }, 1500 + k * 120));
      return {};
    },
    [`POST ${own}/trials`]: b => ({ have: b.lines.map(l => { const u = said(b.seed, l[1]); return tried.has(u) ? u : null; }) }),
    [`POST ${own}/try`]: b => { const url = said(b.seed, b.text); if (!url) return no(NOT_HERE); tried.add(url); return { url }; },
    [`POST ${own}/hold`]: b => { cast.candidates.find(c => c.seed === b.seed).held = b.on; return {}; },
    [`POST ${own}/fix`]: b => { Object.assign(cast, { chosen: b.seed, voice_url: clip(b.seed, 0) }); setTimeout(tell); return {}; },
  };
  const realFetch = window.fetch.bind(window);
  window.fetch = async (url, o = {}) => {
    if (typeof url !== "string" || !url.startsWith("/api/")) return realFetch(url, o);
    const [path, q] = url.split("?"), f = answers[`${o.method || "GET"} ${path}`];
    if (!f) return new Response(NOT_HERE, { status: 501 });
    const a = f(o.body ? JSON.parse(o.body) : {}, new URLSearchParams(q));
    // Copied, as an answer over the wire is.
    return a instanceof Response ? a : new Response(JSON.stringify(a), { status: 200 });
  };
  window.EventSource = class { constructor() { events.add(this); setTimeout(() => this.onopen && this.onopen({})); } close() { events.delete(this); } addEventListener() {} };
  window.CUE = { reset, voicesOf, showing: () => false };
  // Only the script's own screen is here: the ways out of it say so instead.
  addEventListener("click", e => {
    if (!e.target.closest("a, #to-settings, #export, #new-script, #new-folder, #scripts, #title-edit, #search-ico, #tv-empty, .redo, #p-own-swap") && !/(のページを開く|のペルソナを作る)$/.test((e.target.closest(".pk-free") || {}).textContent)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    flash(NOT_HERE);
  }, true);
  addEventListener("contextmenu", e => { if (e.target.closest("#side")) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  // The wheel scrolls the page this stands in, not the timeline.
  addEventListener("wheel", e => { if (!e.ctrlKey && e.target.closest("#timeline")) e.stopImmediatePropagation(); }, true);
}
