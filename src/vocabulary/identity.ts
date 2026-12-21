import { tokenCanonicalKey, tokenDictionaryForm, tokenDictionaryReading } from "@/core/token";
import type { Token } from "@/core/types";
import { toHiragana } from "@/core/kana";

/**
 * UniDic groups several かかる verbs under 掛かる. Keep the explicit spellings
 * of JMdict 1193110, 1249300 and 1609500 separate. Even within 1207590,
 * 懸かる does not establish knowledge of the duration sense of 掛かる.
 */
export function tokenVocabularyKey(token: Token): string {
  if (isReformulation(token)) return reformulationKeys[0];
  const lemma = tokenCanonicalKey(token);
  const form = tokenDictionaryForm(token);
  if (lemma === "掛かる" && /^(?:架かる|係る|罹る|懸かる|懸る)$/u.test(form)) return form;
  return lemma;
}

// JMdict 2122590 explicitly refers to 2206220 with the same single sense.
// Share only their reviewed spellings, keeping the local head for cards and ranks.
const reformulationKeys = ["と言うか", "というか", "って言うか", "っていうか"] as const;
function isReformulation(token: Token): boolean {
  const head = token.lexicalEntry?.headword;
  return head === "と言うか" || head === "って言うか";
}

/** Lexical identities allowed to share a persisted known/unknown state. */
export function tokenStateLookupTerms(token: Token): string[] {
  if (isReformulation(token)) return [...reformulationKeys];
  const key = tokenVocabularyKey(token);
  const terms = new Set([key, tokenDictionaryForm(token)].filter(Boolean));
  const entry = token.lexicalEntry;
  if (entry?.stateAliases && entry.headword === key && !token.grammarOnly) {
    // Only the attested spelling on screen, never a component or a phonetic guess.
    const displayed = token.surface.replaceAll("\n", "");
    const surface = token.components?.some((t) => t.surface === " ")
      ? displayed.replaceAll(" ", "")
      : displayed;
    if (entry.stateAliases.includes(surface)) terms.add(surface);
  }
  return [...terms];
}

// Only a confirmed choice of readings authorizes splitting a new decision.
// Historical spelling-only decisions are still candidates for every reading.
const separator = "\u001f";

export function readingKey(key: string, reading: string): string {
  return key + separator + toHiragana(reading);
}

export function scopedReading(key: string) {
  const split = key.lastIndexOf(separator);
  return split > 0 ? { key: key.slice(0, split), reading: key.slice(split + 1) } : undefined;
}

export function vocabularyIdentity(token: Token) {
  const key = tokenVocabularyKey(token);
  const reading = tokenDictionaryReading(token);
  const pos = token.partOfSpeech[0];
  return { key, reading, pos, scoped: reading ? readingKey(key, reading) : undefined };
}
