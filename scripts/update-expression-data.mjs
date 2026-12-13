// Rebuild public/expressions/ and the synchronous prefix index from JMdict.
//
// The default « Courant » pack holds only a few dozen idioms such as
// 空気を読む: SubJap ships the full dictionary's noun + particle + verb
// expressions so that every installation recognizes them in subtitles,
// plus the adverbs and conjunctions ending in は (先ずは, 何時かは).
// Entries keep the DictionaryEntry shape built by convertJmdictWord().

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import { tokenizer } from "./unidic.mjs";

const JMDICT_VERSION = "3.6.2+20260817122448";
const version = encodeURIComponent(JMDICT_VERSION);
const JMDICT_URL = `https://github.com/scriptin/jmdict-simplified/releases/download/${version}/jmdict-eng-${version}.json.tgz`;
const OUTPUT_PATH = resolve("public/expressions/jmdict-expressions.json");
const PREFIX_PATH = resolve("src/dictionary/jmdict-prefixes.json");

// Noun + を/が/に/で/と/へ + verb in its dictionary form (u-row ending).
const EXPRESSION_SPELLING =
  /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー々]+[をがにでとへ][\p{Script=Han}\p{Script=Hiragana}々]*[うくぐすつぬぶむる]$/u;
const OUTDATED = new Set(["arch", "obs", "obsc"]);

function parseTar(buffer) {
  const files = new Map();
  for (let offset = 0; offset + 512 <= buffer.length;) {
    const name = buffer.toString("utf8", offset, offset + 100).replace(/\0.*$/su, "").trim();
    if (!name) break;
    const size = Number.parseInt(buffer.toString("utf8", offset + 124, offset + 136).replace(/\0.*$/su, "").trim(), 8);
    const type = String.fromCharCode(buffer[offset + 156]);
    const start = offset + 512;
    if (type === "0" || type === "\0") files.set(name, buffer.subarray(start, start + size));
    offset = start + Math.ceil(size / 512) * 512;
  }
  return files;
}

const response = await fetch(JMDICT_URL);
if (!response.ok) throw new Error(`JMdict HTTP ${response.status}: ${response.statusText}`);
const files = parseTar(gunzipSync(Buffer.from(await response.arrayBuffer())));
const json = [...files].find(([name]) => name.endsWith(".json"))?.[1];
if (!json) throw new Error("No JSON file in the JMdict archive");
const { words } = JSON.parse(json.toString("utf8"));

// Keep only families that actually compete with a UniDic prefix + verb.
// One unrestricted, unambiguous reading makes every emitted spelling safe
// to pair with it, including variants UniDic already treats as a single noun.
const readingCounts = new Map();
for (const word of words) {
  for (const { text } of word.kana) {
    if (/^[おご]/u.test(text)) readingCounts.set(text, (readingCounts.get(text) ?? 0) + 1);
  }
}

function isPrefixCandidate(word, spellings) {
  const [kana] = word.kana;
  if (word.kana.length !== 1 || readingCounts.get(kana.text) !== 1 ||
      !kana.appliesToKanji.includes("*") || !spellings.length) return false;
  const senses = word.sense.filter((sense) =>
    !sense.misc.some((tag) => OUTDATED.has(tag)) && sense.gloss.length > 0);
  if (senses.some((sense) =>
    !sense.appliesToKanji.includes("*") || !sense.appliesToKana.includes("*"))) return false;
  if (!["n", "exp"].every((pos) => senses.some((sense) => sense.partOfSpeech.includes(pos)))) {
    return false;
  }
  return [...spellings, kana.text].some((text) => {
    const [prefix, verb, extra] = tokenizer.tokenize(text);
    return !extra && prefix?.partOfSpeech === "接頭辞" && /^[おご御]$/u.test(prefix.surface) &&
      verb?.partOfSpeech === "動詞" &&
      verb.conjugationForm.startsWith("連用形");
  });
}

const prefixes = [];
const entries = [];
for (const word of words) {
  const partOfSpeech = [...new Set(word.sense.flatMap((sense) => sense.partOfSpeech ?? []))];
  const kanjiForms = (word.kanji ?? []).map((form) => form.text);
  const verbalExpression =
    partOfSpeech.includes("exp") &&
    partOfSpeech.some((pos) => /^v[15krsz]/u.test(pos)) &&
    kanjiForms.some((text) => EXPRESSION_SPELLING.test(text));
  // Adverbs split before は (実は, 先ずは): src/tokenizer/split-words.ts.
  const waAdverb =
    partOfSpeech.some((pos) => pos === "adv" || pos === "conj") &&
    kanjiForms.some((text) => text.length > 1 && text.endsWith("は"));
  const prefix = partOfSpeech.includes("n") && partOfSpeech.includes("exp") &&
    isPrefixCandidate(word, kanjiForms);
  if (!verbalExpression && !waAdverb && !prefix) continue;
  const senses = word.sense
    .filter((sense) => !(sense.misc ?? []).some((tag) => OUTDATED.has(tag)))
    .map((sense) => ({
      glosses: (sense.gloss ?? []).map((gloss) => (typeof gloss === "string" ? gloss : gloss.text)).filter(Boolean),
      tags: [...(sense.tags ?? []), ...(sense.misc ?? [])],
    }))
    .filter((sense) => sense.glosses.length > 0);
  if (senses.length === 0) continue;

  const kanji = (word.kanji ?? []).map((form) => form.text);
  const readings = word.kana.map((form) => form.text);
  const headword = kanji[0] ?? readings[0];
  const reading = readings[0] ?? headword;
  const aliases = [...new Set([...kanji, ...readings])].filter((form) => form !== headword && form !== reading);
  const entry = {
    headword,
    reading,
    spellings: kanji,
    readings,
    ...(aliases.length > 0 ? { aliases } : undefined),
    partOfSpeech,
    senses: senses.map(({ glosses, tags }) => (tags.length > 0 ? { glosses, tags } : { glosses })),
    common: [...(word.kanji ?? []), ...word.kana].some((form) => form.common),
  };
  if (prefix) prefixes.push(entry);
  if (verbalExpression || waAdverb) entries.push(entry);
}

await writeFile(PREFIX_PATH, `${JSON.stringify({ version: JMDICT_VERSION, entries: prefixes }, null, 2)}\n`);
console.log(`Wrote ${prefixes.length} prefix families to ${PREFIX_PATH}`);
await mkdir(dirname(OUTPUT_PATH), { recursive: true });
await writeFile(OUTPUT_PATH, `${JSON.stringify({ version: JMDICT_VERSION, entries })}\n`, "utf8");
console.log(`Wrote ${entries.length} expressions to ${OUTPUT_PATH}`);
