import type { Token } from "./types";

/** Read the tokenizer-independent lexical fields with legacy-token fallback. */
export function tokenDictionaryForm(token: Token): string {
  return token.dictionaryForm ?? token.lemma;
}

/** Use the surface reading only when the word is already in dictionary form. */
export function tokenDictionaryReading(token: Token, form = tokenDictionaryForm(token)): string {
  return token.dictionaryReading || (token.surface === form ? token.reading : "");
}

export function tokenCanonicalKey(token: Token): string {
  return token.canonicalKey ?? token.lemma;
}

export function tokenLookupTerms(token: Token): string[] {
  return token.lookupTerms ?? [tokenDictionaryForm(token), token.surface, token.reading];
}
