import { readFileSync } from "node:fs";
import { tokenizer } from "./unidic.mjs";
import { addAnimeTitle, parseVideoFrequencyList, rankAnimeLexemes } from "@/dictionary/frequency";

// Jiten ranks whole spellings. Only entries spanning multiple UniDic units
// are eligible. JMdict can confirm the kana spelling of a fixed expression.
function jitenExpressions() {
  const ranks = new Map();
  const read = path => readFileSync(path, "utf8");
  for (const line of read("public/frequency/jiten-anime-top20000.tsv").trim().split(/\r?\n/)) {
    const [form, rank, reading] = line.split("\t");
    if (tokenizer.tokenize(form).length < 2) continue;
    const key = [form, reading].join("\t");
    if (!ranks.has(key)) ranks.set(key, rank);
  }
  const variants = new Map();
  for (const path of ["src/dictionary/jmdict-alternatives.json", "public/expressions/jmdict-expressions.json"]) {
    for (const entry of JSON.parse(read(path)).entries) {
      for (const kana of entry.readings ?? [entry.reading]) {
        const prior = variants.get(kana);
        variants.set(kana, prior === undefined || prior === entry.headword ? entry.headword : null);
      }
    }
  }
  for (const [kana, headword] of variants) {
    if (!headword) continue;
    const exact = [headword, kana].join("\t");
    const kanaRank = ranks.get([kana, kana].join("\t"));
    if (kanaRank && !ranks.has(exact) && tokenizer.tokenize(headword).length > 1) {
      ranks.set(exact, kanaRank);
    }
  }
  return [...ranks].map(([key, rank]) => ["[Jiten]", rank, key].join("\t"));
}

export class AnimeCorpus {
  scores = new Map();
  aliases = new Map();
  total = 0;

  add(observations) {
    const title = new Map();
    for (const [observation, count] of observations) {
      const [lemma, reading, pos, form, lookup, , , base] = observation.split("\t");
      // Apply playback's default reading correction (e.g. 私) at count time.
      // Other pronunciations like なん still count under the lexeme なに.
      const canonical = form && base === reading ? lookup : reading;
      const key = [lemma, canonical, pos].join("\t");
      title.set(key, (title.get(key) ?? 0) + count);
      this.total += count;
      if (!form) continue;
      const term = [form, lookup, lemma, pos].join("\t");
      const previous = this.aliases.get(term);
      this.aliases.set(term, previous === undefined || previous === key ? key : null);
    }
    addAnimeTitle(this.scores, title);
  }

  rows() {
    const rows = rankAnimeLexemes(this.scores, 20000);
    if (this.scores.size < 20000 || rows.length < 18000) throw new Error("Insufficient anime corpus");
    const { ranks } = parseVideoFrequencyList(rows.join("\n"), "anime");
    for (const term of [...this.aliases.keys()].sort()) {
      const key = this.aliases.get(term);
      if (!key) continue; // Conflicting analyses, never guess from pronunciation.
      const [, reading, lemma, pos] = term.split("\t");
      if (key === [lemma, reading, pos].join("\t")) continue;
      const rank = ranks.get(key);
      if (rank) rows.push(["[alias]", rank, term].join("\t"));
    }
    return rows.concat(jitenExpressions());
  }
}
