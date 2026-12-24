// Every word the page shows has its English (web/js/en.js), and nothing there is left from words no
// longer shown. Run by a test in src/main.rs. The page's words are T`…` in web/js and the text of
// web/index.html; the server's are the strings of src/*.rs, put in another language by the page.
import { readFileSync, readdirSync } from "node:fs";
const root = new URL("..", import.meta.url);
const read = f => readFileSync(new URL(f, root), "utf8");
const JA = /[ぁ-んァ-ヶ一-龥]/;

// The strings of a source, each {tag, key, line}: {0} {1} … for what is put in, and the strings inside
// those apart.
function strings(src, rust) {
  const out = [];
  const lineOf = i => src.slice(0, i).split("\n").length;
  const cook = s => s.replace(/\\(\r?\n\s*|u\{?([0-9a-f]+)\}?|.)/gi, (_, c, u) => (u ? String.fromCodePoint(parseInt(u, 16)) : c === "n" ? "\n" : c === "t" ? "\t" : /\s/.test(c) ? "" : c));
  // Reads from i to the closing brace of a template's ${ }, or to the end.
  const code = (i, inner) => {
    let depth = 0, before = "";
    for (; i < src.length; i++) {
      const c = src[i], two = src.slice(i, i + 2);
      if (two === "//") { while (i < src.length && src[i] !== "\n") i++; continue; }
      if (two === "/*") { i = src.indexOf("*/", i) + 1; continue; }
      // In Rust ' opens a letter ('"') or names a lifetime.
      if (rust && c === "'") { const m = /^'(\\.[^']*|[^\\])'/u.exec(src.slice(i, i + 12)); if (m) i += m[0].length - 1; continue; }
      if (rust && /^r#*"/.test(src.slice(i, i + 4)) && !/\w/.test(src[i - 1])) { const end = `"${/^r(#*)/.exec(src.slice(i))[1]}`; i = src.indexOf(end, src.indexOf('"', i) + 1) + end.length - 1; continue; }
      if (c === '"' || (!rust && c === "'")) {
        const from = i;
        for (i++; i < src.length && src[i] !== c; i++) if (src[i] === "\\") i++;
        let key = cook(src.slice(from + 1, i)), n = 0;
        if (rust) key = key.replace(/\{\{|\}\}|\{[^{}]*\}/g, m => (m === "{{" ? "{" : m === "}}" ? "}" : `{${n++}}`));
        out.push({ key, line: lineOf(from), from, to: i });
      } else if (!rust && c === "`") {
        const from = i, me = { tag: before === "T" && !/[\w$]/.test(src[from - 2]), key: "", line: lineOf(from), from };
        out.push(me);
        let n = 0;
        for (i++; i < src.length && src[i] !== "`"; i++) {
          if (src[i] === "\\") { me.key += cook(src.slice(i, i + 2)); i++; }
          else if (src.slice(i, i + 2) === "${") { me.key += `{${n++}}`; i = code(i + 2, true); }
          else me.key += src[i];
        }
      } else if (!rust && c === "/" && /[(,=:[!&|?{};>+]|^$/.test(before)) {
        for (let set = false; ++i < src.length && (src[i] !== "/" || set);) { if (src[i] === "\\") i++; else if (src[i] === "[") set = true; else if (src[i] === "]") set = false; }
      } else if (inner && c === "{") depth++;
      else if (inner && c === "}" && !depth--) return i;
      if (/\S/.test(c)) before = c;
    }
    return i;
  };
  code(0);
  return out;
}

const WORDS = {}, SERVER = {}, english = read("web/js/en.js");
new Function("WORDS", "SERVER", english)(WORDS, SERVER);

const wrong = [];
// The page.
const page = new Map();
for (const f of readdirSync(new URL("web/js", root))) {
  if (f === "lang.js" || f === "en.js") continue;
  const src = read(`web/js/${f}`);
  // Written by the page's language in the source itself: the words a voice is described with, and the
  // sample lines, which are what the server has.
  const own = [["const VOICE_WORDS", "function captionWritten"], ["let TRIAL_SETS", "\n];"]].map(([a, b]) => [src.indexOf(a), src.indexOf(b, src.indexOf(a))]);
  for (const s of strings(src)) {
    if (!JA.test(s.key) && !s.tag) continue;
    if (s.tag) page.set(s.key, `web/js/${f}:${s.line}`);
    else if (!own.some(([a, b]) => a >= 0 && s.from > a && s.from < b)) wrong.push(`web/js/${f}:${s.line} is not written as T\`…\`: ${s.key}`);
  }
}
const html = read("web/index.html").replace(/<!--[^]*?-->/g, "");
for (const m of html.matchAll(/ (?:aria-label|title|data-tip|placeholder)="([^"]*)"|>([^<]+)</g)) {
  const key = (m[1] ?? m[2]).replace(/&#10;/g, "\n").trim();
  if (JA.test(key) && key !== "日本語") page.set(key, "web/index.html");
}

// The server: what it can say to the page. Not what is for a terminal or for an agent (mcp.rs), nor
// the names it gives, the voice of the tests and what is said to a model.
const NOT_SAID = [/^偽の声/, /^＃/, "試験", "検索クエリ: ", "検索文書: ", /参照映像/, "音{0}", "無題", "321CUEへようこそ！.txt", "ニナ", "イチ", /^(二十代前半の女性|元気な少年)の声。/, /^こんにちは。今日は/, /^ポート \{0\} は/];
const server = new Map();
for (const f of readdirSync(new URL("src", root))) {
  if (f === "mcp.rs") continue;
  const src = read(`src/${f}`).split(/#\[cfg\(test\)\]\nmod/)[0];
  for (const s of strings(src, true)) {
    if (JA.test(s.key) && !/println!\(\s*$/.test(src.slice(0, s.from)) && !NOT_SAID.some(x => (x.test ? x.test(s.key) : x === s.key))) server.set(s.key, `src/${f}:${s.line}`);
  }
}
// What it says out of its lists: the groups of acting, and the sample lines' (their text stays).
for (const [, name] of JSON.parse(read("presets/irodori_v5.json")).groups) if (JA.test(name)) server.set(name, "presets/irodori_v5.json");
for (const [name, lines] of JSON.parse(read("presets/samples_ja.json"))) for (const k of [name, ...lines.map(l => l[0])]) server.set(k, "presets/samples_ja.json");

for (const [said, words, where] of [[page, WORDS.en, "WORDS"], [server, SERVER.en, "SERVER"]]) {
  for (const [key, at] of said) if (words[key] === undefined) wrong.push(`${at} has no English in ${where}: ${JSON.stringify(key)}`);
  for (const [key, to] of Object.entries(words)) {
    if (!said.has(key)) wrong.push(`${where} has what is not said any more: ${JSON.stringify(key)}`);
    const puts = t => [...new Set(t.match(/\{\d/g))].sort().join();
    if (puts(key) !== puts(to)) wrong.push(`${where} puts in other things than the Japanese: ${JSON.stringify(key)}`);
    if (JA.test(to.replace("[漢字 =よみ]", ""))) wrong.push(`${where} has Japanese in the English: ${JSON.stringify(to)}`);
  }
}
const twice = english.split("\n};").flatMap(part => { const keys = [...part.matchAll(/^("(?:[^"\\]|\\.)*"):/gm)].map(m => m[1]); return keys.filter((k, i) => keys.indexOf(k) !== i); });
for (const key of twice) wrong.push(`web/js/en.js has it twice: ${key}`);
if (wrong.length) { console.error(wrong.join("\n")); process.exit(1); }
