// @vitest-environment node
import "fake-indexeddb/auto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/core/db";
import { triageSelection } from "@/core/known-count";
import { parseFrequencyList } from "@/dictionary/frequency";
import { WordStateCache } from "@/content/word-state-cache";
import { lexicalKeyCandidates } from "@/core/lexical-key";
import { segment, tokenizer } from "@/tokenizer/corpus-pipeline";
import { VocabularyIndex } from "@/vocabulary";
import jpdb from "../../public/frequency/jpdb-v2.2-top10000.tsv?raw";
import expressions from "../../public/expressions/jmdict-expressions.json?raw";
import { countKnownWords } from "./known-count";
import {
  commitKnownTriage, nextKnownTriageBatch, setTriagedRank, triagedRank,
} from "./known-triage";
import { storedSpellings } from "./vocabulary-store";
import { resolveWordMetadata } from "@/vocabulary/decisions";

// Real UniDic with its Node loader, real Dexie schema over an isolated in-memory IndexedDB.
vi.mock("@/tokenizer", () => ({ createTokenizer: async () => tokenizer }));

const ranks = parseFrequencyList(jpdb);
const fixtureKeys = new Set([
  "いる", "居る", "要る", "おまえ", "お前", "橋", "箸", "出かける", "出掛ける",
  "食べる", "失敗", "過去", "猫", "整理", "季節",
]);
const entries = ranks.filter(entry => fixtureKeys.has(entry.key));

beforeAll(() => {
  vi.stubGlobal("fetch", async (url: string) => {
    expect(url).toBe("/expressions/jmdict-expressions.json");
    return new Response(expressions);
  });
});

beforeEach(async () => {
  for (const table of db.tables) await table.clear();
  await db.frequencyEntries.bulkPut(entries);
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await db.delete();
});

describe("triage → stored decisions → count → subtitles", () => {
  it("keeps homophones separate and excludes cards, aliases and every existing status", async () => {
    await db.wordStates.bulkPut([
      { key: "出かける", status: "known", source: "import" },
      { key: "過去", status: "ignored", source: "manual" },
      { key: "整理", status: "unknown", source: "manual" },
      { key: "季節", status: "learning", source: "import" },
    ]);
    await db.ankiWords.put({ key: "猫", noteCount: 1 });
    const batch = await nextKnownTriageBatch();
    expect(batch.items.map(item => item.key)).toEqual([
      "いる", "食べる", "おまえ", "要る", "失敗", "橋", "箸",
    ]);
    expect(batch.items[0]?.alsoKeys).toEqual(["居る"]);
    expect(batch.items[2]?.alsoKeys).toEqual(["お前"]);
    expect(await countKnownWords()).toBe(1);

    const { readings, count } = triageSelection(batch.items, new Set(["いる", "おまえ", "橋"]));
    expect(count).toBe(3);
    expect(Object.keys(readings).sort()).toEqual(["いる", "居る", "おまえ", "お前", "橋"].sort());
    await commitKnownTriage(Object.keys(readings), batch.throughRank, readings);
    expect(await countKnownWords()).toBe(4);
    expect(await db.wordStates.get("箸")).toBeUndefined();
    expect(await db.wordStates.get("過去")).toMatchObject({ status: "ignored" });

    const index = new VocabularyIndex(tokenizer);
    for (const key of await storedSpellings()) index.add(key);
    const cache = new WordStateCache(index);
    const tokens = ["おまえ", "いる", "要る", "橋", "箸", "出掛ける", "過去", "猫"]
      .map(text => segment(text)[0]!);
    const request = cache.batch(tokens);
    const states = new Map((await db.wordStates.toArray()).map(s => [s.key, s]));
    const cards = new Map((await db.ankiWords.toArray()).map(s => [s.key, s]));
    request.apply(request.items.map(({ key, aliases = [] }) =>
      resolveWordMetadata({ key, candidates: lexicalKeyCandidates(key, ...aliases) }, states, cards, new Set()),
    ));
    expect(tokens.map(token => cache.state(token)?.status)).toEqual([
      "known", "known", undefined, "known", undefined, "known", "ignored", undefined,
    ]);
    expect(cache.get(tokens[7]!)?.ankiNoteCount).toBe(1);
    expect((await nextKnownTriageBatch()).items).toEqual([]);
    await setTriagedRank(0);
    expect((await nextKnownTriageBatch()).items.map(item => item.key))
      .toEqual(["食べる", "要る", "失敗", "箸"]);
  });

  it("offers a first batch without writing and does not infer a kanji from a kana import", async () => {
    const initial = await nextKnownTriageBatch();
    expect(initial.items[0]).toMatchObject({ key: "いる", alsoKeys: ["居る"] });
    expect(await storedSpellings()).toEqual([]);
    expect(await countKnownWords()).toBe(0);
    await db.wordStates.put({ key: "はし", status: "known", source: "import" });
    const batch = await nextKnownTriageBatch();
    expect(batch.items.map(item => item.key)).toEqual(expect.arrayContaining(["橋", "箸"]));
    expect(await triagedRank()).toBe(0);
  });

  it("deduplicates alternative spellings within a batch and rereads decisions", async () => {
    await db.wordStates.put({ key: "橋", status: "ignored", source: "manual" });
    const first = await nextKnownTriageBatch();
    expect(first.items.filter(item => item.key.includes("出")).map(item => item.key)).toEqual(["出かける"]);
    await db.wordStates.delete("橋");
    await db.wordStates.put({ key: "出掛ける", status: "known", source: "manual" });
    const next = await nextKnownTriageBatch();
    expect(next.items.some(item => item.key === "橋")).toBe(true);
    expect(next.items.some(item => item.key.includes("出"))).toBe(false);
  });

  it("protects a decision made in another tab while triage was open", async () => {
    const batch = await nextKnownTriageBatch();
    await db.wordStates.put({ key: "食べる", status: "ignored", source: "manual" });
    expect(await commitKnownTriage(["食べる"], batch.throughRank)).toEqual([]);
    expect(await db.wordStates.get("食べる")).toMatchObject({ status: "ignored" });
  });

  it("completes a split rank at the scan boundary and resumes after the last offered rank", async () => {
    await db.frequencyEntries.clear();
    const prefix = Array.from({ length: 99 }, (_, i) => ({ key: "skip" + i, rank: i + 1 }));
    const tail = Array.from({ length: 24 }, (_, i) => ({ key: "word" + i, rank: i + 101 }));
    await db.frequencyEntries.bulkPut([
      ...prefix, { key: "いる", rank: 100 }, { key: "居る", rank: 100, readings: { いる: 100 } }, ...tail,
    ]);
    await db.wordStates.bulkPut(prefix.map(({ key }) => ({ key, status: "ignored", source: "manual" })));
    const first = await nextKnownTriageBatch();
    expect(first.items).toHaveLength(20);
    expect(first.items[0]).toMatchObject({ key: "いる", alsoKeys: ["居る"] });
    expect(first.throughRank).toBe(119);
    expect(await triagedRank()).toBe(0);
    expect(await nextKnownTriageBatch()).toEqual(first);
    await commitKnownTriage([], first.throughRank);
    await commitKnownTriage([], 100);
    const next = await nextKnownTriageBatch();
    expect(next.fromRank).toBe(119);
    expect(next.items.map(item => item.rank)).toEqual([120, 121, 122, 123, 124]);
    expect(await db.wordStates.count()).toBe(99);
  });
});
