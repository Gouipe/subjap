// @vitest-environment node
import { expect, it } from "vitest";
import { segment } from "@/tokenizer/corpus-pipeline";
import { effectiveWordState } from "./frequency";
import { politeFormula } from "./polite-formulas";
import { tokenStateLookupTerms, tokenVocabularyKey, type WordState } from "./types";

function vocabulary() {
  const states = new Map<string, WordState | null>();
  for (const key of ["ありがとう", "おはよう"]) {
    states.set(key, { key, source: "import", status: "known" });
  }
  states.set("お願い", { key: "お願い", source: "manual", status: "ignored" });
  for (const key of ["御願い", "御早う", "お早う", "有難う", "有り難う", "有りがとう"]) {
    states.set(key, null);
  }
  return states;
}

it.each([
  ["駅までお願いします。", "お願いします", "ignored"],
  ["本当にありがとう\nございます！", "有難うございます", "known"],
  ["昨日はありがとうございました。", "有難うございました", "known"],
  ["先生、おはようございます！", "お早うございます", "known"],
  ["よろしく！\n（店員）お願いします", "お願いします", "ignored"],
])("derives only the displayed formula in %s", (text, key, status) => {
  const token = segment(text).find((t) => t.lemma === key);
  if (!token) throw new Error("Missing token");
  const states = vocabulary();
  expect(effectiveWordState(token, null, 0, states, text)).toEqual({
    key,
    source: "default",
    status,
  });
  expect(states.has(key)).toBe(false);
  expect(tokenStateLookupTerms(token)).not.toContain(politeFormula(token)?.base);
});

it.each([
  "よろしく お願いします",
  "宜しく　お願いします",
  "どうも\nありがとうございます",
  "毎度 ありがとうございます",
  "誠に ありがとうございました",
  "失礼します",
  "なんでも",
  "どうしても",
  "お帰りなさい",
  "それでも",
  "どうでもいい",
])("does not extend the rule to %s", (text) => {
  const states = vocabulary();
  for (const key of ["失礼", "なんで", "どうして", "帰り", "それ", "どう"]) {
    states.set(key, { key, status: "known", source: "import" });
  }
  for (const token of segment(text)) {
    if (token.lexicalEntry) expect(effectiveWordState(token, null, 0, states, text)).toBeNull();
  }
});

it("resolves each occurrence independently, including visual spaces", () => {
  const text = "お願いします！ よろしく お願いします";
  const forms = segment(text).filter((t) => t.surface === "お願いします");
  expect(forms.map((t) => effectiveWordState(t, null, 0, vocabulary(), text)?.status)).toEqual([
    "ignored",
    undefined,
  ]);
});

it("protects the formula, its cards and pending mines, even against manual ignore", () => {
  const key = "お願いします";
  const token = segment(key)[0];
  if (!token) throw new Error("Missing token");
  const states = vocabulary();
  for (const status of ["unknown", "learning", "ignored", "known"] as const) {
    const stored: WordState = { key, status, source: "import" };
    expect(effectiveWordState(token, stored, 0, states, key)).toBe(stored);
  }
  expect(effectiveWordState(token, null, 1, states, key)).toBeNull();
  for (const status of ["known", "ignored"] as const) {
    states.set("お願い", { key: "お願い", status, source: "import" });
    expect(effectiveWordState(token, null, 0, states, key)).toBeNull();
  }
});

it("requires a verified reading, exact base, complete context and consistent states", () => {
  const text = "ありがとうございます";
  const token = segment(text)[0];
  if (!token) throw new Error("Missing token");
  const states = vocabulary();
  for (const cue of ["", "  ", undefined, "どうも" + text]) {
    expect(effectiveWordState(token, null, 0, states, cue)).toBeNull();
  }
  expect(politeFormula({ ...token, reading: "ありがとう" })).toBeUndefined();
  expect(politeFormula({ ...token, lexicalEntry: undefined })).toBeUndefined();
  states.set("有難う", { key: "有難う", status: "unknown", source: "manual" });
  expect(effectiveWordState(token, null, 0, states, text)).toBeNull();
  states.delete("有難う");
  expect(effectiveWordState(token, null, 0, states, text)).toBeNull();
  states.set("有難う", { key: "有難う", status: "known", source: "import" });
  states.delete("ありがとう");
  expect(effectiveWordState(token, null, 0, states, text)).toBeNull();
});

it("keeps the vocabulary cache for duration independent of other かかる spellings", () => {
  const duration = segment("何分かかるんだ これ?").find((t) => t.surface === "かかる");
  if (!duration) throw new Error("Missing duration token");
  expect(tokenStateLookupTerms(duration)).toEqual(["掛かる", "かかる"]);
  for (const form of ["架かる", "係る", "懸かる", "罹る"]) {
    const token = segment(form)[0];
    if (!token) throw new Error("Missing token");
    expect(tokenVocabularyKey(token)).toBe(form);
    expect(tokenStateLookupTerms(token)).toEqual([form]);
  }
});
