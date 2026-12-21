import { readingKey } from "@/vocabulary/identity";
import { describe, expect, it } from "vitest";
import { planWithdrawal, resolveWordMetadata } from "@/vocabulary/decisions";
import { expressionWords, getFrequencyHighlight } from "@/core/frequency";
import { lexicalKeyCandidates } from "@/core/lexical-key";
import type { Token, WordState } from "@/core/types";
import { readCorpus, segment, tokenizer } from "@/tokenizer/corpus-pipeline";
import saved from "../../benchmarks/acquis.txt?raw";
import corpus from "@/tokenizer/segmentation-corpus.txt?raw";
import { VocabularyIndex } from "@/vocabulary";
import { WordStateCache } from "./word-state-cache";

function manual(key: string, status: WordState["status"], updatedAt = 1): WordState {
  return { key, status, source: "manual", updatedAt };
}

// Only the storage and message transport are simulated.
function fixture(states: WordState[], card?: string, capacity = 1_000) {
  const db = new Map(states.map(state => [state.key, state]));
  const cards = new Map(card ? [[card, { key: card, noteCount: 2 }] as const] : []);
  const pending = new Set(card ? [card] : []);
  const index = new VocabularyIndex(tokenizer);
  for (const key of [...db.keys(), ...cards.keys()]) index.add(key);
  const cache = new WordStateCache(index, capacity);

  function load(tokens: Token[]) {
    const batch = cache.batch(tokens);
    batch.apply(batch.items.map(({ key, aliases = [] }) =>
      resolveWordMetadata({ key, candidates: lexicalKeyCandidates(key, ...aliases) }, db, cards, pending),
    ));
    return batch.items.length;
  }

  function withdraw(token: Token) {
    const { key, aliases } = cache.lookup(token);
    const expected = cache.get(token)!.state;
    const plan = planWithdrawal({
      key, aliases, expected, status: cache.state(token)!.status,
      defaultStatus: cache.state(token, undefined, true)?.status,
    }, lexicalKeyCandidates(key, ...aliases).map(k => db.get(k)));
    if (plan.remove) db.delete(plan.remove);
    if (plan.put) db.set(plan.put.key, plan.put);
    cache.clear();
    load([token]);
    return plan;
  }
  return { db, cache, load, withdraw };
}

