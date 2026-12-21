// @vitest-environment node
// ---------------------------------------------------------------------------
// Subtitle segmentation over real UniDic and the bundled expression list.
// ---------------------------------------------------------------------------
//
// Each line of segmentation-corpus.txt is a subtitle and the clickable units
// SubJap must show for it. Nominal compounds are not merged here: they need
// an installed JMdict pack.

import { describe, expect, it } from "vitest";
import { tokenCanonicalKey, tokenStateLookupTerms, type Token } from "@/core/types";
import { frequencyTerm } from "@/core/frequency-term";
import { formatMigakuSentence } from "@/mining/migaku";
import { describeUnits, readCorpus, segment, tokenizer } from "./corpus-pipeline";
import { VocabularyIndex } from "./vocabulary";
import predicates from "@/dictionary/predicate-spellings.json";
import { tokenizeCue } from "./cue";
import { lexicalCandidateAt } from "./lexical-candidate";
import corpus from "./segmentation-corpus.txt?raw";

describe("subtitle segmentation", () => {
  it("retrieves earlier vocabulary spellings without a previous cue", () => {
    const [pronoun, , adjective] = segment("おまえもでかけなったなぁ");
    const index = new VocabularyIndex(tokenizer);
    for (const form of ["お前", "出かける", "懸かる"]) index.add(form);
    expect(index.terms(pronoun!)).toContain("お前");
    expect(index.terms(adjective!)).toEqual(["でかい"]);
    index.add("デカい");
    index.add("デカイ");
    expect(index.terms(adjective!)).toEqual(["でかい", "デカい", "デカイ"]);
    expect(adjective?.reading).toBe("でかけ");
    expect(index.terms(segment("一緒にでかけた").at(-1)!)).toContain("出かける");
    expect(index.terms(segment("御前会議")[0]!)).not.toContain("お前");
    expect(index.terms(segment("かかる")[0]!)).not.toContain("懸かる");
    index.add("オマエ");
    expect(index.termsForForm("おまえ")).toContain("オマエ");
    expect(index.termsForForm("お前")).toContain("御前");
  });

  it("keeps an ambiguous kana import and conjugated forms out of unrelated keys", () => {
    const index = new VocabularyIndex(tokenizer);
    for (const form of ["はし", "出かけた", "行ける"]) index.add(form);
    expect(index.termsForForm("橋")).not.toContain("はし");
    expect(index.termsForForm("箸")).not.toContain("はし");
    expect(index.termsForForm("出掛ける")).not.toContain("出かけた");
    expect(index.termsForForm("行く")).not.toContain("行ける");
  });

  it("retrieves saved predicates across scripts only with lexical evidence", () => {
    const index = new VocabularyIndex(tokenizer);
    for (const form of ["たべる", "うれしい", "援ける", "叶う", "敵う", "適う", "撮る"]) index.add(form);
    expect(index.terms(segment("食べた")[0]!)).toContain("たべる");
    expect(index.termsForForm("嬉しい")).toContain("うれしい");
    expect(index.terms(segment("助けて")[0]!)).toContain("援ける");
    expect(index.terms(segment("夢がかなった").at(-1)!)).toEqual(["叶う", "かなう"]);
    expect(index.termsForForm("かなう")).not.toContain("叶う");
    expect(index.terms(segment("彼には敵わない").at(-1)!)).not.toContain("叶う");
    expect(index.terms(segment("席をとった").at(-1)!)).not.toContain("撮る");
  });

  it("can retrieve every verified spelling from either script after a dictionary update", () => {
    const index = new VocabularyIndex(tokenizer);
    for (const forms of predicates) for (const form of forms) index.add(form);
    for (const forms of predicates) {
      for (const form of forms) {
        expect(index.termsForForm(form), form).toEqual(expect.arrayContaining(forms));
      }
    }
  }, 30_000);

  it.each(readCorpus(corpus, "segmentation-corpus.txt"))(
    "$text (line $line)",
    ({ text, expected }) => {
      // An identity is checked only where the corpus gives one.
      expect(describeUnits(segment(text), expected, tokenCanonicalKey)).toBe(expected);
    },
  );
});

