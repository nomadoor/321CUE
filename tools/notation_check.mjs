// Reads tests/notation.txt with the page's parser (the parsing part of web/js/base.js) and prints what
// each line is, as JSON. src/script.rs reads the same file and compares: the two must not drift.
import { readFileSync } from "node:fs";
const root = new URL("..", import.meta.url);
const app = readFileSync(new URL("web/js/base.js", root), "utf8");
const part = app.slice(app.indexOf("// ---------- parsing"), app.indexOf("// ---------- theme"));
const { parseRaw, pieces, unesc } = new Function("T", part + "; return { parseRaw, pieces, unesc };")(String.raw);
const marks = ps => ps.flatMap(p => p.t === "range" ? [`range:${p.acting}`, ...marks(p.words)] : p.t === "point" ? [`point:${p.w}`] : p.t === "reading" ? [`reading:${p.base}=${p.y}`] : []);
const said = p => p.t === "text" ? unesc(p.s) : p.t === "reading" ? p.y : p.t === "range" ? p.words.map(said).join("") : "";
const shown = p => p.t === "text" ? unesc(p.s) : p.t === "reading" ? p.base : p.t === "range" ? p.words.map(shown).join("") : "";
const text = readFileSync(new URL("tests/notation.txt", root), "utf8");
const out = text.split("\n").slice(0, -1).map(raw => {
  const l = parseRaw(raw);
  const ps = l.kind === "dialogue" ? pieces(l.body) : [];
  return { kind: l.kind, speaker: l.speaker, acting: l.acting ?? null, body: l.body,
    said: ps.map(said).join("").trim(), shown: ps.map(shown).join("").trim(), marks: marks(ps) };
});
console.log(JSON.stringify(out));
