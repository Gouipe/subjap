// @vitest-environment node
import { readingKey } from "@/vocabulary/identity";
import { countDistinctKnown } from "@/core/known-count";
import "fake-indexeddb/auto";
import { accountTime, accountDecision, decodeBucket, encodeBucket } from "@/core/cloud-sync";
import { afterAll, beforeEach, expect, it } from "vitest";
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
