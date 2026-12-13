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
  expect(tokenStateLookupTerms(formula!)).toEqual(["御免なさい"]);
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
