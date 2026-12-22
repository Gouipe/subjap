// @vitest-environment node
import { readingKey } from "@/vocabulary/identity";
import { countDistinctKnown } from "@/core/known-count";
import "fake-indexeddb/auto";
import { accountTime, accountDecision, decodeBucket, encodeBucket } from "@/core/cloud-sync";
import { afterAll, beforeEach, expect, it } from "vitest";
import { encounterBatch } from "@/core/immersion";
import { DEFAULT_OPTIONS, sanitizeOptions } from "@/core/options";
import { extractAnkiWordPresences, extractAnkiWordStates } from "./anki-known";
import { dottedNotes, dottedQueries } from "./adaptive-dots";
import { immersionProgress, immersionReport, recordEncounters } from "./immersion";
import { readyForReview, reminderDue, TARGETS } from "@/core/immersion-report";
import { db } from "@/core/db";
import type { WordState } from "@/core/types";
import { decide, reconcileImports, withdraw, readVocabulary } from "./vocabulary-store";

const key = "食べる";
const old: WordState = { key, source: "import", status: "known", knownAt: 123, young: true };
const ignored: WordState = { key, source: "manual", status: "ignored", updatedAt: 456 };
beforeEach(async () => {
  for (const table of db.tables) await table.clear();
  await db.wordStates.put(old);
});
afterAll(() => db.delete());

it("restores the original v6 import offline, without touching unrelated decisions", async () => {
  const unrelated = { ...ignored, key: "喋る" };
  await db.wordStates.put(unrelated);
  await decide([ignored]);
  const result = await withdraw({ key, aliases: [], expected: ignored, status: "ignored" });
  expect(result.state).toEqual(old);
  expect(await db.wordStates.get(key)).toEqual(old);
  expect(await db.wordStates.get(unrelated.key)).toEqual(unrelated);
});

it("tracks Anki changes behind a manual choice and rejects stale withdrawals", async () => {
  await decide([ignored]);
  await reconcileImports([{ key, status: "learning" }], [{ key, noteCount: 2 }]);
  await withdraw({ key, expected: old, status: "known" });
  expect((await readVocabulary([{ key }]))[0]).toMatchObject({ state: ignored, ankiNoteCount: 2 });
  await withdraw({ key, expected: ignored, status: "ignored" });
  expect(await db.wordStates.get(key)).toMatchObject({ source: "import", status: "learning" });
});

it("does not resurrect a removed Anki tag after a manual decision", async () => {
  await decide([ignored]);
  await reconcileImports([], []);
  await withdraw({ key, expected: ignored, status: "ignored" });
  expect(await db.wordStates.get(key)).toBeUndefined();
});

it("keeps a withdrawn import unknown even across identical syncs", async () => {
  await withdraw({ key, expected: old, status: "known" });
  await reconcileImports([{ key, status: "known" }], []);
  expect(await db.wordStates.get(key)).toMatchObject({ status: "unknown", source: "manual" });
});

it("limits a withdrawal to one reading without deleting the old spelling", async () => {
  const broad = { ...ignored, key: "中" };
  await decide([broad]);
  const scope = readingKey("中", "なか");
  await withdraw({ key: broad.key, scope, expected: broad, status: "ignored" });
  expect(await db.wordStates.get(broad.key)).toEqual(broad);
  expect(await db.wordStates.get(scope)).toMatchObject({ status: "unknown" });
});

it("resolves verified spelling conflicts before counting and keeps separate readings", () => {
  const kana = { ...old, key: "たべる" };
  expect(countDistinctKnown([old, kana], new Map())).toBe(1);
  expect(countDistinctKnown([kana, ignored], new Map())).toBe(0);
  expect(
    countDistinctKnown(
      ["きみ", "くん"].map((r) => ({ ...old, key: readingKey("君", r) })),
      new Map(),
    ),
  ).toBe(2);
});

