import { readingKey, vocabularyIdentity } from "@/vocabulary/identity";
import { effectiveWordState, expressionWords } from "@/vocabulary/presentation";
import { expectedBaseReading, tokenHonorificBase } from "@/core/honorifics";
import { politeFormula } from "@/core/polite-formulas";
import { tokenStateLookupTerms, type MessageMap, type Token, type WordState } from "@/core/types";
import { LRUCache } from "@/tokenizer/lru-cache";
import type { VocabularyIndex } from "@/vocabulary";

type Metadata = MessageMap["word:getBatchResult"]["items"][number];
type Lookup = { key: string; aliases: string[]; id: string };

export class WordStateCache {
  // Formula and honorific inheritance must read the exact base, without aliases.
  readonly exact = new Map<string, WordState | null>();
  private readonly entries: LRUCache<string, Metadata>;
  private readonly lookups = new WeakMap<Token, Lookup>();

  constructor(
    readonly index?: VocabularyIndex,
    capacity = 1_000,
  ) {
    this.entries = new LRUCache(capacity);
  }

  lookup(token: Token): Lookup {
    const cached = this.lookups.get(token);
    if (cached) return cached;
    const { key, reading, pos, scoped } = vocabularyIdentity(token);
    const aliases = this.index?.terms(token) ?? tokenStateLookupTerms(token);
    if (!this.index && scoped) aliases.push(scoped);
    const id = JSON.stringify([key, reading, pos, aliases]);
    const lookup = { key, aliases, id };
    this.lookups.set(token, lookup);
    return lookup;
  }

  get(token: Token): Metadata | undefined {
    return this.entries.get(this.lookup(token).id);
  }

  state(token: Token, cueText?: string, withoutStored = false): WordState | null {
    const metadata = this.get(token);
    return effectiveWordState(
      token,
      withoutStored ? null : (metadata?.state ?? null),
      (metadata?.ankiNoteCount ?? 0) + (metadata?.minedLater ? 1 : 0),
      this.exact,
      metadata ? cueText : undefined,
    );
  }

  presentation(token: Token, text: string, pending = false) {
    const metadata = this.get(token);
    const words = pending ? [] : expressionWords(token);
    return {
      wordState: pending ? (metadata?.state ?? null) : this.state(token, text),
      expressionWordsKnown:
        words.length > 0 &&
        words.every((word) => {
          const status = this.state(word, text)?.status;
          return status === "known" || status === "ignored";
        }),
      ...(metadata?.studiedKey && { studiedKey: metadata.studiedKey }),
      ankiNoteCount: metadata?.ankiNoteCount ?? 0,
      minedLater: metadata?.minedLater === true,
    };
  }

  batch(tokens: Token[]) {
    const missing = new Map<string, Lookup>();
    const exactKeys = new Set<string>();
    for (const token of tokens) {
      const lookup = this.lookup(token);
      if (!this.entries.has(lookup.id)) missing.set(lookup.id, lookup);
      const base = tokenHonorificBase(token);
      if (base) {
        exactKeys.add(base);
        const reading = expectedBaseReading(base);
        if (reading) exactKeys.add(readingKey(base, reading));
      }
      const formula = politeFormula(token);
      if (formula) {
        for (const key of [formula.base, ...formula.variants]) exactKeys.add(key);
      }
    }
    const ids = [...missing.keys()];
    const items: MessageMap["word:getBatch"]["items"] = [...missing.values()].map(
      ({ key, aliases }) => ({ key, aliases }),
    );
    for (const key of exactKeys) {
      if (!this.exact.has(key)) items.push({ key });
    }
    return {
      items,
      // Responses are ordered. Two homographs can have the same key in one batch.
      apply: (results: Metadata[]) => {
        results.forEach((item, index) => {
          const id = ids[index];
          if (id) this.entries.set(id, item);
          else this.exact.set(item.key, item.state);
        });
      },
    };
  }

  clear(): void {
    this.entries.clear();
    this.exact.clear();
  }
}
