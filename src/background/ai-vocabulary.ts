import { db } from "@/core/db";
import { toHiragana } from "@/core/kana";
import { canonicalizeLexicalKey } from "@/core/lexical-key";
import type { AiWordCandidate, AnkiWordPresence, DictionaryEntry, WordState } from "@/core/types";
import { entrySpellings, spellingReadings } from "@/dictionary/match";
import { chooseWordState } from "@/vocabulary/decisions";
import { readingKey, scopedReading } from "@/vocabulary/identity";

export interface FamiliarWord extends AiWordCandidate {
  common: boolean;
  knownAt?: number;
}

const normalize = (reading: string) => toHiragana(reading.normalize("NFKC"));

function familiarity(
  word: string, reading: string, unique: boolean,
  states: Map<string, WordState>, card?: AnkiWordPresence,
) {
  const state = chooseWordState([states.get(readingKey(word, reading)), states.get(word)]);
  if (state?.status === "unknown" || state?.status === "ignored") return;
  const onCard = card?.readings?.[reading];
  // An import combines all notes for the spelling. Only individual notes
  // can establish which reading was studied on a multi-reading word.
  if (state && (scopedReading(state.key) || unique || state.knownBaseReading === reading)) {
    if (state.source !== "import" || !card?.readings || unique) return state.status;
  }
  if (onCard === "ignored" || onCard === "unknown") return;
  if (onCard) return onCard;
  if (card && unique && !card.readings) return "anki";
}

export async function familiarVocabulary(
  target: string, targetReading: string, characters: string[],
  stored: WordState[], cards: AnkiWordPresence[],
) {
  const states = new Map(stored.map(s => [s.key, s]));
  const presences = new Map(cards.map(c => [c.key, c]));
  const excluded = new Set([...presences.keys(), ...stored.map(s => scopedReading(s.key)?.key ?? s.key)]);
  const reading = normalize(targetReading);
  const katakana = reading.replace(/[ぁ-ゖ]/gu, c => String.fromCharCode(c.charCodeAt(0) + 96));
  const terms = [...new Set([reading, katakana])];
  const matches = reading ? await db.dictionaryEntries.where("reading").anyOf(terms)
    .or("aliases").anyOf(terms).toArray() : [];
  const soundWords = new Set(matches.flatMap(entrySpellings));
  const targetKey = canonicalizeLexicalKey(target);
  const words = [...excluded].filter(word => canonicalizeLexicalKey(word) !== targetKey &&
    (soundWords.has(word) || characters.some(c => word.includes(c))));

  const familiar: FamiliarWord[] = [];
  const variants = new Map<FamiliarWord, string[]>();
  if (words.length) {
    const entries = await db.dictionaryEntries.where("headword").anyOf(words)
      .or("aliases").anyOf(words).toArray();
    const byWord = new Map<string, DictionaryEntry[]>();
    for (const entry of entries) {
      const spellings = entrySpellings(entry);
      if (spellings.some(s => canonicalizeLexicalKey(s) === targetKey)) {
        for (const spelling of spellings) soundWords.delete(spelling);
        continue;
      }
      for (const word of spellings) {
        if (!excluded.has(word)) continue;
        const group = byWord.get(word) ?? [];
        group.push(entry);
        byWord.set(word, group);
      }
    }
    for (const word of words) {
      const forms = (byWord.get(word) ?? []).flatMap(e => spellingReadings(e, word));
      const unique = new Set(forms.map(f => f.reading)).size === 1;
      for (const form of forms) {
        const status = familiarity(word, form.reading, unique, states, presences.get(word));
        if (!status) continue;
        const candidate: FamiliarWord = {
          word, reading: form.reading, familiarity: status, common: form.common,
          knownAt: states.get(readingKey(word, form.reading))?.knownAt ?? states.get(word)?.knownAt,
          definitions: form.senses.flatMap(s => s.glosses).slice(0, 3),
        };
        familiar.push(candidate);
        if (form.reading === reading) variants.set(candidate, entrySpellings(form));
      }
    }
  }

  const homophones: AiWordCandidate[] = [];
  const seen = new Set<string>();
  familiar.sort((a, b) => Number(b.common) - Number(a.common));
  for (const status of ["known", "learning", "anki"]) {
    for (const item of familiar) {
      if (item.familiarity !== status || item.reading !== reading || !soundWords.has(item.word)) continue;
      const forms = variants.get(item) ?? [];
      if (forms.some(s => seen.has(s))) continue;
      forms.forEach(s => seen.add(s));
      const { word, definitions, familiarity } = item;
      homophones.push({ word, reading, definitions, familiarity });
      if (homophones.length === 2) return { familiar, homophones, excluded };
    }
  }
  return { familiar, homophones, excluded };
}
