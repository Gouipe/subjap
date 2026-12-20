import type { KnownTriageItem } from "@/core/types";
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

export function countDistinctKnown(keys: string[], pairs: ReadonlyMap<string, string>): number {
  return new Set(keys.map(key => pairs.get(key) ?? key)).size;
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
