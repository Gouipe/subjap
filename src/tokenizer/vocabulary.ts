import { toHiragana } from "@/core/kana";
import {
  tokenDictionaryForm, tokenDictionaryReading, tokenStateLookupTerms, tokenVocabularyKey,
  type Token, type Tokenizer,
} from "@/core/types";

// Use the very same lexical analysis for a saved spelling and a subtitle.
// Never infer a lexeme from a reading alone, or split a saved expression.
function identity(token: Token): string | undefined {
  if (token.lexicalEntry || token.grammarOnly || token.dictionaryCompound) return;
  const pos = token.partOfSpeech[0];
  const reading = tokenDictionaryReading(token);
  if (!reading || !pos || !/^(名詞|代名詞|動詞|形容詞|形状詞|副詞)$/u.test(pos)) return;
  return JSON.stringify([tokenVocabularyKey(token), reading, pos]);
}

export class VocabularyIndex {
  private readonly groups = new Map<string, Set<string>>();

  constructor(private readonly tokenizer: Tokenizer) {}

  private analyze(form: string): Token | undefined {
    if (!/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー々]+$/u.test(form)) return;
    const [token, extra] = this.tokenizer.tokenize(form);
    if (!token || extra || tokenDictionaryForm(token) !== form) return;
    return token;
  }

  add(form: string): void {
    const token = this.analyze(form);
    if (!token) return;
    const key = tokenVocabularyKey(token);
    if (form === key) return;
    // Keep distinct kanji distinct even if UniDic uses a common headword.
    let cursor = 0;
    for (const kanji of form.match(/\p{Script=Han}/gu) ?? []) {
      const position = key.indexOf(kanji, cursor);
      if (position < 0) return;
      cursor = position + kanji.length;
    }
    const id = identity(token);
    if (!id) return;
    const group = this.groups.get(id) ?? new Set<string>();
    group.add(form);
    this.groups.set(id, group);
  }

  terms(token: Token): string[] {
    const terms = new Set(tokenStateLookupTerms(token));
    const id = identity(token);
    const group = id && this.groups.get(id);
    if (group) {
      for (const form of group) {
        // A kana-only import can be ambiguous (はし). Require the same
        // written kana or a kana lemma before extending its reach.
        if (/\p{Script=Han}/u.test(form) ||
            toHiragana(form) === toHiragana(tokenDictionaryForm(token)) ||
            toHiragana(form) === toHiragana(tokenVocabularyKey(token))) terms.add(form);
      }
    }
    return [...terms];
  }

  termsForForm(form: string): string[] {
    const token = this.analyze(form);
    return token && identity(token) ? this.terms(token) : [form];
  }
}
