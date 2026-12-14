// Rebuild public/expressions/ and the synchronous prefix index from JMdict.
//
// The default « Courant » pack holds only a few dozen idioms such as
// 空気を読む: SubJap ships the full dictionary's noun + particle + verb
// expressions so that every installation recognizes them in subtitles,
// plus the adverbs and conjunctions ending in は (先ずは, 何時かは).
// Entries keep the DictionaryEntry shape built by convertJmdictWord().

import { readFile, mkdir, writeFile } from "node:fs/promises";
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

async function archive() {
  if (process.argv[2]) return readFile(process.argv[2]);
  const response = await fetch(JMDICT_URL);
  if (!response.ok) throw new Error(`JMdict HTTP ${response.status}: ${response.statusText}`);
  return Buffer.from(await response.arrayBuffer());
}
const files = parseTar(gunzipSync(await archive()));
const json = [...files].find(([name]) => name.endsWith(".json"))?.[1];
if (!json) throw new Error("No JSON file in the JMdict archive");
const { words } = JSON.parse(json.toString("utf8"));

// State keys must be unique across the full dictionary, including entries
// omitted by competes(). A kana form can belong to another head (なんで).
const formCounts = new Map();
const readingCounts = new Map();
for (const word of words) {
  for (const form of new Set([...(word.kanji ?? []), ...word.kana].map(({ text }) => text))) {
    formCounts.set(form, (formCounts.get(form) ?? 0) + 1);
  }
  for (const { text } of word.kana) {
    if (/^[おご]/u.test(text)) readingCounts.set(text, (readingCounts.get(text) ?? 0) + 1);
  }
}

// Keep only families that actually compete with a UniDic prefix + verb.
// One unrestricted, unambiguous reading makes every emitted spelling safe
// to pair with it, including variants UniDic already treats as a single noun.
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

// Retain divergent analyses, not every dictionary spelling. The runtime
// checks the actual segmentation and context again. Exclude restricted
// pairs before flattening JMdict senses into DictionaryEntry.
// These reformulation markers begin with a quotation particle. Only admit
// the reviewed readings: ってゆーか, for example, is kana-only in JMdict.
const reformulations = new Map([["2122590", "っていうか"], ["2206220", "というか"]]);
const alternatives = [];
function competes(word, pos, forms) {
  const senses = word.sense.filter(s => !s.misc.some(tag => OUTDATED.has(tag)));
  if (!senses.length || senses.some(s => !s.appliesToKana.includes("*") ||
      !s.appliesToKanji.includes("*")) || word.kana.some(k => !k.appliesToKanji.includes("*"))) return false;
  // Reviewed fixed expressions whose first unit alone cannot predict the POS:
  // どうでも良い (exp + adj-ix) and いくら何でも (exp starting with a noun).
  if (reformulations.has(word.id)) return true;
  if (word.id === "2083140" || word.id === "2056860") return true;
  const tags = senses.flatMap(s => s.misc);
  const formula = pos.includes("exp") || pos.includes("int");
  const modifier = pos.some(p => ["adj-pn", "adv", "conj", "adj-i"].includes(p));
  if (!modifier && !formula) return false;
  return forms.some(form => {
    if (form.length < 3) return false;
    const units = tokenizer.tokenize(form);
    if (units.length < 2) return false;
    const first = units[0].partOfSpeech;
    const last = units.at(-1);
    if (modifier && ["副詞", "代名詞"].includes(first) &&
        (pos.includes("adj-pn") || tags.includes("uk") || !word.kanji.length)) return true;
    if (pos.includes("adj-i") && units.filter(t => t.partOfSpeech === "動詞").length >= 2) return true;
    return formula && (first === "接頭辞" ||
      (first === "動詞" && last.partOfSpeech === "助動詞" && (!word.kanji.length || pos.includes("int"))) ||
      last.partOfSpeech === "接尾辞" || last.conjugationForm?.startsWith("命令形") ||
      tags.some(t => ["pol", "hum"].includes(t)) ||
      (first === "助詞" && units[1].partOfSpeech === "助詞" && last.partOfSpeech === "助動詞"));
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
  const marker = reformulations.get(word.id);
  const candidate = marker ? { ...word, kana: word.kana.filter(k => k.text === marker) } : word;
  if (marker && !candidate.kana.length) throw new Error("Missing JMdict reading " + marker);
  const alternative = competes(candidate, partOfSpeech, [...kanjiForms, ...candidate.kana.map(k => k.text)]);
  if (!verbalExpression && !waAdverb && !prefix && !alternative) continue;
  const senses = word.sense
    .filter((sense) => !(sense.misc ?? []).some((tag) => OUTDATED.has(tag)))
    .map((sense) => ({
      glosses: (sense.gloss ?? []).map((gloss) => (typeof gloss === "string" ? gloss : gloss.text)).filter(Boolean),
      tags: [...(sense.tags ?? []), ...(sense.misc ?? [])],
    }))
    .filter((sense) => sense.glosses.length > 0);
  if (senses.length === 0) continue;

  const kanji = (word.kanji ?? []).map((form) => form.text);
  const readings = candidate.kana.map((form) => form.text);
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
  if (alternative) {
    const active = word.sense.filter(s => !s.misc.some(t => OUTDATED.has(t)));
    const stateAliases = formCounts.get(headword) === 1
      ? [...new Set([...kanji, ...readings])].filter(form => form !== headword && formCounts.get(form) === 1)
      : [];
    alternatives.push({
      ...entry,
      ...(stateAliases.length ? { stateAliases } : {}),
      partOfSpeech: [...new Set(active.flatMap(s => s.partOfSpeech))],
    });
  }
  if (prefix) prefixes.push(entry);
  if (verbalExpression || waAdverb) entries.push(entry);
}

await writeFile(resolve("src/dictionary/jmdict-alternatives.json"),
  JSON.stringify({ version: JMDICT_VERSION, entries: alternatives }) + "\n");
console.log("Lexical alternatives", alternatives.length);
await writeFile(PREFIX_PATH, `${JSON.stringify({ version: JMDICT_VERSION, entries: prefixes }, null, 2)}\n`);
console.log(`Wrote ${prefixes.length} prefix families to ${PREFIX_PATH}`);
await mkdir(dirname(OUTPUT_PATH), { recursive: true });
await writeFile(OUTPUT_PATH, `${JSON.stringify({ version: JMDICT_VERSION, entries })}\n`, "utf8");
console.log(`Wrote ${entries.length} expressions to ${OUTPUT_PATH}`);
