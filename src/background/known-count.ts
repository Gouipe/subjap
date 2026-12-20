import { spellingPairsByRank, countDistinctKnown } from "@/core/known-count";
import { db } from "@/core/db";

// The bundled list is fixed for the worker's lifetime. Keep only the pairs,
// never the learner's states (manual choices and Anki sync can change them).
let spellingPairs: Promise<Map<string, string>> | undefined;

async function loadSpellingPairs(): Promise<Map<string, string>> {
  const entries = await db.frequencyEntries.toArray();
  return spellingPairsByRank(entries);
}

/** One word per kana/kanji pair offered together in known-word triage. */
export async function countKnownWords(): Promise<number> {
  const keys = await db.wordStates.where("status").equals("known").primaryKeys();
  if (keys.length < 2) return keys.length;

  const pairs = await (spellingPairs ??= loadSpellingPairs().catch((error: unknown) => {
    spellingPairs = undefined;
    throw error;
  }));
  // Don't cache a failed installation of the bundled list.
  if (!pairs.size) spellingPairs = undefined;
  return countDistinctKnown(keys, pairs);
}
