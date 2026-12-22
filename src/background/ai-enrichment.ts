import { familiarVocabulary, type FamiliarWord } from "./ai-vocabulary";
import { db } from "@/core/db";
import { canonicalizeLexicalKey } from "@/core/lexical-key";
import type { FrequencyEntry } from "@/dictionary/frequency";
import type {
  AiWordCandidate,
  AiWordFamiliarity,
  DictionaryEntry,
} from "@/core/types";

const MAX_CANDIDATES_PER_KANJI = 10;
/** Below this many familiar words, a kanji's shortlist is filled with frequent words. */
const MIN_FAMILIAR_CANDIDATES = 3;
/** Only words this common are offered to a learner who has not marked them. */
const MAX_FREQUENT_RANK = 5000;

function extractKanji(text: string): string[] {
  return [...new Set(text.match(/\p{Script=Han}/gu) ?? [])];
}

async function lookupDictionaryEntry(term: string): Promise<DictionaryEntry | null> {
  const byHeadword = await db.dictionaryEntries.where("headword").equals(term).first();
  if (byHeadword) return byHeadword;
  const byAlias = await db.dictionaryEntries.where("aliases").equals(term).first();
  return byAlias ?? null;
}

function familiarityRank(familiarity: AiWordFamiliarity): number {
  if (familiarity === "known") return 0;
  if (familiarity === "learning") return 1;
  if (familiarity === "anki") return 2;
  return 3;
}

async function buildFrequentCandidates(
  character: string,
  targetKey: string,
  frequentWords: FrequencyEntry[],
  excluded: Set<string>,
  limit: number,
): Promise<AiWordCandidate[]> {
  const candidates: AiWordCandidate[] = [];
  for (const { key, rank } of frequentWords) {
    if (candidates.length >= limit) break;
    if (!key.includes(character) || excluded.has(key)) continue;
    if (canonicalizeLexicalKey(key) === targetKey) continue;
    const entry = await lookupDictionaryEntry(key);
    if (!entry) continue;
    // Usually written in kana (事, 出来る, 居る): a poor example of the kanji.
    if (entry.senses[0]?.tags?.includes("uk")) continue;
    candidates.push({
      word: key,
      reading: entry.reading,
      definitions: entry.senses.flatMap((sense) => sense.glosses).slice(0, 3),
      familiarity: "frequent",
      frequencyRank: rank,
    });
  }
  return candidates;
}

async function buildCandidatesForKanji(
  character: string,
  targetKey: string,
  familiarWords: FamiliarWord[],
  frequentWords: FrequencyEntry[],
  excluded: Set<string>,
): Promise<AiWordCandidate[]> {
  const matching = familiarWords.filter(
    ({ word }) => word.includes(character) && canonicalizeLexicalKey(word) !== targetKey,
  );
  const resolved = await Promise.all(
    matching.map(async (familiar) => {
      const rank = (await db.frequencyEntries.get(familiar.word))?.rank;
      return {
        familiar,
        common: familiar.common,
        candidate: {
          word: familiar.word,
          reading: familiar.reading,
          definitions: familiar.definitions,
          familiarity: familiar.familiarity,
          ...(rank == null ? undefined : { frequencyRank: rank }),
        } satisfies AiWordCandidate,
      };
    }),
  );

  const unique = new Map<string, (typeof resolved)[number]>();
  for (const item of resolved) {
    const current = unique.get(item.candidate.word);
    if (
      !current ||
      familiarityRank(item.candidate.familiarity) < familiarityRank(current.candidate.familiarity)
    ) {
      unique.set(item.candidate.word, item);
    }
  }

  const familiar = [...unique.values()]
    .sort((left, right) => {
      const familiarityDifference =
        familiarityRank(left.candidate.familiarity) - familiarityRank(right.candidate.familiarity);
      if (familiarityDifference !== 0) return familiarityDifference;
      if (left.common !== right.common) return left.common ? -1 : 1;
      const frequencyDifference =
        (left.candidate.frequencyRank ?? Number.MAX_SAFE_INTEGER) -
        (right.candidate.frequencyRank ?? Number.MAX_SAFE_INTEGER);
      if (frequencyDifference !== 0) return frequencyDifference;
      const knownAtDifference =
        (left.familiar.knownAt ?? Number.MAX_SAFE_INTEGER) -
        (right.familiar.knownAt ?? Number.MAX_SAFE_INTEGER);
      if (knownAtDifference !== 0) return knownAtDifference;
      return left.candidate.word.localeCompare(right.candidate.word, "ja");
    })
    .slice(0, MAX_CANDIDATES_PER_KANJI)
    .map(({ candidate }) => candidate);
  if (familiar.length >= MIN_FAMILIAR_CANDIDATES) return familiar;

  // A learner with few marked words still deserves examples: complete with
  // common words they will likely meet, never words they chose to ignore.
  const frequent = await buildFrequentCandidates(
    character,
    targetKey,
    frequentWords,
    excluded,
    MAX_CANDIDATES_PER_KANJI - familiar.length,
  );
  return [...familiar, ...frequent];
}

/**
 * Build a small shortlist from all eligible Anki/local vocabulary, completed
 * with frequent words when that vocabulary is sparse; ignored words stay excluded.
 */
export async function prepareAiEnrichmentCandidates(
  targetWord: string, targetReading: string,
) {
  const characters = extractKanji(targetWord);
  if (!characters.length && !targetReading) return { kanji: [], homophones: [] };

  const [stored, ankiPresences, frequentWords] = await Promise.all([
    db.wordStates.toArray(),
    db.ankiWords.toArray(),
    db.frequencyEntries.where("rank").belowOrEqual(MAX_FREQUENT_RANK).sortBy("rank"),
  ]);
  const { familiar, homophones, excluded } = await familiarVocabulary(
    targetWord, targetReading, characters, stored, ankiPresences,
  );
  const targetKey = canonicalizeLexicalKey(targetWord);
  const kanji = await Promise.all(
    characters.map(async (character) => ({
      character,
      words: await buildCandidatesForKanji(character, targetKey, familiar, frequentWords, excluded),
    })),
  );
  return { kanji, homophones };
}