it("round-trips the ordering of two same-day overrides alongside old account entries", () => {
  const bucket = decodeBucket("k001犬");
  for (const [word, updatedAt] of [
    ["猫", 100000001],
    ["ねこ", 100000002],
  ] as const) {
    bucket.set(word, accountDecision({ ...ignored, updatedAt }));
  }
  const encoded = encodeBucket(bucket);
  const remote = decodeBucket(encoded);
  expect(remote.get("犬")).toEqual({ status: "known", day: 1 });
  expect(accountTime(remote.get("猫")!)).toBe(100000001);
  expect(accountTime(remote.get("ねこ")!)).toBe(100000002);
  expect(encoded.split("\n").filter((line) => /^[kiul]/u.test(line))).toHaveLength(3);
});

it("keeps local edits made during an account merge and hides the underlying import", async () => {
  await decide([ignored]);
  const stale = new Map([[key, ignored]]);
  const newer = { ...ignored, status: "known" as const, updatedAt: 999 };
  await decide([newer]);
  await decide([], [key], stale);
  await decide([ignored], [], stale);
  expect((await readVocabulary([{ key }]))[0]?.state).toEqual(newer);
  await decide([], [key], new Map([[key, newer]]));
  expect(await db.wordStates.get(key)).toEqual(old);
});

it("tracks only studied comprehension words, independently of the dotted interval", async () => {
  expect(DEFAULT_OPTIONS.youngIntervalDays).toBe(60);
  expect(sanitizeOptions({ youngIntervalDays: 90 }).youngIntervalDays).toBe(90);
  expect(sanitizeOptions({ youngIntervalDays: -1 }).youngIntervalDays).toBeUndefined();
  const notes = [{ noteId: 7, fields: { Mot: { value: key } } }];
  const desired = [{ key, status: "known" as const }];
  await reconcileImports(desired, extractAnkiWordPresences(notes));
  expect((await readVocabulary([{ key }]))[0]?.studiedKey).toBeUndefined();
  const result = await reconcileImports(desired, extractAnkiWordPresences(notes, new Set([7])));
  expect(result.presenceChanged).toBe(1);
  expect((await readVocabulary([{ key }]))[0]?.studiedKey).toBe(key);
  await decide([ignored]);
  expect((await readVocabulary([{ key }]))[0]?.studiedKey).toBeUndefined();
});

it("separates mixed exposures, marked encounters and autonomous reading without counting replays", async () => {
  const cue = { id: "1", start: 0, end: 2, text: "梨を食べる" };
  const token = { lemma: key, surface: key, reading: "たべる", partOfSpeech: ["動詞"] };
  const target = { index: 1, token, wordState: old, studiedKey: key };
  const unknown = { index: 0, token: { ...token, surface: "梨", lemma: "梨" }, wordState: null };
  const mixed = { cue, spans: [unknown, target, target] };
  expect(encounterBatch({ cue, spans: [{ ...target, isPending: true }] }, true)).toBeNull();
  const plain = encounterBatch(mixed, false)!;
  const dotted = encounterBatch(mixed, true)!;
  expect(dotted.words).toEqual([{ key, dotted: true }]);
  const now = new Date(2026, 0, 1, 10);
  await recordEncounters(plain, now);
  expect(await db.encounters.get(key)).toMatchObject({ days: 0, mixedPlain: 1, contexts: [] });
  await Promise.all([recordEncounters(dotted, now), recordEncounters(dotted, now)]);
  expect(await db.encounters.get(key)).toMatchObject({ days: 1, mixedPlain: 0, mixedDotted: 1 });
  const known = encounterBatch({ cue: { ...cue, text: "食べる" }, spans: [target] }, false)!;
  await recordEncounters(known, now);
  await recordEncounters(known, new Date(2026, 0, 2, 10));
  expect(await db.encounters.get(key)).toMatchObject({
    days: 2, knownPlain: 2, mixedDotted: 1, contexts: [dotted.context, known.context],
  });
});

