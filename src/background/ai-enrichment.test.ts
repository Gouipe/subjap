// @vitest-environment node
import "fake-indexeddb/auto";
import { afterAll, beforeEach, expect, it } from "vitest";
import { db } from "@/core/db";
import { readingKey } from "@/vocabulary/identity";
import { formatValidatedAiEnrichment } from "@/mining/ai-enrichment";
import { extractAnkiWordPresences, countAnkiWordPresenceChanges } from "./anki-known";
import { prepareAiEnrichmentCandidates as prepare } from "./ai-enrichment";

beforeEach(async () => {
  for (const table of db.tables) await table.clear();
  await db.dictionaryEntries.add({
    headword: "空", reading: "そら", readings: ["そら", "から"], aliases: ["から"],
    partOfSpeech: [], common: true,
    senses: [
      { appliesToKana: ["そら"], glosses: ["sky"] },
      { appliesToKana: ["から"], glosses: ["empty"] },
    ],
  });
});
afterAll(() => db.delete());

it("réserve aux bonnes lectures les homophones et les exemples par kanji", async () => {
  await db.wordStates.put({ key: "空", source: "manual", status: "known" });
  expect((await prepare("殻", "から")).homophones).toEqual([]);
  await db.wordStates.bulkPut([
    { key: readingKey("空", "から"), source: "manual", status: "known" },
    { key: readingKey("空", "そら"), source: "manual", status: "ignored" },
  ]);
  const { homophones } = await prepare("殻", "カラ");
  expect(homophones).toEqual([{ word: "空", reading: "から", definitions: ["empty"], familiarity: "known" }]);
  expect((await prepare("空手", "からて")).kanji[0]?.words).toEqual(homophones);
  expect((await prepare("ソラ", "そら")).homophones).toEqual([]);
  const notes = await formatValidatedAiEnrichment({
    synonyms: [], kanji: [], association: "",
    homophones: [{ word: "空", contrast: "Vide, comme une boîte." }, { word: "柄", contrast: "Intrus" }],
  }, {
    targetWord: "殻", targetReading: "カラ", sentence: "", definitions: [], kanjiCandidates: [], homophones,
  });
  expect(notes).toBe("Homophone : 空（から） · connu\nVide, comme une boîte.");
});

it("ne propage pas une révision Anki aux autres lectures et détecte une lecture corrigée", async () => {
  const note = (noteId: number, value: string) => ({
    noteId, fields: { Mot: { value: "空" }, Lecture: { value } },
  });
  const cards = extractAnkiWordPresences([note(1, "ソラ"), note(2, "から")], new Set([1]));
  await db.ankiWords.bulkPut(cards);
  await db.wordStates.put({ key: "空", source: "import", status: "known" });
  expect((await prepare("から", "から")).homophones[0]?.familiarity).toBe("anki");
  expect((await prepare("ソラ", "そら")).homophones[0]?.familiarity).toBe("known");
  expect(countAnkiWordPresenceChanges(cards,
    extractAnkiWordPresences([note(1, "そら"), note(2, "そら")], new Set([1])))).toBe(1);
});

it("écarte les graphies du même lexème et les lectures interdites pour une graphie", async () => {
  await db.dictionaryEntries.add({
    headword: "甲", reading: "こう", readings: ["こう", "きのえ"], spellings: ["甲", "乙"],
    aliases: ["乙", "きのえ"], readingSpellings: { こう: ["甲"] },
    common: true, partOfSpeech: [], senses: [{ glosses: ["example"] }],
  });
  await db.wordStates.put({ key: "乙", source: "manual", status: "known" });
  expect((await prepare("校", "こう")).homophones).toEqual([]);
  expect((await prepare("甲", "きのえ")).homophones).toEqual([]);
});
