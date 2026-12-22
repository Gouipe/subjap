// @vitest-environment node
// Exercise both sides of frequency:batch with real UniDic tokens. Only the
// Anime list is bundled. Conversation tests use synthetic entries and ranks.

import { describe, expect, it } from "vitest";
import { resolveEnglishReading } from "./english-reading";
import { CueReadings, withChosenReading } from "./cue-readings";
import { lookupTokenReadings } from "./token-lookup";
import { HONORIFIC_NOUNS } from "@/core/honorifics";
import { frequencyTerm } from "@/core/frequency-term";
import type { DictionaryEntry, Token } from "@/core/types";
import { mergeDictionaryCompounds } from "@/dictionary/compound";
import {
  matchVideoTerm,
  parseFrequencyList,
  parseVideoFrequencyList,
  rankVideoTerm,
  type VideoFrequencyIndex,
} from "@/dictionary/frequency";
import { describeUnits, readCorpus, segment } from "@/tokenizer/corpus-pipeline";
import corpus from "./frequency-corpus.txt?raw";
import jitenList from "../../public/frequency/jiten-anime-top20000.tsv?raw";
import jpdbList from "../../public/frequency/jpdb-v2.2-top10000.tsv?raw";
import frequencyList from "../../public/frequency/anime-unidic.tsv?raw";

const anime = parseVideoFrequencyList(frequencyList, "anime");

// Stand in for an installed JMdict pack independently of either frequency list.
const compounds: Record<string, DictionaryEntry[]> = {};
const nounRows: string[] = [];
for (const [headword, reading] of [
  ...HONORIFIC_NOUNS,
  ["お前", "おまえ"], ["ご飯", "ごはん"], ["お決まり", "おきまり"], ["お出で", "おいで"],
] as const) {
  (compounds[headword] ??= []).push({
    headword,
    reading,
    partOfSpeech: ["名詞"],
    senses: [],
    common: true,
  });
  if (!HONORIFIC_NOUNS.has(headword)) continue;
  nounRows.push(`${headword.slice(1)}\t99\t${reading.slice(1)}\t名詞`);
}
const nouns = parseVideoFrequencyList(nounRows.join("\n"), "conversation");

function shownRank(token: Token, index: VideoFrequencyIndex): string {
  const term = frequencyTerm(token);
  return String((term && rankVideoTerm(term, index)) ?? "-");
}

describe("Anime subtitle frequency", () => {
  it.each(readCorpus(corpus, "frequency-corpus.txt"))(
    "$text (line $line)",
    ({ text, expected }) => {
      const units = mergeDictionaryCompounds(segment(text), compounds);
      const actual = describeUnits(units, expected, (token) => {
        const rank = shownRank(token, anime);
        const term = frequencyTerm(token);
        const match = term && matchVideoTerm(term, nouns);
        if (!match || !match.base) return rank;
        expect(match.rank).toBe(99);
        return `${rank}(${match.base})`;
      });
      expect(actual).toBe(expected);
    },
  );

  it("requires a unique English clue and two strong ranks, with manual choices taking priority", async () => {
    const original = segment("よかったら俺の階に遊びに来る？").find(t => t.surface === "階")!;
    const entries = ["かい", "きざはし"].map((reading, index) => ({
      headword: "階", reading, common: !index, partOfSpeech: ["n"],
      senses: [{ glosses: index ? ["stairs"] : ["storey", "floor", "stairs"] }],
    }));
    const jpdb = parseFrequencyList(jpdbList).find(e => e.key === "階")!.readings!;
    const jiten = parseFrequencyList(jitenList).find(e => e.key === "階")!.readings!;
    const resolve = (english: string, ranks = jpdb, token = original) =>
      resolveEnglishReading(token, entries, english, async () => ({ jpdb: ranks, jiten }));
    expect(await resolveEnglishReading(original, entries, "floor", async () => ({ jpdb }))).toBe(original);
    expect(await resolveEnglishReading(original, entries, "floor", async () => ({
      jpdb, jiten: { ...jiten, きざはし: 15000 },
    }))).toBe(original);
    const floor = await resolve("You wanna come to my floor for a bit?");
    expect(floor).toMatchObject({ reading: "かい", dictionaryReading: "かい" });
    expect(floor.manualReading).toBeUndefined();
    expect(shownRank(floor, anime)).toBe("1582");
    expect((await lookupTokenReadings(floor, () => entries, () => null)).entry?.reading).toBe("かい");
    for (const clue of ["", "flooring", "stairs", "floor and stairs", "Come over"]) {
      expect(await resolve(clue)).toBe(original);
    }
    const uncertain: Record<string, number>[] = [{}, { かい: 5001 }, { ...jpdb, きざはし: 9999 }];
    for (const ranks of uncertain) {
      expect(await resolve("floor", ranks)).toBe(original);
    }
    const manual = withChosenReading(original, "きざはし");
    expect(await resolve("floor", jpdb, manual)).toBe(manual);
  });

  it("keeps the original rank of 階 until the learner selects the floor reading", async () => {
    const original = segment("よかったら俺の階に遊びに来る？").find(t => t.surface === "階")!;
    const entries = ["かい", "きざはし"].map((reading, index) => ({
      headword: "階", reading, common: !index, partOfSpeech: ["n"],
      senses: [{ glosses: [index ? "stairs" : "floor"] }],
    }));
    const lookup = (t: Token) => lookupTokenReadings(t, () => entries, () => null);
    const { entry, choices } = await lookup(original);
    expect(entry?.reading).toBe("きざはし");
    expect(shownRank(original, anime)).toBe("6576");
    const floor = choices.find(c => c.token.reading === "かい")!;
    expect(shownRank(floor.token, anime)).toBe("1582");
    const memory = new CueReadings();
    const cue = { id: "1", text: "階と階", start: 5, end: 6 };
    memory.setSession("episode A");
    memory.remember(cue, { ...floor.token, startOffset: 2, endOffset: 3 });
    const repeated = [0, 2].map(startOffset => ({ ...original, startOffset, endOffset: startOffset + 1 }));
    const replay = (line = cue) => memory.restore(line, repeated).map(t => shownRank(t, anime));
    memory.setSession("episode A");
    expect(replay({ ...cue, end: 7 })).toEqual(["6576", "1582"]);
    expect(replay({ ...cue, id: "2", start: 11 })).toEqual(["6576", "6576"]);
    memory.setSession("episode B");
    expect(replay()).toEqual(["6576", "6576"]);
    expect((await lookup(floor.token)).entry?.senses[0]?.glosses).toEqual(["floor"]);
    expect(shownRank(original, anime)).toBe("6576");
  });

  it("does not give an explicitly chosen わたくし the rank of わたし", () => {
    const pronoun = segment("私は")[0]!;
    expect(shownRank(pronoun, anime)).toBe("31");
    expect(shownRank(withChosenReading(pronoun, "わたくし"), anime)).toBe("1234");
    expect(shownRank(withChosenReading(pronoun, "わたし"), anime)).toBe("31");
  });

  it("labels fallback expressions while leaving the short-unit ranking intact", () => {
    const rank = (word: string) => matchVideoTerm(frequencyTerm(segment(word)[0]!)!, anime);
    expect(rank("どうでもいい")).toEqual({ rank: 1083, jiten: true });
    expect(rank("お願いします")).toEqual({ rank: 533, jiten: true });
    expect(rank("あんた")).toEqual(rank("あなた"));
    expect(rank("捕れた")).toEqual({ rank: 145 });
  });

  it("uses a stable batch key for every inflection of the same word", () => {
    const key = (word: string) => {
      const units = segment(word);
      expect(units, word).toHaveLength(1);
      return units[0] && frequencyTerm(units[0]);
    };
    for (const [base, inflected] of [
      ["撮る", "撮った"],
      ["食べる", "食べたい"],
      ["信じる", "信じろ"],
      ["言う", "言った"],
      ["空気を読む", "空気読んだ"],
      ["きれい", "きれいだ"],
    ] as const) {
      expect(key(base)).toBeDefined();
      expect(key(base), base).toEqual(key(inflected));
    }
    expect(key("撮る")).not.toEqual(key("取る"));
  });
});

