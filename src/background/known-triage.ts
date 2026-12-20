// ---------------------------------------------------------------------------
// SubJap — Known-word triage
// ---------------------------------------------------------------------------
//
// Lets a learner declare, batch after batch, the frequent words they already
// know. A batch walks the frequency list from the last triaged rank and keeps
// only words without any stored state or Anki card. Unchecked words stay
// unknown: only the rank reached is remembered, so they never come back
// in the triage.

import { db } from "@/core/db";
import { createTokenizer } from "@/tokenizer";
import { VocabularyIndex } from "@/tokenizer/vocabulary";
import { honorificBaseReading } from "@/core/honorifics";
import { toHiragana } from "@/core/kana";
import { canonicalizeLexicalKey, lexicalKeyCandidates } from "@/core/lexical-key";
import { selectDictionaryEntry } from "@/dictionary/match";
import { lookupExpressionSpellings } from "@/dictionary/expression-list";
import type { DictionaryEntry, KnownTriageBatch, KnownTriageItem } from "@/core/types";

export const KNOWN_TRIAGE_BATCH_SIZE = 20;
// Named after the frequency list: a rank reached in another list means other words.
const KNOWN_TRIAGE_RANK_SETTING_KEY = "knownTriage:rank:jpdb";
const SCAN_CHUNK = 100;
const HAS_KANJI = /\p{Script=Han}/u;
const NOT_VOCABULARY_TAG =
  /^(?:int|prt|cop|cop-da|aux|aux-v|aux-adj)$|interjection|particle|copula|auxiliary/iu;

export async function triagedRank(): Promise<number> {
  const setting = await db.settings.get(KNOWN_TRIAGE_RANK_SETTING_KEY);
  return typeof setting?.value === "number" ? setting.value : 0;
}

/** Interjections, particles, auxiliaries and copulas are not words to sort. */
function isNotVocabulary(entry: DictionaryEntry): boolean {
  return (
    entry.partOfSpeech.length > 0 &&
    entry.partOfSpeech.every((tag) => NOT_VOCABULARY_TAG.test(tag))
  );
}

function shortMeaning(entry: DictionaryEntry): string {
  return entry.senses
    .slice(0, 2)
    .map((sense) => sense.glosses.slice(0, 3).join(", "))
    .filter(Boolean)
    .join(" ; ");
}

async function dictionaryEntries(terms: string[]): Promise<DictionaryEntry[]> {
  const unique = [...new Set(terms)];
  const [matches, bundled] = await Promise.all([
    Promise.all([
      db.dictionaryEntries.where("headword").anyOf(unique).toArray(),
      db.dictionaryEntries.where("aliases").anyOf(unique).toArray(),
      db.dictionaryEntries.where("reading").anyOf(unique).toArray(),
    ]),
    // Expressions (手を出す) and は adverbs (先ずは) are bundled, whatever the pack.
    lookupExpressionSpellings(unique).catch((err: unknown) => {
      console.warn("[SubJap] Expression list unavailable:", err);
      return [];
    }),
  ]);
  const installed = [...new Set(matches.flat())];
  const headwords = new Set(installed.map((entry) => entry.headword));
  return [...installed, ...bundled.filter((entry) => !headwords.has(entry.headword))];
}

export async function storedSpellings(): Promise<string[]> {
  const [states, cards] = await Promise.all([
    db.wordStates.toCollection().primaryKeys(),
    db.ankiWords.toCollection().primaryKeys(),
  ]);
  return [...new Set([...states, ...cards])];
}

// Keep analyses between batches, never cache the learner's decisions.
let triageIndex: VocabularyIndex | undefined;
const analyzed = new Set<string>();

async function triageCandidates(tracked: Set<string>): Promise<(form: string) => string[]> {
  if (!tracked.size) return form => [form];
  const engine = await createTokenizer();
  const index = triageIndex ??= new VocabularyIndex(engine);
  for (const key of tracked) {
    if (analyzed.has(key)) continue;
    index.add(key);
    analyzed.add(key);
  }
  return form => lexicalKeyCandidates(...index.termsForForm(form));
}

