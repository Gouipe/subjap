import { describe, expect, it } from "vitest";
import { frequencyTerm } from "@/core/frequency-term";
import type { Token } from "@/core/types";
import { addAnimeTitle, matchVideoTerm, parseFrequencyList, parseVideoFrequencyList, rankAnimeLexemes, rankVideoTerm } from "@/dictionary/frequency";

describe("JPDB list for triage", () => {
  it("parses ranked lexical entries and keeps the lowest duplicate rank", () => {
    expect(parseFrequencyList("あなた\t3\n映画\t9\nあなた\t5\ninvalid\n")).toEqual([
      { key: "あなた", rank: 3 },
      { key: "映画", rank: 9 },
    ]);
  });

  it("ignores malformed and tagged source rows", () => {
    expect(parseFrequencyList("<num>\t1\n[音楽]\t2\n\t3\n映画\t4\n")).toEqual([
      { key: "映画", rank: 4 },
    ]);
  });

  it("retains the lowest rank per spelling and per reading for known-word pairs", () => {
    expect(
      parseFrequencyList("中\t800\tちゅう\n中\t120\tなか\n中\t950\tちゅう\nなか\t120\n"),
    ).toContainEqual({ key: "中", rank: 120, readings: { なか: 120, ちゅう: 800 } });
  });
});

describe("frequencyTerm", () => {
  const cat: Token = { surface: "猫", lemma: "猫", reading: "ネコ", partOfSpeech: ["名詞"] };

  it("normalizes the dictionary form and reading, including legacy tokens", () => {
    expect(frequencyTerm(cat)).toBe("猫\tねこ\t猫\t名詞");
    expect(frequencyTerm({ ...cat, dictionaryForm: "ﾈｺ", dictionaryReading: "ﾈｺ" })).toBe(
      "ネコ\tねこ\t猫\t名詞",
    );
    expect(frequencyTerm({ ...cat, surface: "猫たち", reading: "ねこたち" })).toBeUndefined();
  });

  it("skips empty, non-lexical, grammatical and malformed tokens", () => {
    for (const fields of [
      { surface: "" },
      { surface: "  " },
      { surface: "♪" },
      { surface: "っっ" },
      { grammarOnly: true },
      { partOfSpeech: ["助詞", "助動詞"] },
      { lemma: " " },
      { lemma: "猫\t犬" },
      { reading: "\n" },
    ])
      expect(frequencyTerm({ ...cat, ...fields })).toBeUndefined();
  });
});

