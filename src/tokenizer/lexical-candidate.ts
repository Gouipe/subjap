import { toHiragana } from "@/core/kana";
import { tokenDictionaryForm, type DictionaryEntry, type Token } from "@/core/types";
import prefixes from "@/dictionary/jmdict-prefixes.json";

// Only unrestricted, unique readings survive generation. Keep the written
// form in the key: a matching pronunciation alone never licenses a merge.
const byForm = new Map<string, DictionaryEntry>();
for (const entry of prefixes.entries) {
  for (const form of [...entry.spellings, entry.reading]) {
    byForm.set(`${form}\t${entry.reading}`, entry);
  }
}

interface LexicalCandidate {
  start: number;
  end: number;
  reason: "noun-alias" | "prefixed-stem" | "detached-particle";
  token: Token;
  particle?: Token;
}

/** Before verb grouping, try an attested nominal expression in place of
 * the original morphemes [start, end). No match leaves them untouched. */
export function lexicalCandidateAt(tokens: readonly Token[], start: number): LexicalCandidate | null {
  const first = tokens[start];
  if (!first || !/^[おご御]/u.test(first.surface)) return null;
  const noun = first.partOfSpeech[0] === "名詞";
  let parts = [first];
  let reason: LexicalCandidate["reason"] = "noun-alias";

  if (!noun) {
    const verb = tokens[start + 1];
    if (
      first.partOfSpeech[0] !== "接頭辞" ||
      !/^[おご]$/u.test(first.reading) ||
      verb?.partOfSpeech[0] !== "動詞"
    ) return null;
    if (verb.conjugationForm?.startsWith("連用形")) {
      reason = "prefixed-stem";
      parts = [first, verb];
    } else if (
      verb.conjugationForm === "命令形" &&
      verb.surface.endsWith("よ") &&
      verb.reading.endsWith("よ")
    ) {
      reason = "detached-particle";
      const stem = verb.surface.slice(0, -1);
      parts = [
        first,
        {
          ...verb,
          surface: stem,
          reading: verb.reading.slice(0, -1),
          lookupTerms: [tokenDictionaryForm(verb), verb.lemma, stem],
          conjugationForm: "連用形-一般",
        },
      ];
    } else return null;
  }

  const surface = parts.map((part) => part.surface).join("");
  const reading = toHiragana(parts.map((part) => part.reading).join(""));
  const entry = byForm.get(`${surface}\t${reading}`);
  if (!entry) return null;

  const end = start + parts.length;
  const next = tokens[end];
  if (reason === "prefixed-stem" && next) {
    // Keep inflections and productive honorific verbs (お決まりになる).
    // An explicitly honorific noun can itself introduce に + なる or なさい.
    if (next.partOfSpeech[0] === "助動詞" && !["です", "だ"].includes(tokenDictionaryForm(next))) {
      return null;
    }
    const verbal =
      next.partOfSpeech[0] === "動詞" ||
      (next.surface === "に" && tokens[end + 1]?.partOfSpeech[0] === "動詞");
    if (verbal && !entry.senses.some((sense) => sense.tags?.includes("hon"))) return null;
  }

  const token: Token = {
    surface,
    dictionaryForm: surface,
    canonicalKey: entry.headword,
    lemma: entry.headword,
    lookupTerms: [...new Set([surface, entry.headword, ...(entry.spellings ?? [])])],
    reading,
    dictionaryReading: reading,
    partOfSpeech: ["名詞"],
    ...(!noun ? { components: parts, dictionaryCompound: true } : {}),
  };
  const candidate: LexicalCandidate = { start, end, reason, token };
  if (reason === "detached-particle") {
    candidate.particle = {
      surface: "よ",
      lemma: "よ",
      reading: "よ",
      partOfSpeech: ["助詞"],
      partOfSpeechDetails: ["終助詞"],
    };
  }
  return candidate;
}