describe("Conversation subtitle frequency (synthetic ranks)", () => {
  const spoken = parseVideoFrequencyList(
    [
      "私\t11\tわたし\t代名詞",
      "私\t12\tわたくし\t代名詞",
      "辛い\t13\tつらい\t形容詞",
      "辛い\t14\tからい\t形容詞",
      "信ずる\t15\tしんずる\t動詞",
      "感ずる\t16\tかんずる\t動詞",
      "中\t17\tなか\t名詞",
      "中\t18\tちゅう\t名詞",
      "中\t19\tちゅう\t接尾辞",
      "取る\t20\tとる\t動詞",
      "未だ\t21\tまだ\t副詞",
      "未だ\t22\tいまだ\t副詞",
      "良い\t23\tよい\t形容詞",
      "いる\t24\tいる\t動詞",
      "居る\t25\tいる\t動詞",
      "出来る\t26\tできる\t動詞",
      "奇麗\t27\tきれい\t形状詞",
      "見付ける\t28\tみつける\t動詞",
      "気付く\t29\tきづく\t動詞",
      "凄い\t30\tすごい\t形容詞",
      "で\t31\tで\t接続詞",
      "何\t32\tなに\t代名詞",
      "何\t33\tなん\t名詞",
      "読む\t34\tよむ\t動詞",
      "空気\t35\tくうき\t名詞",
      "皆\t36\tみな\t名詞",
      "言う\t37\tいう\t動詞",
    ].join("\n"),
    "conversation",
  );

  it.each([
    ["私は", "11|-"],
    ["わたくしです", "12|-"],
    ["あたし", "-"],
    ["つらい", "13"],
    ["からい料理", "14|-"],
    ["信じられない", "15"],
    ["信ぜよ", "15"],
    ["感じさせる", "16"],
    ["部屋の中", "-|-|17"],
    ["世界中", "-|19"],
    ["取る", "20"],
    ["捕れた！", "20|-"],
    ["撮った", "20"],
    ["まだだ", "21|-"],
    ["未だに", "22|-"],
    ["いまだに", "22|-"],
    ["いい", "23"],
    ["いる", "25"],
    ["できる", "26"],
    ["きれいだ", "27"],
    ["キレイ", "27"],
    ["みつけた", "28"],
    ["きづいた", "29"],
    ["スゴイ", "30"],
    ["じゃあ", "-"],
    ["なんで", "-"],
    ["空気読んだ", "-"],
    ["みんな", "36"],
    ["云う", "37"],
  ])("%s", (text, expected) => {
    expect(
      segment(text)
        .map((token) => shownRank(token, spoken))
        .join("|"),
    ).toBe(expected);
  });
});
