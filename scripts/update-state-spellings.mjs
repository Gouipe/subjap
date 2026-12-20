// Recover dictionary spellings used by imports and vocabulary triage.
import { readFile, writeFile } from "node:fs/promises";
import { tokenizer } from "./unidic.mjs";

const hiragana = text => text.replace(/[ァ-ヶ]/gu,
  c => String.fromCharCode(c.charCodeAt(0) - 96));
const forms = new Map();
for (const file of ["jpdb-v2.2-top10000.tsv", "jiten-anime-top20000.tsv"]) {
  const data = await readFile(new URL("../public/frequency/" + file, import.meta.url), "utf8");
  for (const line of data.split(/\r?\n/)) {
    const [form, , reading] = line.split("\t");
    if (!reading) continue;
    if (!forms.has(form)) forms.set(form, new Set());
    forms.get(form).add(hiragana(reading));
  }
}

const groups = new Map();
for (const [form, readings] of forms) {
  if (readings.size !== 1) continue;
  const [word, extra] = tokenizer.tokenize(form);
  if (extra || word?.orthographicBaseForm !== form || word.lexeme === form) continue;
  if (!/^(名詞|代名詞|動詞|形容詞|形状詞|副詞)$/u.test(word.partOfSpeech)) continue;
  if (!word.lexeme || /[-*]/u.test(word.lexeme)) continue;
  // Allow kana in place of kanji, never substitute a different kanji (懸かる).
  const kanji = form.match(/\p{Script=Han}/gu);
  if (kanji ? !new RegExp(kanji.join(".*"), "u").test(word.lexeme)
            : hiragana(form) !== hiragana(word.lexeme)) continue;
  const reading = hiragana(word.phonologicalBaseForm ?? "");
  if (!readings.has(reading)) continue;
  const id = [word.lexeme, reading, word.partOfSpeech].join("/");
  if (!groups.has(id)) groups.set(id, []);
  groups.get(id).push(form);
}
await writeFile(new URL("../src/core/state-spellings.json", import.meta.url),
  JSON.stringify(Object.fromEntries([...groups].sort()), null, 2) + "\n");
