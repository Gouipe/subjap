import { frequencyTerm } from "@/core/frequency-term";
import { toHiragana } from "@/core/kana";
import {
  tokenDictionaryForm,
  type DictionaryEntry,
  type FrequencyRanks,
  type Token,
} from "@/core/types";
import { readingChoices } from "./token-lookup";

export function eligibleNoun(token: Token): boolean {
  return (
    !token.manualReading &&
    !token.lexicalEntry &&
    !token.components &&
    token.partOfSpeech[0] === "名詞" &&
    !token.partOfSpeechDetails?.includes("固有名詞") &&
    token.surface === tokenDictionaryForm(token) &&
    /\p{Script=Han}/u.test(token.surface)
  );
}

type Evidence = { ranks: Record<string, FrequencyRanks>; jpdb?: Record<string, number> };
type RankLookup = (terms: string[], jpdbForm: string) => Promise<Evidence>;

/** A translation may confirm an exact noun sense. It never supplies a reading. */
export async function resolveEnglishReading(
  token: Token,
  entries: DictionaryEntry[],
  english: string,
  lookup: RankLookup,
): Promise<Token> {
  if (!eligibleNoun(token)) return token;
  const current = toHiragana(token.dictionaryReading ?? token.reading);
  const choices = readingChoices(token, entries, current);
  const original = choices.find((c) => c.token.reading === current);
  const exactNoun = (e: DictionaryEntry) =>
    e.headword === token.surface && e.partOfSpeech.some((p) => /^n(?:-|$)/u.test(p));
  if (!original || original.entry.common || !exactNoun(original.entry)) return token;

  // Match a whole, single-word gloss. A second plausible reading vetoes the change.
  const words = new Set(english.toLowerCase().match(/[\p{L}\p{N}]+/gu));
  const matches = choices.filter((c) =>
    c.entry.senses.some((s) =>
      s.glosses.some((g) => /^[a-z]{4,}$/iu.test(g) && words.has(g.toLowerCase())),
    ),
  );
  const winner = matches[0];
  if (matches.length !== 1 || !winner?.entry.common || !exactNoun(winner.entry)) return token;

  const terms = choices.map((c) => frequencyTerm(c.token));
  if (!terms.every((term): term is string => !!term)) return token;
  const { ranks, jpdb } = await lookup(terms, token.surface);
  const reading = winner.token.reading;
  const animeRank = ranks[terms[choices.indexOf(winner)]!]?.anime;
  const jpdbRank = jpdb?.[reading];
  if (!animeRank || animeRank > 5000 || !jpdbRank || jpdbRank > 5000) return token;
  if (choices.some((c, i) => c !== winner && (ranks[terms[i]!]?.anime || jpdb?.[c.token.reading])))
    return token;

  return { ...token, reading, dictionaryReading: reading };
}
