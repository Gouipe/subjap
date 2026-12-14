import { tokenCanonicalKey, type Token, type WordState } from "./types";

interface Formula {
  head: string;
  reading: string;
  base: string;
  variants: string[];
  prefix?: RegExp;
  manualIgnoreOnly?: boolean;
}

// Reviewed JMdict senses, not a productive suffix rule. Check the other
// spellings for conflicts only. They cannot establish knowledge of the base.
const thanks = {
  base: "ありがとう",
  variants: ["有難う", "有り難う", "有りがとう"],
  prefix: /(?:どうも|毎度|まいど|誠に|まことに)$/u,
};
const formulas = new Map<string, Formula>([
  // 1586820 → 1541040 / 2845468
  [
    "ありがとうございます",
    { ...thanks, head: "有難うございます", reading: "ありがとうございます" },
  ],
  [
    "ありがとうございました",
    { ...thanks, head: "有難うございました", reading: "ありがとうございました" },
  ],
  // 1612820 → 1002340
  [
    "おはようございます",
    {
      head: "お早うございます",
      reading: "おはようございます",
      base: "おはよう",
      variants: ["御早う", "お早う"],
    },
  ],
  // Only the interjection of 2036870 points to 1001720.
  [
    "お願いします",
    {
      head: "お願いします",
      reading: "おねがいします",
      base: "お願い",
      variants: ["御願い"],
      prefix: /(?:よろしく|宜しく)$/u,
      manualIgnoreOnly: true,
    },
  ],
]);

export function politeFormula(token: Token): Formula | undefined {
  if (!token.lexicalEntry) return undefined;
  const rule = formulas.get(token.surface.replaceAll("\n", ""));
  if (
    !rule ||
    token.grammarOnly ||
    tokenCanonicalKey(token) !== rule.head ||
    token.lexicalEntry.headword !== rule.head ||
    token.reading !== rule.reading ||
    !token.lexicalEntry.senses.some((s) => s.tags?.includes(rule.manualIgnoreOnly ? "hum" : "pol"))
  ) {
    return undefined;
  }
  return rule;
}

export function inheritedFormulaState(
  token: Token,
  cueText: string,
  states: Pick<ReadonlyMap<string, WordState | null>, "get">,
): WordState | null {
  const rule = politeFormula(token);
  const start = token.startOffset;
  if (
    !rule ||
    start === undefined ||
    token.endOffset === undefined ||
    start < 0 ||
    cueText.slice(start, token.endOffset) !== token.surface
  )
    return null;
  // Only whitespace can join a longer expression. Punctuation, dialogue
  // markers and speaker labels interrupt it, as does a new cue.
  if (rule.prefix?.test(cueText.slice(0, start).replace(/\s/gu, ""))) return null;

  const state = states.get(rule.base);
  if (
    !state ||
    state.key !== rule.base ||
    state.source === "default" ||
    (state.status !== "known" && state.status !== "ignored")
  )
    return null;
  if (rule.manualIgnoreOnly && (state.status !== "ignored" || state.source !== "manual"))
    return null;
  for (const key of rule.variants) {
    const other = states.get(key);
    if (other === undefined || (other && other.status !== state.status)) return null;
  }
  return { key: rule.head, source: "default", status: state.status };
}
