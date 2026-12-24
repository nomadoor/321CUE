"use strict";
// ---------- the page's language ----------
// Every word the page shows is written where it is used, in Japanese, as T`…`. en.js has the same in
// English, by the Japanese, and what the server says in a list of its own (SERVER): the server knows
// nothing of the page's language. tools/words_check.mjs finds what is not there.
const WORDS = {}, SERVER = {};
// Kept in this browser, and put on the page before it is drawn (theme.js).
const LANG = document.documentElement.lang;
// {0} is what is put in; {0 line|lines} the number with its word, one or more.
const putIn = (to, v) => to.replace(/\{(\d)(?: ([^|}]*)\|([^}]*))?\}/g, (_, k, one, more) => (more === undefined ? v[k] : `${v[k]} ${String(v[k]) === "1" ? one : more}`));
function T(s, ...v) {
  const to = (WORDS[LANG] || {})[s.reduce((a, b, k) => `${a}{${k - 1}}${b}`)];
  return to === undefined ? String.raw({ raw: s }, ...v) : putIn(to, v);
}
// What the server says, whole or with something in it. What stands in 「」 is a name and stays; the
// rest may be words of the server's too, as are those after a colon.
let serverForms = null;
function told(s) {
  const words = SERVER[LANG];
  if (!words || !s) return s;
  // Its own words only: a group may be called constructor.
  if (Object.hasOwn(words, s)) return words[s];
  // More than one thing said, each on its line.
  if (s.includes("\n")) return s.split("\n").map(told).join("\n");
  serverForms ||= Object.keys(words).filter(k => k.includes("{0}")).sort((a, b) => b.length - a.length)
    .map(k => [new RegExp(`^${k.split(/\{\d\}/).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("([^]*?)")}$`), words[k], [...k.matchAll(/(.?)\{\d\}/g)].map(m => m[1] === "「")]);
  for (const [form, to, names] of serverForms) {
    const m = form.exec(s);
    if (m) return putIn(to, m.slice(1).map((x, k) => (names[k] ? x : told(x))));
  }
  const k = s.indexOf(": ");
  if (k >= 0) return told(s.slice(0, k)) + ": " + told(s.slice(k + 2));
  return s;
}
const said = async res => told(await res.text());
// The page as it is written (index.html), before anything is drawn on it.
function sayPage() {
  if (!WORDS[LANG]) return;
  const say = s => s.replace(/\S(?:[^]*\S)?/, x => WORDS[LANG][x] ?? x);
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) texts.currentNode.data = say(texts.currentNode.data);
  for (const name of ["aria-label", "title", "data-tip", "placeholder"]) for (const e of document.querySelectorAll(`[${name}]`)) e.setAttribute(name, say(e.getAttribute(name)));
}
