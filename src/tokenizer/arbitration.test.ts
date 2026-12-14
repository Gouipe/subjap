// @vitest-environment node
import { expect, it, vi } from "vitest";
import { frequencyTerm } from "@/core/frequency-term";
import { tokenStateLookupTerms } from "@/core/types";
import { lookupTokenDictionaryEntry } from "@/dictionary/token-lookup";
import { arbitrate } from "./arbitration";
import { segment } from "./corpus-pipeline";

it("keeps modal grammar separate from the predicate across a visual break", () => {
  const tokens = segment("遅れるかも\nしれん");
  expect(tokens.map(t => t.surface)).toEqual(["遅れる", "かも\nしれん"]);
  const modal = tokens[1]!;
  expect(modal).toMatchObject({
    startOffset: 3, endOffset: 9, grammarOnly: true,
    grammar: [{ label: "possibilité" }],
  });
  expect(frequencyTerm(modal)).toBeUndefined();
  expect(tokenStateLookupTerms(modal)).not.toContain("知れる");
});

it("uses the chosen entry independently of installed packs", async () => {
  const lookup = vi.fn(() => null);
  const [formula] = segment("ごめんなさい");
  expect((await lookupTokenDictionaryEntry(formula!, lookup, lookup))?.headword).toBe("御免なさい");
  expect(lookup).not.toHaveBeenCalled();
  expect(tokenStateLookupTerms(formula!)).toEqual(["御免なさい", "ごめんなさい"]);
});

it.each([
  ["もしかして 例の…", "若しかして", "もしかして"],
  ["それとも", "其れとも", "それとも"],
  ["いつも", "何時も", "いつも"],
  ["そういう人", "そう言う", "そういう"],
  ["ごめんなさい", "御免なさい", "ごめんなさい"],
  ["どういうこと", "どう言う", "どういう"],
  ["どうして", "如何して", "どうして"],
  ["それだけ", "其れ丈", "それだけ"],
  ["すみません", "済みません", "すみません"],
  ["お疲れさま", "お疲れ様", "お疲れさま"],
  ["こういう本", "こう言う", "こういう"],
  ["もし\nかして", "若しかして", "もしかして"],
])("recovers the exact legacy spelling of %s", (text, head, alias) => {
  const token = segment(text)[0]!;
  expect(tokenStateLookupTerms(token)).toEqual([head, alias]);
});

it("never inherits a homophone, unrelated reading or component", () => {
  // なんで also belongs to なので, outside the arbitration candidates.
  expect(tokenStateLookupTerms(segment("なんでだ？")[0]!)).toEqual(["何で"]);
  const token = segment("もしかして")[0]!;
  for (const surface of ["若しかして", "もし", "もし かして", ""]) {
    expect(tokenStateLookupTerms({ ...token, surface })).toEqual(["若しかして"]);
  }
  expect(tokenStateLookupTerms({ ...token, lexicalEntry: undefined })).toEqual(["若しかして"]);
});

it("preserves boundaries, incompatible readings and cached objects", () => {
  expect(arbitrate([])).toEqual([]);
  for (const text of ["（ごめんなさい）", "ごめん なさい", "ごめん、なさい"]) {
    expect(segment(text).some(t => t.lexicalEntry)).toBe(false);
  }
  const parts = segment("ごめんなさい")[0]!.components!;
  const wrong = parts.map(t => Object.freeze({ ...t, reading: "は" }));
  const trace = vi.fn();
  expect(arbitrate(wrong, trace)).toEqual(wrong);
  expect(trace).toHaveBeenCalledWith(expect.objectContaining({ rejected: "reading" }));
  expect(arbitrate(parts)[0]?.lemma).toBe("御免なさい");
});

it.each(["いくら なんでも", "いくら\nなんでも", "いくらなんでも"])(
  "keeps the concession's reading and exact state through a visual pause in %s",
  text => {
    const [token] = segment(text);
    expect(token).toMatchObject({
      surface: text, reading: "いくらなんでも", startOffset: 0, endOffset: text.length,
    });
    expect(tokenStateLookupTerms(token!)).toEqual(["いくら何でも", "いくらなんでも"]);
  },
);

it.each(["いくら\n―なんでも", "いくら\n\nなんでも", "どうでも いい", "どうでも\n「いい」"])(
  "does not bridge unrelated fragments in %s",
  text => {
    expect(segment(text).map(t => t.lemma)).not.toContain("いくら何でも");
    expect(segment(text).map(t => t.lemma)).not.toContain("どうでも良い");
  },
);

it("distinguishes partial negation from the lexical verb", () => {
  const token = segment("勝つとは\n限らない")[1]!;
  expect(token).toMatchObject({
    grammarOnly: true, grammar: [{ label: "négation partielle" }],
  });
  expect(tokenStateLookupTerms(token)).toEqual(["とは限らない"]);
  expect(frequencyTerm(token)).toBeUndefined();
});
