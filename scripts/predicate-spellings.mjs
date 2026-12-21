import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { JMDICT_PACKS, parseTar } from "@/dictionary/jmdict";
import { toLinderaToken } from "@/tokenizer/convert";
import { tokenizer } from "./unidic.mjs";

// Use full JMdict even for installations with the common pack. A missing
// homophone in a smaller pack is not evidence that a reading is unique.
const file = decodeURIComponent(JMDICT_PACKS[1].url.split("/").at(-1));
const bytes = gunzipSync(readFileSync("node_modules/.cache/subjap/" + file));
const files = parseTar(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const json = [...files.keys()].find(name => name.endsWith(".json"));
const { words } = JSON.parse(new TextDecoder().decode(files.get(json)));
const seen = new Set(), ambiguous = new Set();
for (const { kanji, kana } of words) {
  for (const { text } of [...kanji, ...kana]) {
    if (seen.has(text)) ambiguous.add(text);
    seen.add(text);
  }
}

function analyze(form, reading, pos) {
  const tokens = tokenizer.tokenize(form);
  if (tokens.length !== 1) return;
  const token = toLinderaToken(tokens[0]);
  if (token.dictionaryForm === form && token.dictionaryReading === reading &&
      token.partOfSpeech[0] === pos) return token.canonicalKey;
}

const groups = [];
for (const { kanji, kana, sense } of words) {
  if (!kanji.length || kana.length !== 1) continue;
  const reading = kana[0].text;
  if (!/^[ぁ-ゖ]+$/u.test(reading) || ambiguous.has(reading) ||
      kana[0].appliesToKanji.some(k => k !== "*") ||
      sense.some(s => s.appliesToKanji.some(k => k !== "*"))) continue;
  const tags = sense.flatMap(s => s.partOfSpeech);
  const pos = tags.includes("adj-i") ? "形容詞" :
    tags.some(tag => /^v[15]/.test(tag)) ? "動詞" : null;
  if (!pos) continue;
  const key = analyze(reading, reading, pos);
  if (!key || (key !== reading && !kanji.some(k => k.text === key))) continue;
  const forms = kanji.map(k => k.text).filter(form =>
    !ambiguous.has(form) && analyze(form, reading, pos) === key);
  if (forms.length && (key === reading || forms.includes(key))) groups.push([reading, ...forms]);
}
console.log(groups.length);
writeFileSync("src/dictionary/predicate-spellings.json", "[\n" + groups.map(g => JSON.stringify(g)).join(",\n") + "\n]\n");