describe("lexical candidates before verb grouping", () => {
  const prefix: Token = { surface: "お", reading: "お", lemma: "御", partOfSpeech: ["接頭辞"] };
  const verb: Token = {
    surface: "いでよ", reading: "いでよ", lemma: "出でる", dictionaryForm: "いでる",
    partOfSpeech: ["動詞"], conjugationForm: "命令形", lookupTerms: ["いでる", "出でる", "いでよ"],
  };

  it("keeps the original analysis unless spelling, reading and morphology agree", () => {
    for (const tokens of [
      [], [prefix], [verb], [prefix, { ...verb, reading: "" }],
      [prefix, { ...verb, reading: "いてよ" }],
      [prefix, { ...verb, surface: "井出よ" }],
      [prefix, { ...verb, conjugationForm: "終止形" }],
      [prefix, { ...verb, partOfSpeech: ["名詞"] }],
      [prefix, { surface: " ", lemma: " ", reading: "", partOfSpeech: ["空白"] }, verb],
    ]) {
      expect(lexicalCandidateAt(tokens, 0)).toBeNull();
    }
  });

  it("does not mutate cached morphemes or count the detached particle twice", () => {
    const cached = [prefix, verb];
    const original = structuredClone(cached);
    const tokenizer = { tokenize: () => cached };
    expect(lexicalCandidateAt(cached, 0)).toMatchObject({
      start: 0, end: 2, reason: "detached-particle",
    });
    for (const text of ["おい\nでよ", "おいでよ", "お\nいでよ"]) {
      const tokens = tokenizeCue(text, tokenizer);
      expect(tokens.map((token) => token.surface).join("")).toBe(text);
      expect(tokens[0]?.components?.map((part) => part.surface.replaceAll("\n", ""))).toEqual([
        "お", "いで",
      ]);
      expect(tokens[1]).toMatchObject({
        surface: "よ", startOffset: text.length - 1, endOffset: text.length, partOfSpeech: ["助詞"],
      });
    }
    expect(cached).toEqual(original);
  });

  it("preserves UTF-16 offsets, the mining target and the noun's independent keys", () => {
    const text = "🍵遊びにおい\nでよ";
    const tokens = segment(text);
    const spans = tokens.map((token, index) => ({ index, token, wordState: null }));
    const selected = spans.find((span) => span.token.canonicalKey === "お出で");
    if (!selected) throw new Error("Missing invitation in the cue");
    const target = selected.token;
    expect(target).toMatchObject({
      surface: "おい\nで", startOffset: 5, endOffset: 9, dictionaryForm: "おいで",
      reading: "おいで", dictionaryReading: "おいで",
      components: [
        { surface: "お", startOffset: 5, endOffset: 6 },
        { surface: "い\nで", startOffset: 6, endOffset: 9, reading: "いで" },
      ],
    });
    expect(tokenStateLookupTerms(target)).toEqual(["お出で", "おいで"]);
    expect(frequencyTerm(target)).toBe("おいで\tおいで\tお出で\t名詞");
    const html = formatMigakuSentence({ cue: { id: "1", text, start: 0, end: 1 }, spans }, selected);
    expect(html).toContain('<span class="target">おい<br>で</span><span>よ</span>');
    expect(html.replace("<br>", "\n").replace(/<[^>]+>/gu, "")).toBe(text);
  });
});

describe("なきゃ after a て auxiliary", () => {
  it.each([
    ["持ってなきゃ\nいけない", "て", "action en cours", "obligation"],
    ["持ってなきゃ いけない", "て", "action en cours", "obligation"],
    ["安静にしてなきゃダメだ", "て", "action en cours", "obligation"],
    ["させてもらわなきゃならない", "てもらわ", "faveur reçue", "obligation"],
    ["していかなきゃいけません", "ていか", "évolution", "forme polie"],
    ["殺されてなきゃいいけど", "て", "état résultant", "condition négative"],
    ["いてくれなきゃ 困る", "てくれ", "faveur", "condition négative"],
    ["やってみなきゃ", "てみ", "essayer", "suite sous-entendue"],
    ["寝てなきゃ！", "て", "état résultant", "suite sous-entendue"],
  ])("separates the auxiliary meaning and the condition in %s", (text, link, meaning, label) => {
    const token = segment(text).find(t => t.surface.endsWith("なきゃ"))!;
    expect(token.grammar?.slice(-2)).toMatchObject([
      { surface: link, label: expect.stringContaining(meaning) },
      { surface: "なきゃ", label: expect.stringContaining(label) },
    ]);
    expect(token.grammar?.at(-2)?.label).not.toContain("négation");
    expect(token.segments?.join("")).toBe(token.surface);
  });

  it("keeps the following obligation word and its key across a visual break", () => {
    const [head, tail] = segment("持ってなきゃ\nいけない");
    expect(head).toMatchObject({ surface: "持ってなきゃ", endOffset: 6, reading: "もってなきゃ" });
    expect(tail).toMatchObject({ surface: "いけない", startOffset: 7 });
    expect(tokenStateLookupTerms(head!)).toEqual(["持つ"]);
    expect(tokenStateLookupTerms(tail!)).toContain("行けない");
  });

  it("leaves ordinary negation attached to the auxiliary", () => {
    expect(segment("読んでない")[0]?.grammar).toMatchObject([
      { surface: "でない", label: "action en cours / état résultant, négation" },
    ]);
  });
});

describe("colloquial negative of たい", () => {
  it.each([
    ["見たくねえ", "みたくねえ", "見る"],
    ["裏切りたくねえ", "うらぎりたくねえ", "裏切る"],
    ["やり合いたくねえ", "やりあいたくねえ", "遣り合う"],
  ])("keeps the identity and polarity of the standard form for %s", (text, reading, key) => {
    const [oral] = segment(text);
    const [standard] = segment(text.replace(/ねえ$/u, "ない"));
    expect(oral).toMatchObject({
      reading, lemma: key, grammar: [{ surface: "たくねえ", label: "souhait, négation" }],
    });
    expect(tokenStateLookupTerms(oral!)).toEqual(tokenStateLookupTerms(standard!));
    expect(frequencyTerm(oral!)).toBe(frequencyTerm(standard!));
    expect(oral!.components?.at(-1)).toMatchObject({
      surface: "ねえ", dictionaryForm: "ない", reading: "ねえ", dictionaryReading: "ない",
    });
  });

  it("keeps a visual break in the target without rewriting the cached particle", () => {
    const [verb, want] = segment("見たく")[0]!.components!;
    const particle = segment("いいねえ").at(-1)!;
    expect(particle.partOfSpeechDetails).toContain("終助詞");
    const cached = [verb!, want!, particle].map(t => Object.freeze(t));
    const text = "見たく\nねえ";
    const tokens = tokenizeCue(text, { tokenize: () => cached });
    expect(tokens).toHaveLength(1);
    expect(tokens[0]).toMatchObject({ surface: text, startOffset: 0, endOffset: 6 });
    expect(cached[2]).toBe(particle);
    const spans = tokens.map((token, index) => ({ index, token, wordState: null }));
    const html = formatMigakuSentence({ cue: { id: "1", text, start: 0, end: 1 }, spans }, spans[0]!);
    expect(html).toContain('<span class="target">見たく<br>ねえ</span>');
  });
});
