import { spellingPairsByRank, countDistinctKnown } from "@/core/known-count";
import { db } from "@/core/db";

// The bundled list is fixed for the worker's lifetime. Keep only the pairs,
// never the learner's states (manual choices and Anki sync can change them).
let spellingPairs: Promise<Map<string, string>> | undefined;

async function loadSpellingPairs(): Promise<Map<string, string>> {
  const entries = await db.frequencyEntries.toArray();
  return spellingPairsByRank(entries);
}

/** Resolve verified variants before counting the pairs offered in triage. */
export async function countKnownWords(): Promise<number> {
  const states = await db.wordStates.toArray();
  if (states.length < 2) return Number(states[0]?.status === "known");

  const pairs = await (spellingPairs ??= loadSpellingPairs().catch((error: unknown) => {
    spellingPairs = undefined;
    throw error;
  }));
  // Don't cache a failed installation of the bundled list.
  if (!pairs.size) spellingPairs = undefined;
  return countDistinctKnown(states, pairs);
}
