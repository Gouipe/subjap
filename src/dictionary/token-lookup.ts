// ---------------------------------------------------------------------------
// Dictionary lookup candidates for tokenized subtitle words.
// ---------------------------------------------------------------------------

import {
  tokenDictionaryForm,
  tokenLookupTerms,
  type DictionaryEntry,
  type Token,
} from "@/core/types";
import { withChosenReading } from "./cue-readings";
import { toHiragana } from "@/core/kana";
import { isKanaExclamation } from "@/core/frequency";
import {
  dictionaryReadingForToken,
  entryReadings,
  entrySpellings,
  lexicalHead,
  selectDictionaryEntry,
  type DictionaryLookupOptions,
} from "./match";

export type DictionaryLookup = (
  term: string,
  options?: DictionaryLookupOptions,
) =>
  DictionaryEntry | DictionaryEntry[] | null | Promise<DictionaryEntry | DictionaryEntry[] | null>;

/**
 * Return the lookup forms in the order most likely to identify the word.
 *
 * UniDic exposes a natural orthographic form and a stable lexeme identity.
 * Keep both, plus surface/reading fallbacks, so aliases never dictate the
 * form shown in the overlay or written to Anki.
 */
export function getTokenLookupTerms(token: Token): string[] {
  return [...new Set([...tokenLookupTerms(token), token.surface, token.reading].filter(Boolean))];
}

export interface ReadingChoice {
  token: Token;
  entry: DictionaryEntry;
}

export async function lookupTokenDictionaryEntry(
  token: Token,
  localLookup: DictionaryLookup,
  remoteLookup: DictionaryLookup,
): Promise<DictionaryEntry | null> {
  return (await lookupTokenReadings(token, localLookup, remoteLookup)).entry;
}

/** Never project a lemma reading onto an inflected surface or a subpart. */
export function readingChoices(token: Token, entries: DictionaryEntry[], current: string) {
  const form = tokenDictionaryForm(token);
  if (
    !/\p{Script=Han}/u.test(form) ||
    token.surface.replaceAll("\n", "") !== form ||
    token.grammarOnly ||
    (token.components && !token.dictionaryCompound)
  )
    return [];

  const candidates = new Map<string, DictionaryEntry[]>();
  for (const entry of entries) {
    if (!entrySpellings(entry).includes(form)) continue;
    for (const kana of entryReadings(entry)) {
      if (entry.readingSpellings?.[kana] && !entry.readingSpellings[kana].includes(form)) continue;
      const senses = entry.senses.filter(
        (s) =>
          (!s.appliesToKana || s.appliesToKana.includes(kana)) &&
          (!s.appliesToKanji || s.appliesToKanji.includes(form)),
      );
      if (!senses.length) continue;
      const reading = toHiragana(kana);
      const group = candidates.get(reading) ?? [];
      group.push({ ...entry, reading, senses });
      candidates.set(reading, group);
    }
  }

  if (!candidates.has(current) || candidates.size < 2) return [];
  const choices: ReadingChoice[] = [];
  for (const [reading, group] of candidates) {
    const variant = withChosenReading(token, reading);
    const entry = selectDictionaryEntry(group, [form], "orthography", variant);
    if (entry) choices.push({ token: variant, entry });
  }
  return choices;
}

/** Exhaust exact spellings before any reading fallback. Alternatives are
 * confined to the same spelling and never replace the default by frequency. */
export async function lookupTokenReadings(
  token: Token,
  localLookup: DictionaryLookup,
  remoteLookup: DictionaryLookup,
): Promise<{ entry: DictionaryEntry | null; choices: ReadingChoice[] }> {
  if (token.lexicalEntry) return { entry: token.lexicalEntry, choices: [] };
  // A cry is defined by its own spelling only: its lexeme (おっ → 伯父) or
  // reading (ううっ → 植う) would name an unrelated word.
  if (isKanaExclamation(token)) {
    for (const lookup of [localLookup, remoteLookup]) {
      const result = await lookup(token.surface, { mode: "orthography" });
      const entries = result == null ? [] : Array.isArray(result) ? result : [result];
      const entry = selectDictionaryEntry(entries, [token.surface], "orthography", token);
      if (entry) return { entry, choices: [] };
    }
    return { entry: null, choices: [] };
  }

  const head = lexicalHead(token);
  // lookupTerms can contain phonetic fallbacks: these must not compete as
  // spellings against the dictionary form and canonical lexical identity.
  const orthographies = [
    ...new Set(
      [
        token.dictionaryForm ?? token.lemma,
        token.canonicalKey ?? token.lemma,
        token.surface.replace(/\n/gu, ""),
      ].filter(Boolean),
    ),
  ];
  const readingForms = head.dictionaryReading
    ? [head.dictionaryReading, ...orthographies.slice(0, 2)]
    : getTokenLookupTerms(token);
  const readings = [
    ...new Set(readingForms.filter(Boolean).map((term) => toHiragana(term.normalize("NFKC")))),
  ];

  for (const mode of ["orthography", "reading"] as const) {
    const terms = mode === "orthography" ? orthographies : readings;
    for (const lookup of [localLookup, remoteLookup]) {
      const results = await Promise.all(terms.map((term) => lookup(term, { mode })));
      const entries = results.flatMap((result) =>
        result == null ? [] : Array.isArray(result) ? result : [result],
      );
      const entry = selectDictionaryEntry(entries, terms, mode, token);
      if (entry) {
        const current = token.manualReading
          ? token.reading
          : dictionaryReadingForToken(token, entry);
        const choices = mode === "orthography" ? readingChoices(token, entries, current) : [];
        return {
          entry: choices.find((c) => c.token.dictionaryReading === current)?.entry ?? entry,
          choices,
        };
      }
    }
  }

  return { entry: null, choices: [] };
}
