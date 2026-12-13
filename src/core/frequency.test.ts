import { describe, expect, it } from "vitest";
import {
  getFrequencyHighlight,
  isDefaultIgnoredToken,
  isNonLexicalToken,
  isSingleMiningCandidate,
  frequencyThresholds,
} from "@/core/frequency";

describe("isNonLexicalToken", () => {
  const nonLexical = (surface: string) =>
    isNonLexicalToken({ surface, partOfSpeech: [] });

  it("treats quotes, dashes and symbols as non-lexical without relying on POS", () => {
    for (const surface of ['"', "“", "”", "—", "——", "―", "〜", "ー", "ーー", "♪", "・", "…", " "]) {
      expect(nonLexical(surface), surface).toBe(true);
    }
  });

  it("keeps real words, including ones containing a long-vowel mark", () => {
    for (const surface of ["猫", "もし", "コーヒー", "ABC", "123"]) {
      expect(nonLexical(surface), surface).toBe(false);
    }
  });
});

describe("frequencyThresholds", () => {
  it.each([
    ["strict", 700, 350],
    ["balanced", 1_000, 500],
    ["relaxed", 1_500, 750],
  ] as const)("grows monotonically from a starter vocabulary (%s)", (mode, both, either) => {
    expect(frequencyThresholds(0, mode)).toEqual({ both, either });
    let previous = frequencyThresholds(0, mode);
    for (const known of [1, 2, 10, 399, 999, 1_000, 2_000, 10_000]) {
      const current = frequencyThresholds(known, mode);
      expect(current.both).toBeGreaterThanOrEqual(previous.both);
      expect(current.either).toBe(Math.floor(current.both / 2));
      expect(current.either).toBeGreaterThanOrEqual(previous.either);
      previous = current;
    }
  });

  it("disables hints for malformed vocabulary counts", () => {
    for (const count of [-1, 0.1, NaN, Infinity]) {
      expect(frequencyThresholds(count, "balanced")).toEqual({ both: 0, either: 0 });
    }
  });
});

describe("getFrequencyHighlight", () => {
  const limits = frequencyThresholds(2_000, "balanced");
  const highlight = (anime?: number, conversation?: number) =>
    getFrequencyHighlight({ wordState: null, frequencyRanks: { anime, conversation } }, limits);

  it("requires both ranks in range for green, which takes precedence over blue", () => {
    expect(highlight(3_000, 3_000)).toBe("relevant");
    expect(highlight(1, 3_000)).toBe("relevant");
    expect(highlight(3_000, 1)).toBe("relevant");
    expect(highlight(3_000, 3_001)).toBe("unknown");
    expect(highlight(3_001, 3_000)).toBe("unknown");
  });

  it("accepts either very frequent rank for blue, even without the other list", () => {
    for (const other of [3_001, undefined, NaN, Infinity, 1.5, 0, -1]) {
      expect(highlight(1_500, other)).toBe("near");
      expect(highlight(other, 1_500)).toBe("near");
      expect(highlight(1_501, other)).toBe("unknown");
      expect(highlight(other, 1_501)).toBe("unknown");
      expect(highlight(other, other)).toBe("unknown");
    }
    expect(getFrequencyHighlight({ wordState: null }, limits)).toBe("unknown");
  });

  it("respects known, ignored, learning, explicitly unknown and existing cards", () => {
    const frequencyRanks = { anime: 1, conversation: 1 };
    for (const status of ["known", "ignored", "learning", "unknown"] as const) {
      const wordState = { key: "x", status, source: "import" } as const;
      const span = { wordState, frequencyRanks };
      expect(getFrequencyHighlight(span, limits)).toBe(status === "unknown" ? "relevant" : status);
      const withCard = status === "unknown" ? "learning" : status;
      expect(getFrequencyHighlight({ ...span, ankiNoteCount: 2 }, limits)).toBe(withCard);
      expect(getFrequencyHighlight({ ...span, minedLater: true }, limits)).toBe(withCard);
    }
    expect(getFrequencyHighlight({ wordState: null, ankiNoteCount: 1 }, limits)).toBe("learning");
  });

  it("accepts exactly one green or blue word when every other word is white", () => {
    expect(
      isSingleMiningCandidate(["known", "relevant", "ignored", null]),
    ).toBe(true);
    expect(isSingleMiningCandidate(["known", "near", null])).toBe(true);
    expect(
      isSingleMiningCandidate(["known", "relevant", "learning", null]),
    ).toBe(false);
    expect(isSingleMiningCandidate(["known", "relevant", "unknown"])).toBe(
      false,
    );
    expect(isSingleMiningCandidate(["known", "relevant", "near"])).toBe(false);
  });
});

describe("isDefaultIgnoredToken", () => {
  it("ignore les cris en kana qu’UniDic classe en adverbe ou en nom (ううっ, おっ)", () => {
    const cries: [string, string][] = [
      ["ううっ", "副詞"],
      ["ぐうっ", "副詞"],
      ["おっ", "名詞"],
      ["ちょっ", "副詞"],
      ["フッ", "副詞"],
    ];
    for (const [surface, pos] of cries) {
      expect(isDefaultIgnoredToken({ surface, partOfSpeech: [pos] }), surface).toBe(true);
    }
  });

  it("garde les mots qui ne finissent pas par っ", () => {
    for (const surface of ["ちょっと", "やっぱり", "ったく", "行っ"]) {
      expect(isDefaultIgnoredToken({ surface, partOfSpeech: ["副詞"] }), surface).toBe(false);
    }
  });
});
