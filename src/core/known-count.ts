import { chooseWordState } from "@/vocabulary/decisions";
import { scopedReading } from "@/vocabulary/identity";
import predicates from "@/dictionary/predicate-spellings.json";
import type { WordState, KnownTriageItem } from "@/core/types";
import type { FrequencyEntry } from "@/dictionary/frequency";

export function spellingPairsByRank(entries: FrequencyEntry[]): Map<string, string> {
  const kanaRanks = new Map<string, number>();
  for (const { key, rank, readings } of entries) {
    if (!readings) kanaRanks.set(key, rank);
  }

  const pairs = new Map<string, string>();
  for (const { key, rank, readings } of entries) {
    if (!readings) continue;
    // Triage groups by the spelling's best rank. A secondary reading of 中
    // (ちゅう) remains separate from the pair 中 / なか.
    for (const [kana, readingRank] of Object.entries(readings)) {
      if (readingRank === rank && kanaRanks.get(kana) === rank) {
        pairs.set(key, kana);
        break;
      }
    }
  }
  return pairs;
}

// Only two-way verified sets are safe for global counts. Contextual aliases
// (e.g. お前 → 御前) must not collapse all uses of the second spelling.
const verified = new Map(
  predicates.flatMap((forms) => forms.map((form) => [form, forms[0]!] as const)),
);

export function countIdentity(key: string, pairs: ReadonlyMap<string, string>): string {
  const scoped = scopedReading(key);
  if (scoped) return pairs.get(scoped.key) === scoped.reading ? scoped.reading : key;
  return verified.get(key) ?? pairs.get(key) ?? key;
}

export function countDistinctKnown(
  states: WordState[],
  pairs: ReadonlyMap<string, string>,
): number {
  const groups = new Map<string, WordState[]>();
  for (const state of states) {
    const group = verified.get(state.key) ?? state.key;
    const entries = groups.get(group) ?? [];
    entries.push(state);
    groups.set(group, entries);
  }
  const known = new Set<string>();
  for (const entries of groups.values()) {
    const winner = chooseWordState(entries);
    if (winner?.status === "known") known.add(countIdentity(winner.key, pairs));
  }
  return known.size;
}

/** A checked rank records every spelling displayed together in Options. */
export function triageSelection(items: KnownTriageItem[], checked: ReadonlySet<string>) {
  const known = items.filter((item) => checked.has(item.key));
  const readings = Object.fromEntries(
    known.flatMap((item) =>
      [item.key, ...(item.alsoKeys ?? [])].map((key) => [key, item.reading ?? item.key]),
    ),
  );
  return { readings, count: known.length };
}
