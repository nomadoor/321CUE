// What a pasted script becomes (castLines in web/js/line.js). Run by `cargo test`.
import { readFileSync } from "node:fs";
import { deepEqual } from "node:assert/strict";
const app = readFileSync(new URL("../web/js/line.js", import.meta.url), "utf8");
const part = app.slice(app.indexOf("const CAST = "), app.indexOf("const castByPersona"));
const castLines = new Function(part + "; return castLines;")();
const is = (from, to) => deepEqual(castLines(from, who => who === "ニナ"), to);
is(["ニナ「おはよう」", "", "　イチ「うん」", "二人は窓を見る。", "イチ「ね」"], ["@ニナ おはよう", "", "@イチ うん", "二人は窓を見る。", "@イチ ね"]);
is(["ニナ：おはよう", "ニナ: 「はい」", "ニナ（小声で）「ねえ」"], ["@ニナ おはよう", "@ニナ はい", "@ニナ(小声で) ねえ"]);
is(["ニナ「はい」「どうぞ」", "ニナ「「うん」だって」"], ["@ニナ 「はい」「どうぞ」", "@ニナ 「うん」だって"]);
is(["太郎「やあ」", "花子「やあ」"], ["@太郎 やあ", "@花子 やあ"]);
// Nobody speaking: left as they are.
for (const l of [["私は思った「まずい」", "それで帰った。"], ["注：ここは静かに", "場所：駅"], ["12:30 起床", "12:45 朝食"], ["https://a.b/c", "https://a.b/d"], ["「おはよう」", "@ニナ もう「朝」", "# 場面：朝", "// メモ「」"], ["太郎「やあ」"],
  ["", "私は思った「まずい」", " "], ["／／メモ「あ」", "／／メモ「い」"], ["＞注：静かに", "＞注：ゆっくり"], ["C:\\a\\b.txt", "C:\\a\\c.txt"]]) is(l, l);