describe("subtitle vocabulary", () => {
  it.each(["manual", "import"] as const)("respects an explicit unknown expression from %s", source => {
    const wordState = { key: "空気を読む", status: "unknown" as const, source };
    expect(getFrequencyHighlight({ wordState, expressionWordsKnown: true },
      { both: 1000, either: 500 })).toBe("unknown");
  });
  it.each(["known", "ignored"] as const)("preserves %s across saved and displayed scripts", status => {
    for (const [key, cue] of [
      ["たべる", "食べました"], ["うれしい", "嬉しかった"], ["援ける", "助けた"],
    ] as const) {
      const decision: WordState = status === "known"
        ? { key, status, source: "import" } : manual(key, status);
      const { cache, load } = fixture([decision]);
      const token = segment(cue).at(-1)!;
      load([token]);
      expect(cache.state(token), cue).toEqual(decision);
    }
  });

  it("keeps a manual override ahead of an imported spelling until withdrawn", () => {
    const stored = { key: "食べる", source: "import", status: "known" } as const;
    const { cache, load, withdraw } = fixture([stored, manual("たべる", "ignored")]);
    const token = segment("食べました")[0]!;
    load([token]);
    expect(cache.state(token)?.status).toBe("ignored");
    expect(withdraw(token).remove).toBe("たべる");
    expect(cache.state(token)).toEqual(stored);
  });

  it.each(["known", "ignored"] as const)("preserves %s for explicit corpus identities", status => {
    const examples = readCorpus(corpus, "segmentation-corpus.txt").flatMap(({ text, expected }) => {
      const tokens = segment(text);
      return expected.split("|").flatMap((unit, i) => {
        const key = unit.split("=")[1];
        return key ? [{ text, key, token: tokens[i]! }] : [];
      });
    });
    expect(examples.length).toBeGreaterThan(0);
    for (const { text, token, key } of examples) {
      const { cache, load } = fixture([manual(key, status)]);
      load([token]);
      expect(cache.state(token, text), text).toMatchObject({ key, status, source: "manual" });
    }
  });

  it.each(["pronoun first", "noun first", "one batch"])("isolates readings, cards and pending mines (%s)", order => {
    const { cache, load } = fixture([manual("お前", "known")], "お前");
    const pronoun = segment("おまえもでかけなったなぁ")[0]!;
    const noun = segment("御前会議")[0]!;
    if (order === "one batch") load([pronoun, noun]);
    else if (order === "pronoun first") { load([pronoun]); load([noun]); }
    else { load([noun]); load([pronoun]); }
    expect(load([noun, pronoun])).toBe(0);
    expect(cache.get(pronoun)).toMatchObject({ state: { key: "お前" }, ankiNoteCount: 2, minedLater: true });
    expect(cache.get(noun)).toMatchObject({ state: null, ankiNoteCount: 0, minedLater: false });
    expect(getFrequencyHighlight({
      wordState: cache.state(noun), ...cache.get(noun), frequencyRanks: { anime: 1 },
    }, { both: 1000, either: 500 })).toBe("near");
  });

  it("keeps two manual readings and the historical spelling independent", () => {
    const broad = manual("御前", "known", 10);
    const pronoun = segment("おまえ")[0]!;
    const noun = segment("御前会議")[0]!;
    const narrow = manual(readingKey("御前", "ごぜん"), "ignored");
    const { cache, load, db, withdraw } = fixture([broad, narrow]);
    load([pronoun, noun]);
    expect(cache.state(noun)).toEqual(narrow);
    expect(cache.state(pronoun)).toEqual(broad);
    expect(withdraw(noun).remove).toBe(narrow.key);
    expect(db.get(broad.key)).toEqual(broad);
    expect(cache.state(noun)).toEqual(broad);
  });

  it("keeps different candidate sets separate even with the same reading and POS", () => {
    const { cache, load } = fixture([manual("オマエ", "ignored")]);
    const kana = segment("おまえ")[0]!;
    const kanji = { ...kana, surface: "お前", dictionaryForm: "お前" };
    load([kana, kanji]);
    expect(cache.state(kana)?.status).toBe("ignored");
    expect(cache.state(kanji)).toBeNull();
  });

  it("reloads after invalidation and evicts old queries", () => {
    const { db, cache, load } = fixture([], undefined, 1);
    const first = segment("食べる")[0]!;
    load([first]);
    expect(cache.state(first)).toBeNull();
    db.set("食べる", manual("食べる", "known"));
    cache.clear();
    load([first]);
    expect(cache.state(first)?.status).toBe("known");
    load([segment("見る")[0]!]);
    expect(cache.get(first)).toBeUndefined();
  });

  it.each(["known", "ignored"] as const)("withdraws only the winner over another %s decision", status => {
    const older = manual("御前", status);
    const newer = manual("お前", "known", 2);
    const { db, cache, load, withdraw } = fixture([older, newer]);
    const pronoun = segment("おまえ")[0]!;
    const noun = segment("御前会議")[0]!;
    load([pronoun, noun]);
    expect(cache.state(noun)).toEqual(older);
    expect(cache.state(pronoun)).toEqual(newer);
    expect(withdraw(pronoun).remove).toBe("お前");
    expect([...db.values()]).toEqual([older]);
    expect(cache.state(pronoun)).toEqual(older);
  });

  it("honors only the relevant scoped reading when inferring an honorific", () => {
    const { cache, load } = fixture([
      manual(readingKey("話", "はなし"), "known"),
      manual(readingKey("話", "わ"), "ignored"),
    ]);
    const token: Token = { surface: "お話", lemma: "お話", reading: "おはなし", partOfSpeech: ["名詞"] };
    load([token]);
    expect(cache.state(token)).toEqual({ key: "お話", status: "known", source: "default" });
  });

  it("withdraws an inherited status without touching its base", () => {
    const base = manual("茶", "known");
    const { db, cache, load, withdraw } = fixture([base]);
    const token: Token = { surface: "お茶", lemma: "お茶", reading: "おちゃ", partOfSpeech: ["名詞"] };
    load([token]);
    expect(cache.state(token)).toMatchObject({ source: "default", status: "known" });
    expect(withdraw(token).put?.key).toBe("お茶");
    expect(db.get("茶")).toEqual(base);
    expect(cache.state(token)?.status).toBe("unknown");
  });

  it("rejects a stale withdrawal even when the new status is identical", () => {
    const { db, load, withdraw } = fixture([manual("お前", "known")]);
    const token = segment("おまえ")[0]!;
    load([token]);
    const replacement = manual("お前", "known", 2);
    db.set("お前", replacement);
    expect(withdraw(token)).toEqual({ state: replacement });
    expect(db.get("お前")).toEqual(replacement);
  });

  it("reveals an import after removing a manual override, then restricts withdrawal to the import", () => {
    const imported: WordState = { key: "お前", status: "known", source: "import" };
    const { cache, db, load, withdraw } = fixture([imported, manual("御前", "ignored")]);
    const token = segment("おまえ")[0]!;
    load([token]);
    expect(withdraw(token).state).toEqual(imported);
    expect(withdraw(token).put?.key).toBe("お前");
    expect(db.has("御前")).toBe(false);
    expect(cache.state(token)?.status).toBe("unknown");
  });
});

