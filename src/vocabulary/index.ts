import { vocabularyIdentity, scopedReading } from "@/vocabulary/identity";
import { toHiragana } from "@/core/kana";
import predicates from "@/dictionary/predicate-spellings.json";
import {
  tokenDictionaryForm,
  tokenDictionaryReading,
  tokenStateLookupTerms,
  tokenVocabularyKey,
  type Token,
  type Tokenizer,
} from "@/core/types";

// Use the very same lexical analysis for a saved spelling and a subtitle.
// Never infer a lexeme from a reading alone, or split a saved expression.
function identity(token: Token): string | undefined {
  if (token.lexicalEntry || token.grammarOnly || token.dictionaryCompound) return;
  const { key, pos, reading } = vocabularyIdentity(token);
  if (!reading || !pos || !/^(名詞|代名詞|動詞|形容詞|形状詞|副詞)$/u.test(pos)) return;
  return JSON.stringify([key, reading, pos]);
}

// Generated from full JMdict and UniDic. Only query spellings actually saved.
const predicatesByReading = new Map(predicates.map((forms) => [forms[0]!, forms] as const));

function verifiedForms(token: Token): string[] | undefined {
  const pos = token.partOfSpeech[0];
  if (pos !== "動詞" && pos !== "形容詞") return;
  const forms = predicatesByReading.get(tokenDictionaryReading(token));
  if (forms?.includes(tokenVocabularyKey(token)) && forms.includes(tokenDictionaryForm(token))) {
    return forms;
  }
}

function preservesKanji(form: string, key: string): boolean {
  let cursor = 0;
  for (const kanji of form.match(/\p{Script=Han}/gu) ?? []) {
    const position = key.indexOf(kanji, cursor);
    if (position < 0) return false;
    cursor = position + kanji.length;
  }
  return cursor > 0;
}

export class VocabularyIndex {
  private readonly scoped = new Set<string>();
  private readonly groups = new Map<string, Set<string>>();

  constructor(
    private readonly tokenizer: Tokenizer,
    // Optional bounded, per-engine cache. Only linguistic analysis survives a revision.
    private readonly analyses?: {
      get(form: string): string | null | undefined;
      set(form: string, id: string | null): void;
    },
  ) {}

  private analyze(form: string): Token | undefined {
    if (!/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー々]+$/u.test(form)) return;
    const [token, extra] = this.tokenizer.tokenize(form);
    if (!token || extra || tokenDictionaryForm(token) !== form) return;
    return token;
  }

  add(form: string): void {
    if (scopedReading(form)) {
      this.scoped.add(form);
      return;
    }
    let id = this.analyses?.get(form);
    if (id === undefined) {
      const token = this.analyze(form);
      id = token && form !== tokenVocabularyKey(token) ? (identity(token) ?? null) : null;
      this.analyses?.set(form, id);
    }
    if (!id) return;
    const group = this.groups.get(id) ?? new Set<string>();
    group.add(form);
    this.groups.set(id, group);
  }

  terms(token: Token): string[] {
    const terms = new Set(tokenStateLookupTerms(token));
    const { scoped } = vocabularyIdentity(token);
    if (scoped && this.scoped.has(scoped)) terms.add(scoped);
    const id = identity(token);
    const group = id && this.groups.get(id);
    if (group) {
      const verified = verifiedForms(token);
      for (const form of group) {
        // Without JMdict confirmation, keep the kanji in order and
        // restrict kana-only imports (はし) to the same written kana.
        if (
          verified?.includes(form) ||
          preservesKanji(form, tokenVocabularyKey(token)) ||
          toHiragana(form) === toHiragana(tokenDictionaryForm(token)) ||
          toHiragana(form) === toHiragana(tokenVocabularyKey(token))
        )
          terms.add(form);
      }
    }
    return [...terms];
  }

  termsForForm(form: string): string[] {
    const token = this.analyze(form);
    return token && identity(token) ? this.terms(token) : [form];
  }
}