it("requires every target and a local opt-in, respecting a postponed reminder", () => {
  expect(readyForReview(TARGETS)).toBe(true);
  for (const field of Object.keys(TARGETS) as Array<keyof typeof TARGETS>) {
    expect(readyForReview({ ...TARGETS, [field]: TARGETS[field] - 1 })).toBe(false);
  }
  expect(reminderDue(undefined)).toBe(false);
  expect(reminderDue(null)).toBe(false);
  expect(reminderDue(0)).toBe(true);
  expect(reminderDue(100, 99)).toBe(false);
  expect(reminderDue(100, 100)).toBe(true);
});

it("counts distinct days and words across tabs and exports only aggregate word data", async () => {
  const batch = { context: "private-context", session: "private-session", known: false,
    words: [{ key, dotted: true }, { key: "犬", dotted: false }] };
  const morning = new Date(2026, 0, 1, 8);
  await Promise.all([recordEncounters(batch, morning), recordEncounters(batch, morning)]);
  expect(await immersionProgress()).toEqual({ dotted: 1, words: 1, days: 1, mixed: 1 });
  const marked = batch.words.map(word => ({ ...word, dotted: true }));
  await recordEncounters({ ...batch, words: marked }, morning);
  await recordEncounters({ ...batch, words: marked, known: true, context: "second" }, morning);
  await recordEncounters({ ...batch, known: true, words: [{ key, dotted: false }] }, new Date(2026, 0, 2));
  await recordEncounters({ ...batch, words: [{ key, dotted: false }] }, new Date(2026, 0, 3));
  const report = await immersionReport({ markYoungWords: true, youngIntervalDays: 60, adaptiveDots: false });
  expect(report.progress).toEqual({ dotted: 4, words: 2, days: 2, mixed: 2 });
  expect(report.words).toHaveLength(2);
  expect(report.words.find(row => row.word === key)).toMatchObject({
    probable: 3, days: 2, contexts: 2, sessions: 1, mixedPlain: 1,
  });
  expect(JSON.stringify(report)).not.toContain("private-");
  await db.settings.clear();
  await recordEncounters({ ...batch, words: marked }, new Date(2026, 0, 4));
  expect(await immersionProgress()).toEqual({ dotted: 6, words: 2, days: 3, mixed: 4 });
});

it("keeps the fixed interval independent of the adaptive 45–89 day window", () => {
  expect(dottedQueries("cards", 60, false)).toEqual({
    always: "cards (is:learn OR (is:review prop:ivl<60))",
    conditional: null,
  });
  expect(dottedQueries("cards", 21, true)).toEqual({
    always: "cards (is:learn OR (is:review prop:ivl<45))",
    conditional: "cards is:review prop:ivl>=45 prop:ivl<90",
  });
});

it("requires both context and day targets only inside the adaptive window", async () => {
  const notes = ["猫", "犬", "鳥", "魚", "牛", "馬", "兎"].map((word, i) => ({
    noteId: i + 1, fields: { Mot: { value: word } }, tags: i === 6 ? ["KNOWN"] : [],
  }));
  // 1 below 45, 2–5 and 7 in the window, 6 at 90. No history for 5–7.
  const windowIds = [2, 3, 4, 5, 7];
  for (const [word, contexts, days] of [
    ["猫", 10, 5], ["犬", 10, 4], ["鳥", 9, 5], ["魚", 10, 5],
  ] as const) {
    for (let i = 0; i < contexts; i++) {
      await recordEncounters({
        context: String(i), known: i % 2 === 0, words: [{ key: word, dotted: true }],
      }, new Date(2026, 0, 1 + Math.floor(i * days / contexts)));
    }
  }
  const ids = await dottedNotes(notes, [1], windowIds);
  const desired = extractAnkiWordStates(notes, new Set(notes.map(note => note.noteId)), ids);
  expect(desired.filter(state => state.young).map(state => state.key)).toEqual(["猫", "犬", "鳥", "牛"]);
  expect(desired.every(state => state.status === "known")).toBe(true);
  // A lapse makes 4 eligible again, irrespective of past encounters.
  expect((await dottedNotes(notes, [4], [])).has(4)).toBe(true);
});
