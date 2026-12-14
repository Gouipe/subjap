import { describe, expect, it, vi } from "vitest";
import { convertJmdictWord } from "./jmdict";
import type { DictionaryEntry, Token } from "@/core/types";
import {
  lookupTokenReadings,
  getTokenLookupTerms,
  lookupTokenDictionaryEntry,
} from "./token-lookup";

const token: Token = {
  surface: "ケンカ",
  lemma: "ケンカ",
  reading: "けんか",
  partOfSpeech: ["名詞"],
};

const entry: DictionaryEntry = {
  headword: "喧嘩",
  reading: "けんか",
  partOfSpeech: ["名詞"],
  senses: [{ glosses: ["quarrel"] }],
  common: true,
};

describe("token dictionary lookup", () => {
  it("limits choices and glosses to the exact spelling and reading", async () => {
    const word = {
      ...token,
      surface: "空",
      lemma: "空",
      reading: "そら",
      dictionaryReading: "そら",
    };
    const restricted = convertJmdictWord({
      id: "synthetic",
      kanji: ["空", "虚"].map((text) => ({ text, tags: [], common: true })),
      kana: [
        { text: "そら", tags: [], common: true },
        { text: "から", tags: [], common: true },
        { text: "うつろ", tags: [], common: false, appliesToKanji: ["虚"] },
      ],
      sense: [
        { gloss: ["sky"], appliesToKana: ["そら"] },
        { gloss: ["empty"], appliesToKana: ["から"] },
        { gloss: ["other spelling"], appliesToKanji: ["虚"] },
      ],
    })!;
    const result = await lookupTokenReadings(
      word,
      () => null,
      () => [restricted, restricted],
    );
    expect(
      result.choices.map((c) => [c.token.reading, c.entry.senses.map((s) => s.glosses[0])]),
    ).toEqual([
      ["そら", ["sky"]],
      ["から", ["empty"]],
    ]);
    expect(result.entry?.reading).toBe("そら");
    expect(word.dictionaryReading).toBe("そら");
    const inflected = { ...word, surface: "空だった" };
    expect(
      (
        await lookupTokenReadings(
          inflected,
          () => restricted,
          () => null,
        )
      ).choices,
    ).toEqual([]);
  });

  it("keeps a manual reading even if the original POS favours another entry", async () => {
    const word = {
      ...token,
      surface: "上手",
      lemma: "上手",
      reading: "かみて",
      dictionaryReading: "かみて",
    };
    const entries = [
      { ...entry, headword: "上手", reading: "かみて", partOfSpeech: ["n"] },
      { ...entry, headword: "上手", reading: "じょうず", partOfSpeech: ["adj-na"] },
    ];
    const lookup = (t: Token) =>
      lookupTokenReadings(
        t,
        () => entries,
        () => null,
      );
    const selected = (await lookup(word)).choices.find((c) => c.token.reading === "じょうず")!;
    expect((await lookup(selected.token)).entry?.reading).toBe("じょうず");
    expect((await lookup(word)).entry?.reading).toBe("かみて");
  });

  it("tries lemma, surface, and normalized reading without duplicates", () => {
    expect(getTokenLookupTerms(token)).toEqual(["ケンカ", "けんか"]);
  });

  it("finds a word through its reading when the lemma spelling differs", async () => {
    const localLookup = vi.fn(() => null);
    const remoteLookup = vi.fn((term: string) => (term === "けんか" ? entry : null));

    await expect(lookupTokenDictionaryEntry(token, localLookup, remoteLookup)).resolves.toBe(entry);
    expect(remoteLookup).toHaveBeenCalledWith("ケンカ", { mode: "orthography" });
    expect(remoteLookup).toHaveBeenCalledWith("けんか", { mode: "reading" });
  });

  it("cherche un cri sous sa seule graphie, ni son lexème (おっ → 伯父) ni sa lecture", async () => {
    const cry: Token = {
      surface: "おっ",
      dictionaryForm: "おっ",
      canonicalKey: "伯父",
      lemma: "伯父",
      reading: "おっ",
      dictionaryReading: "おじ",
      partOfSpeech: ["名詞"],
    };
    const uncle: DictionaryEntry = { ...entry, headword: "伯父", reading: "おじ" };
    const lookup = vi.fn((term: string) => (term === "伯父" || term === "おじ" ? uncle : null));

    await expect(lookupTokenDictionaryEntry(cry, lookup, lookup)).resolves.toBeNull();
    expect(lookup).toHaveBeenCalledWith("おっ", { mode: "orthography" });
    expect(lookup).not.toHaveBeenCalledWith("伯父", expect.anything());
  });
});
