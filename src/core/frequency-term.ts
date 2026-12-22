import { isFunctionWordToken, isKanaExclamation, isNonLexicalToken } from "./frequency";
import { toHiragana } from "./kana";
import { tokenCanonicalKey, tokenDictionaryForm, tokenDictionaryReading, type Token } from "./types";

/**
 * One cache and batch key per lexical unit. A conjugation changes neither
 * the base spelling nor its reading. Compounds keep their own key even
 * when either corpus falls back to a noun without its honorific prefix.
 */
export function frequencyTerm(token: Token): string | undefined {
  if (
    token.grammarOnly ||
    isFunctionWordToken(token) ||
    isNonLexicalToken(token) ||
    isKanaExclamation(token)
  )
    return undefined;

  const form = tokenDictionaryForm(token).normalize("NFKC").trim();
  const lexeme = tokenCanonicalKey(token).normalize("NFKC").trim();
  const pos = token.partOfSpeech[0] ?? "*";
  const base = tokenDictionaryReading(token, form);
  let reading = toHiragana(base.normalize("NFKC").trim());

  // UniDic always reads the pronoun 私 as わたくし and pronounces 言う
  // ゆう in isolation, いう when inflected. Keep explicitly written kana.
  if (!token.manualReading) {
    if (form === "私" && reading === "わたくし") reading = "わたし";
    if (form === "言う" && reading === "ゆう") reading = "いう";
  }

  const fields = [form, reading, lexeme, pos];
  if (fields.some((field) => !field || /[\t\r\n]/u.test(field))) return undefined;
  return fields.join("\t");
}
