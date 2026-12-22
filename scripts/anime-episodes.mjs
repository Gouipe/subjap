import { tokenizer } from "./unidic.mjs";
import { toLinderaToken } from "@/tokenizer/convert";
import { frequencyTerm } from "@/core/frequency-term";
import { toHiragana } from "@/core/kana";

// Retain both the UniDic lemma reading and the lookup key generated in playback.
export function episodeCounts(data) {
  const counts = new Map();
  for (const cue of data.toString("utf8").split(/\r?\n[ \t]*\r?\n/)) {
    const lines = cue.split(/\r?\n/);
    const time = lines.findIndex(line => line.includes("-->"));
    if (time < 0) continue;
    const text = lines.slice(time + 1).join(" ").normalize("NFKC")
      .replace(/<[^>]*>|\{[^}]*\}|\([^()]*\)|【[^】]*】/gu, " ").trim();
    if (!/[ぁ-んァ-ン一-龯]/u.test(text) || /[♪♫]/u.test(text)) continue;
    for (const t of tokenizer.tokenize(text)) {
      if (!t.lexeme || !t.reading || !t.partOfSpeech || /^(補助記号|記号|空白)$/.test(t.partOfSpeech)) continue;
      const key = observation(t);
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
}

const keys = new Map();
function observation(t) {
  if (keys.has(t.wordId)) return keys.get(t.wordId);
  const token = toLinderaToken(t);
  const lemma = token.canonicalKey.normalize("NFKC").trim();
  const reading = toHiragana(t.reading);
  if (!lemma || !reading || /[\t\r\n*]/u.test(lemma + reading)) return;
  const term = frequencyTerm(token);
  const key = [lemma, reading, t.partOfSpeech, term ?? "", token.dictionaryReading].join("\t");
  keys.set(t.wordId, key);
  return key;
}