describe("previously saved vocabulary after segmentation changes", () => {
  // Independent of the mutable segmentation corpus. Use one stored key at a
  // time so a neighbouring known word cannot hide an inaccessible spelling.
  const baseline = readCorpus(saved, "acquis.txt");
  it("preserves decisions across every visual break of a verb expression", () => {
    const text = "空気を読めない";
    const saved = manual("空気を読む", "ignored");
    const { cache, load } = fixture([saved]);
    for (let i = 1; i < text.length; i++) {
      const wrapped = text.slice(0, i) + "\n" + text.slice(i);
      const tokens = segment(wrapped);
      expect(tokens, wrapped).toHaveLength(1);
      expect(tokens[0]).toMatchObject({ surface: wrapped, startOffset: 0, endOffset: wrapped.length });
      load(tokens);
      expect(cache.state(tokens[0]!, wrapped)).toEqual(saved);
    }
    expect(segment("空気を\n\n読む").length).toBeGreaterThan(1);
  });

  it("keeps all historical occurrences under review", () => {
    expect(baseline.length).toBeGreaterThanOrEqual(190);
    expect(baseline.flatMap(c => c.expected.split("|")).length).toBeGreaterThanOrEqual(408);
  });

  it.each([
    ["known", "manual"], ["known", "import"],
    ["ignored", "manual"], ["ignored", "import"],
  ] as const)("recovers each old %s decision from %s on its full span", (status, source) => {
    for (const { text, expected } of baseline) {
      const tokens = segment(text);
      const units = expected.split("|").map(unit => {
        const [surface, key = surface] = unit.split("=");
        return { surface: surface!, key: key! };
      });
      expect(tokens.map(token => token.surface), text).toEqual(units.map(unit => unit.surface));
      for (const [i, { key }] of units.entries()) {
        if (!key.trim()) continue;
        const state: WordState = { key, status, source };
        const { cache, load } = fixture([state]);
        const token = tokens[i]!;
        load([token]);
        expect(cache.state(token, text), text + " / " + key).toEqual(state);
      }
    }
  });

  it("keeps historical decisions on components when the phrase becomes one click target", () => {
    for (const [text, head, noun, verb] of [
      ["空気を読めない", "空気を読む", "空気", "読む"],
      ["空気読めない", "空気を読む", "空気", "読む"],
      ["腹が立った", "腹が立つ", "腹", "立つ"],
      ["気になった", "気になる", "気", "成る"],
    ] as const) {
      const tokens = segment(text);
      expect(tokens, text).toHaveLength(1);
      const expression = tokens[0]!;
      const words = expressionWords(expression);
      const { cache, load } = fixture([manual(noun, "known"), manual(verb, "ignored")]);
      load([expression, ...words]);
      expect(cache.state(expression, text)).toBeNull();
      expect(words.map(word => cache.state(word, text))).toEqual([manual(noun, "known"), manual(verb, "ignored")]);
      const own = fixture([manual(head, "ignored")]);
      own.load([expression, ...words]);
      expect(own.cache.state(expression, text)).toEqual(manual(head, "ignored"));
      expect(words.map(word => own.cache.state(word, text))).toEqual([null, null]);
    }
  });

  it("never spreads an expression decision to a free use of its parts", () => {
    const { cache, load } = fixture([manual("空気を読む", "known")]);
    const split = segment("空気も読めない");
    load(split);
    expect(split.map(token => cache.state(token)?.status)).toEqual([undefined, undefined, undefined]);
  });
});