/** The next frequent words without any state, after the last triaged rank. */
export async function nextKnownTriageBatch(): Promise<KnownTriageBatch> {
  const fromRank = await triagedRank();
  const last = await db.frequencyEntries.orderBy("rank").last();
  const totalRanks = last?.rank ?? 0;
  const items: KnownTriageItem[] = [];
  const offered = new Set<string>();
  const tracked = new Set(await storedSpellings());
  const candidates = await triageCandidates(tracked).catch((error: unknown) => {
    console.warn("[SubJap] Triage using exact spellings:", error);
    return (form: string) => lexicalKeyCandidates(form);
  });
  let scannedRank = fromRank;

  while (items.length < KNOWN_TRIAGE_BATCH_SIZE && scannedRank < totalRanks) {
    const head = await db.frequencyEntries
      .where("rank")
      .above(scannedRank)
      .limit(SCAN_CHUNK)
      .toArray();
    if (head.length === 0) break;
    // Complete the last rank: its other spellings must not be cut off.
    const lastRank = Math.max(...head.map((entry) => entry.rank));
    const tail = await db.frequencyEntries.where("rank").equals(lastRank).toArray();
    const chunk = [...new Map([...head, ...tail].map((entry) => [entry.key, entry])).values()].sort(
      (a, b) => a.rank - b.rank || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
    );

    const keys = chunk.map((entry) => entry.key);
    const entries = await dictionaryEntries([
      ...keys,
      ...keys.map((key) => toHiragana(key.normalize("NFKC"))),
    ]);
    const lookups = keys.map(
      (key) =>
        selectDictionaryEntry(entries, [key], "orthography") ??
        selectDictionaryEntry(entries, [key], "reading"),
    );

    // Spellings sharing a rank are one word (いる, 居る): kana first, it is shown.
    for (let start = 0; start < chunk.length; ) {
      const rank = chunk[start]!.rank;
      let end = start;
      while (end < chunk.length && chunk[end]!.rank === rank) end += 1;
      const groupKeys = keys.slice(start, end);
      // The kanji spelling pins the meaning: いる alone may find 要る or 射る.
      const kanaHead = toHiragana(groupKeys[0]!.normalize("NFKC"));
      const entry =
        lookups
          .slice(start + 1, end)
          .find((candidate) => candidate && toHiragana(candidate.reading) === kanaHead) ??
        lookups[start] ??
        null;
      start = end;
      scannedRank = rank;

      const key = groupKeys[0]!;
      const identities = groupKeys.flatMap(candidates);
      if (identities.some(id => offered.has(id) || tracked.has(id))) continue;
      if (entry && isNotVocabulary(entry)) continue;

      const reading = entry && HAS_KANJI.test(key) ? toHiragana(entry.reading) : "";
      const meaning = entry ? shortMeaning(entry) : "";
      const alsoKeys = groupKeys.slice(1);
      for (const id of identities) offered.add(id);
      items.push({
        key,
        rank,
        ...(alsoKeys.length > 0 ? { alsoKeys } : {}),
        ...(reading && reading !== key ? { reading } : {}),
        ...(meaning ? { meaning } : {}),
      });
      if (items.length === KNOWN_TRIAGE_BATCH_SIZE) break;
    }
  }

  return { items, fromRank, throughRank: scannedRank, totalRanks };
}

/** Adopt the sorting progress made on another PC (0 forgets it). */
export async function setTriagedRank(rank: number): Promise<void> {
  if (rank > 0) await db.settings.put({ key: KNOWN_TRIAGE_RANK_SETTING_KEY, value: rank });
  else await db.settings.delete(KNOWN_TRIAGE_RANK_SETTING_KEY);
}

/** Mark the checked words known, as a manual decision, and move the cursor. */
export async function commitKnownTriage(
  keys: string[],
  throughRank: number,
  readings: Record<string, string> = {},
): Promise<void> {
  const knownAt = Date.now();
  await db.transaction("rw", db.wordStates, db.settings, async () => {
    await db.wordStates.bulkPut(
      [...new Set(keys.map(canonicalizeLexicalKey).filter(Boolean))].map((key) => ({
        key,
        status: "known" as const,
        source: "manual" as const,
        knownAt,
        knownBaseReading: honorificBaseReading(key, readings[key]),
      })),
    );
    await db.settings.put({
      key: KNOWN_TRIAGE_RANK_SETTING_KEY,
      value: Math.max(throughRank, await triagedRank()),
    });
  });
}
