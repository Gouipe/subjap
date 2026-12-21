import { expect, it, vi } from "vitest";
import type { DictionaryEntry, Token } from "@/core/types";
import { LexicalPipeline } from "./pipeline";

function noun(surface: string, reading: string, startOffset: number): Token {
  return {
    surface,
    reading,
    lemma: surface,
    partOfSpeech: [reading ? "名詞" : "空白"],
    startOffset,
    endOffset: startOffset + surface.length,
  };
}

const entry: DictionaryEntry = {
  headword: "日本語",
  reading: "にほんご",
  partOfSpeech: ["n"],
  senses: [],
  common: true,
};
const nouns = { 日本語: [entry] };
const empty = async () => ({});
const tokens = [noun("日本", "にほん", 0), noun("\n", "", 2), noun("語", "ご", 3)];

it("preserves display offsets and components across a soft break only", async () => {
  const pipeline = new LexicalPipeline(async () => nouns, empty);
  const [line] = await pipeline.resolve([{ tokens }]);
  expect(line?.tokens).toMatchObject([
    {
      surface: "日本\n語",
      canonicalKey: "日本語",
      reading: "にほんご",
      startOffset: 0,
      endOffset: 4,
      components: tokens,
    },
  ]);
  for (const boundary of [" ", "\n\n"]) {
    const separate = [tokens[0]!, noun(boundary, "", 2), noun("語", "ご", 2 + boundary.length)];
    expect(await pipeline.resolve([{ tokens: separate }])).toEqual([{ tokens: separate }]);
  }
});

it("isolates old in-flight dictionary responses after switching packs", async () => {
  let finish!: (value: typeof nouns) => void;
  const previous = new Promise<typeof nouns>((resolve) => {
    finish = resolve;
  });
  const fetch = vi.fn().mockReturnValueOnce(previous).mockResolvedValue({});
  const pipeline = new LexicalPipeline(fetch, empty);
  const old = pipeline.resolve([{ tokens }]);
  pipeline.invalidatePack();
  finish(nouns);
  await old;
  expect(await pipeline.resolve([{ tokens }])).toEqual([{ tokens }]);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("keeps the original units on a temporary lookup failure and retries", async () => {
  const fetch = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(nouns);
  const report = vi.fn();
  const pipeline = new LexicalPipeline(fetch, empty, report);
  expect(await pipeline.resolve([{ tokens }])).toEqual([{ tokens }]);
  expect(report).toHaveBeenCalledOnce();
  expect((await pipeline.resolve([{ tokens }]))[0]?.tokens).toHaveLength(1);
});
