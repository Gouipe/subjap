import { inheritedFormulaState } from "@/core/polite-formulas";
import { readingKey } from "./identity";
import { expectedBaseReading, matchesBaseReading, tokenHonorificBase } from "@/core/honorifics";
import type { Token, SpanToken, WordState } from "@/core/types";

// Punctuation, symbols, separators and a standalone long-vowel mark (ー, used
// as a dash in subtitles; inside a word it stays part of the lexeme).
const NON_LEXICAL_SURFACE = /^[\p{P}\p{S}\p{Z}\p{C}ー]+$/u;

/** Punctuation, symbols and whitespace do not count as words for subtitle modes. */
export function isNonLexicalToken(token: Pick<Token, "surface" | "partOfSpeech">): boolean {
  return (
    token.surface.trim().length === 0 ||
    token.partOfSpeech.includes("記号") ||
    token.partOfSpeech.includes("補助記号") ||
    NON_LEXICAL_SURFACE.test(token.surface)
  );
}

/**
 * Lone particles and auxiliaries (の, は, だ, です) are grammar, not words to
 * learn: they get no frequency rank, even though the list ranks them first.
 * A grouped verb (食べた) also carries 助動詞, but alongside its own head.
 */
export function isFunctionWordToken(token: Pick<Token, "partOfSpeech">): boolean {
  return (
    token.partOfSpeech.length > 0 &&
    token.partOfSpeech.every((pos) => pos === "助詞" || pos === "助動詞")
  );
}

const KANA_EXCLAMATION = /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+[っッ]$/u;

/**
 * A cry or a cut-off word in kana (ううっ, ぐうっ, おっ, ちょっ): UniDic files
 * some under adverbs or nouns (おっ → 伯父), yet they are exclamations.
 */
export function isKanaExclamation(token: Pick<Token, "surface">): boolean {
  return KANA_EXCLAMATION.test(token.surface);
}

/**
 * Interjections and fillers (んっ, えっ, ああ, えー, ううっ) and grammar
 * expressions without a lexical head (じゃないです, なんだ) are not vocabulary
 * to track.
 */
export function isDefaultIgnoredToken(
  token: Pick<Token, "surface" | "partOfSpeech" | "grammarOnly">,
): boolean {
  return (
    token.grammarOnly === true ||
    isKanaExclamation(token) ||
    token.partOfSpeech.includes("感動詞") ||
    token.partOfSpeech.includes("フィラー")
  );
}

/**
 * Derive defaults at render time only. Explicit states, existing cards and
 * pending mines always take precedence over a known noun without its prefix.
 */
export function effectiveWordState(
  token: Token,
  stored: WordState | null,
  ankiNoteCount: number,
  states: Pick<ReadonlyMap<string, WordState | null>, "get">,
  cueText?: string,
): WordState | null {
  if (stored || ankiNoteCount > 0) return stored;
  const key = token.canonicalKey ?? token.lemma;
  if (isDefaultIgnoredToken(token)) return { key, status: "ignored", source: "default" };
  const base = tokenHonorificBase(token);
  if (!base) return cueText ? inheritedFormulaState(token, cueText, states) : null;
  const reading = expectedBaseReading(base);
  const scope = reading && readingKey(base, reading);
  const scoped = scope ? states.get(scope) : null;
  const state = scoped ?? states.get(base);
  if (!state || state.key !== (scoped ? scope : base)) return null;
  if (state.status !== "known" && state.status !== "ignored") return null;
  if (state.knownBaseReading && !matchesBaseReading(base, state.knownBaseReading)) return null;
  return { key, status: state.status, source: "default" };
}

export type SubtitleWord = Pick<
  SpanToken,
  "wordState" | "ankiNoteCount" | "minedLater" | "expressionWordsKnown"
>;

export function subtitleStatus(span: SubtitleWord) {
  const status = span.wordState?.status;
  if (status === "known" || status === "ignored") return status;
  if (status === "learning" || (span.ankiNoteCount ?? 0) > 0 || span.minedLater) return "learning";
  return !span.wordState && span.expressionWordsKnown ? "ignored" : "unknown";
}

/** Return true when every lexical word is white in the subtitles. */
export function isAllKnownOrIgnored(spans: readonly SpanToken[]): boolean {
  const lexicalSpans = spans.filter(
    (span) => !span.isParenthetical && !isNonLexicalToken(span.token),
  );
  return (
    lexicalSpans.length > 0 &&
    lexicalSpans.every((span) => {
      const status = subtitleStatus(span);
      return status === "known" || status === "ignored";
    })
  );
}

export function expressionWords(token: Token): Token[] {
  const words = token.expressionWords?.filter(
    (word) => !isNonLexicalToken(word) && !isFunctionWordToken(word) && !word.grammarOnly,
  );
  return words && words.length >= 2 ? words : [];
}
