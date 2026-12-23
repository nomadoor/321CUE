// The words a voice is written with (web/js/person.js): pressed, they stand in their kind's place in
// the description; pressed again, they go. Run by a test in src/persona.rs.
import assert from "node:assert";
import { readFileSync } from "node:fs";
const page = readFileSync(new URL("../web/js/person.js", import.meta.url), "utf8");
const part = page.slice(page.indexOf("const VOICE_WORDS"), page.indexOf("// ^ tools/voice_words_check.mjs"));
const press = new Function(part + "; return pressVoiceWord;")();
const all = (text, ...presses) => presses.reduce((t, p) => press(t, ...p.split(" ")), text);
// In any order pressed, written in the order of their weight.
assert.equal(all("", "質感 澄んだ", "高さ 高い", "性別 女性", "響き 明るい", "年齢 若い"), "若い女性、高い声、明るい響き、澄んだ声");
// One 性別, 年齢 and 高さ; any number of the others.
assert.equal(all("若い女性、高い声", "性別 男性", "高さ 低い", "年齢 子ども"), "少年、低い声");
assert.equal(all("少年", "響き 明るい", "響き 細い", "質感 ハスキー"), "少年、明るい響き、細い響き、ハスキーな声");
// Taken out again, with nothing left over.
assert.equal(all("若い女性、高い声、澄んだ声", "性別 女性", "年齢 若い", "質感 澄んだ", "高さ 高い"), "");
assert.equal(all("若い女性、高い声", "高さ 高い"), "若い女性");
assert.equal(all("若い女性、高い声", "性別 女性"), "若い声、高い声");
// What is written by hand stays.
assert.equal(all("明るく華やかな声。", "高さ 高い"), "明るく華やかな声。高い声");
assert.equal(all("明るく華やかな声。", "高さ 高い", "高さ 高い"), "明るく華やかな声。");
assert.equal(all("ねむそう", "性別 中性的", "年齢 若い"), "ねむそう、中性的な若い声");
