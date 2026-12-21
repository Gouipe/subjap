import type { DictionaryEntry, Token } from "@/core/types";
import { dictionaryCompoundLookupTerms, mergeDictionaryCompounds } from "@/dictionary/compound";
import {
  dictionaryExpressionLookupTerms,
  mergeDictionaryExpressions,
} from "@/dictionary/expression";
import { eligibleNoun } from "@/dictionary/english-reading";
import { LRUCache } from "./lru-cache";

type Entries = Record<string, DictionaryEntry[]>;
type Lookup = (terms: string[]) => Promise<Entries>;
const batchSize = 512;

// Keep each answer intact even if a large batch evicts its first terms.
// Replacing a pack detaches the cache from all outstanding requests.
class Lexicon {
  private cache: LRUCache<string, DictionaryEntry[]>;

  constructor(
    private load: Lookup,
    private bundled: boolean,
  ) {
    this.cache = new LRUCache(bundled ? 2000 : 1000);
  }

  invalidate() {
    this.cache = new LRUCache(this.bundled ? 2000 : 1000);
  }

  get(term: string) {
    return this.cache.get(term);
  }

  async lookup(terms: string[]): Promise<Entries> {
    const cache = this.cache;
    const entries: Entries = Object.create(null);
    const missing: string[] = [];
    for (const term of new Set(terms)) {
      const known = cache.get(term);
      if (known) entries[term] = known;
      else missing.push(term);
    }
    for (let i = 0; i < missing.length; i += batchSize) {
      const batch = missing.slice(i, i + batchSize);
      const result = await this.load(batch);
      for (const term of batch) {
        const matches = Object.hasOwn(result, term) ? result[term]! : [];
        if (matches.length || this.bundled) cache.set(term, matches);
        entries[term] = matches;
      }
    }
    return entries;
  }
}

/** The same ordered lexical passes serve playback, prefetch and the benchmark.
 * A compound can become the noun of a longer expression. A missing pack
 * must never disable the independent bundled expressions. */
export class LexicalPipeline {
  private nouns: Lexicon;
  private expressions: Lexicon;

  constructor(
    nouns: Lookup,
    expressions: Lookup,
    private onError?: (error: unknown) => void,
  ) {
    this.nouns = new Lexicon(nouns, false);
    this.expressions = new Lexicon(expressions, true);
  }

  invalidatePack() {
    this.nouns.invalidate();
  }
  entries(form: string) {
    return this.nouns.get(form);
  }

  async resolve<T extends { tokens: Token[] }>(cues: T[], includeNouns = false): Promise<T[]> {
    const passes = [
      {
        lexicon: this.nouns,
        terms: dictionaryCompoundLookupTerms,
        merge: mergeDictionaryCompounds,
      },
      {
        lexicon: this.expressions,
        terms: dictionaryExpressionLookupTerms,
        merge: mergeDictionaryExpressions,
      },
    ];
    for (const pass of passes) {
      const terms = cues.flatMap(({ tokens }) => pass.terms(tokens));
      if (includeNouns && pass.lexicon === this.nouns) {
        terms.push(
          ...cues.flatMap(({ tokens }) => tokens.filter(eligibleNoun).map((t) => t.surface)),
        );
      }
      if (!terms.length) continue;
      let entries: Entries;
      try {
        entries = await pass.lexicon.lookup(terms);
      } catch (error) {
        if (!this.onError) throw error;
        this.onError(error);
        continue;
      }
      cues = cues.map((cue) => ({ ...cue, tokens: pass.merge(cue.tokens, entries) }));
    }
    return cues;
  }
}