describe("video frequency sources", () => {
  it("rewards recurrence across titles and keeps equal distributions tied", () => {
    const scores = new Map<string, number>();
    addAnimeTitle(scores, new Map([["猫\tねこ\t名詞", 4], ["犬\tいぬ\t名詞", 2], ["鳥\tとり\t名詞", 2]]));
    addAnimeTitle(scores, new Map([["犬\tいぬ\t名詞", 2], ["鳥\tとり\t名詞", 2]]));
    expect(rankAnimeLexemes(scores, 3)).toEqual([
      "犬\t1\tいぬ\t名詞", "鳥\t1\tとり\t名詞", "猫\t3\tねこ\t名詞",
    ]);
  });

  it("requires the full observed variant and reserves Jiten for missing anime ranks", () => {
    const rows = [
      "何\t8\tなに\t代名詞",
      "[alias]\t8\t何\tなん\t何\t代名詞",
      "[Jiten]\t50\t何\tなん",
      "[Jiten]\t60\t何でも\tなんでも",
      "[Jiten]\t70\t何\tなに",
    ].join("\n");
    const index = parseVideoFrequencyList(rows, "anime");
    expect(matchVideoTerm("何\tなに\t何\t代名詞", index)).toEqual({ rank: 8 });
    expect(matchVideoTerm("何\tなん\t何\t代名詞", index)).toEqual({ rank: 8 });
    expect(matchVideoTerm("なん\tなん\t何\t名詞", index)).toBeUndefined();
    expect(matchVideoTerm("何でも\tなんでも\t何でも\t副詞", index)).toEqual({ rank: 60, jiten: true });
    expect(matchVideoTerm("何でも\tなにでも\t何でも\t副詞", index)).toBeUndefined();
    expect(parseVideoFrequencyList(rows, "conversation").ranks.size).toBe(1);
  });

  it("counts grammar before filtering and retains all ties at the cutoff", () => {
    const counts = new Map([
      ["が\tが\t助詞", 12], ["空\tそら\t名詞", 10], ["雨\tあめ\t名詞", 10],
      ["飴\tあめ\t名詞", 6], ["空\tから\t名詞", 2],
    ]);
    expect(rankAnimeLexemes(counts, 2)).toEqual(["空\t2\tそら\t名詞", "雨\t2\tあめ\t名詞"]);
    expect(rankAnimeLexemes(counts, 4).at(-1)).toBe("飴\t4\tあめ\t名詞");
  });

  it("rejects unreviewed meanings, other readings and non-nouns even if the base ranks", () => {
    const index = parseVideoFrequencyList([
      "守り\t1\tまもり\t名詞",
      "休み\t2\tやすみ\t名詞",
      "帰り\t3\tかえり\t名詞",
      "前\t4\tまえ\t名詞",
      "飯\t5\tはん\t名詞",
      "話\t6\tわ\t名詞",
      "話\t7\tはなし\t接尾辞",
    ].join("\n"), "conversation");
    for (const term of [
      "お守り\tおまもり\tお守り\t名詞",
      "お休み\tおやすみ\tお休み\t名詞",
      "お帰り\tおかえり\tお帰り\t名詞",
      "お前\tおまえ\t御前\t名詞",
      "ご飯\tごはん\t御飯\t名詞",
      "お話\tおわ\tお話\t名詞",
      "お話\tおはなし\tお話\t接尾辞",
      "お話\tおはなし\tお話\t名詞",
      "お話\tおはなし\tお話\t名詞\textra",
    ]) expect(rankVideoTerm(term, index), term).toBeUndefined();
  });

  it("keeps the first duplicate, preserves ties, and distinguishes readings and POS", () => {
    const index = parseVideoFrequencyList(
      "家\t35\tイエ\t名詞\r\n家\t37\tいえ\t名詞\n家\t35\tうち\t名詞\n家\t38\tけ\t接尾辞",
      "conversation",
    );
    expect(index.ranks.size).toBe(3);
    const rank = (kana: string, pos: string) =>
      rankVideoTerm(["家", kana, "家", pos].join("\t"), index);
    expect(rank("いえ", "名詞")).toBe(35);
    expect(rank("うち", "名詞")).toBe(35);
    expect(rank("け", "接尾辞")).toBe(38);
    expect(rank("け", "名詞")).toBeUndefined();
    expect(rank("か", "接尾辞")).toBeUndefined();
  });

  it("uses the shared lexeme, preserving unrelated homophones and POS", () => {
    const index = parseVideoFrequencyList(
      "取る\t1\tとる\t動詞\n撮る\t2\tとる\t動詞\n橋\t3\tはし\t名詞\n中\t4\tなか\t名詞\n行く\t5\tいく\t動詞",
      "anime",
    );
    expect(rankVideoTerm("撮る\tとる\t取る\t動詞", index)).toBe(1);
    expect(rankVideoTerm("捕る\tとる\t取る\t動詞", index)).toBe(1);
    for (const term of [
      "取る\tとる\t取る\t名詞",
      "はし\tはし\t箸\t名詞",
      "中\tちゅう\t中\t名詞",
      "逝く\tいく\t逝く\t動詞",
      "",
      " ",
      "取る",
      "取る\tとる\t取る\t動詞\textra",
    ])
      expect(rankVideoTerm(term, index)).toBeUndefined();
  });

  it("recognizes the paired じる and ずる endings but only under a confirmed verb lexeme", () => {
    const index = parseVideoFrequencyList("感じる\t9\tかんじる\t動詞", "anime");
    expect(rankVideoTerm("感ずる\tかんずる\t感ずる\t動詞", index)).toBe(9);
    expect(rankVideoTerm("感ずる\tかんずる\t感ずる\t名詞", index)).toBeUndefined();
    expect(rankVideoTerm("感ずる\tかんずる\t別\t動詞", index)).toBeUndefined();
  });

  it("ignores invalid ranks, tagged rows, missing and extra columns", () => {
    const invalid = ["", " ", "0", "-1", "1.5", "1e2", "2x", "NaN", "9007199254740992"];
    const list = [
      ...invalid.map((rank) => ["猫", rank, "ねこ", "名詞"].join("\t")),
      "猫\t1",
      "猫\t1\t \t名詞",
      "<num>\t2\tねこ\t名詞",
      " \t3\tねこ\t名詞",
      "猫\t4\tねこ\t名詞\textra",
    ].join("\n");
    expect(parseVideoFrequencyList(list, "anime").ranks.size).toBe(0);
    expect(parseVideoFrequencyList("猫\t1\tねこ\n猫\t2\tねこ\t ", "conversation").ranks.size).toBe(
      0,
    );
  });
});
