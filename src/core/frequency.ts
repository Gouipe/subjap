import { inheritedFormulaState } from "./polite-formulas";
import type { FrequencyRanks, MiningSelectivity, SpanToken, Token, WordState } from "./types";
import { matchesBaseReading, tokenHonorificBase } from "./honorifics";

export const CONVERSATION_STATUS_KEY = "subjap_conversation_status";

export type FrequencyHighlight =
  | "known"
  | "ignored"
  | "learning"
  | "relevant"
  | "near"
  | "unknown";

// Punctuation, symbols, separators and a standalone long-vowel mark (ー, used
// as a dash in subtitles; inside a word it stays part of the lexeme).
const NON_LEXICAL_SURFACE = /^[\p{P}\p{S}\p{Z}\p{C}ー]+$/u;

/** Punctuation, symbols and whitespace do not count as words for subtitle modes. */
export function isNonLexicalToken(
  token: Pick<Token, "surface" | "partOfSpeech">,
): boolean {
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
  const state = states.get(base);
  if (state?.key !== base || (state.status !== "known" && state.status !== "ignored")) return null;
  if (state.knownBaseReading && !matchesBaseReading(base, state.knownBaseReading)) return null;
  return { key, status: state.status, source: "default" };
}

type SubtitleWord = Pick<SpanToken, "wordState" | "ankiNoteCount" | "minedLater" | "expressionWordsKnown">;

function subtitleStatus(span: SubtitleWord) {
  const status = span.wordState?.status;
  if (status === "known" || status === "ignored") return status;
  if (status === "learning" || (span.ankiNoteCount ?? 0) > 0 || span.minedLater) return "learning";
  return span.expressionWordsKnown ? "ignored" : "unknown";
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

/**
 * A sentence is a good mining candidate when exactly one word has a useful
 * frequency hint and every other word is known or ignored (white): a word
 * already in Anki or tagged LEARNING is not acquired yet, so it blocks too.
 * Punctuation and parenthetical tokens are represented as null and do not
 * participate in the decision.
 */
export function isSingleMiningCandidate(
  highlights: readonly (FrequencyHighlight | null)[],
): boolean {
  let candidateCount = 0;
  for (const highlight of highlights) {
    if (highlight === null || highlight === "known" || highlight === "ignored") continue;
    if (highlight !== "relevant" && highlight !== "near") return false;
    candidateCount++;
  }
  return candidateCount === 1;
}

export interface FrequencyThresholds {
  both: number;
  either: number;
}

const SELECTIVITY_PERCENT = { strict: 70, balanced: 100, relaxed: 150 };

/** A starter vocabulary gives useful hints even before the first triage. */
export function frequencyThresholds(
  knownWordCount: number,
  selectivity: MiningSelectivity,
): FrequencyThresholds {
  if (!Number.isSafeInteger(knownWordCount) || knownWordCount < 0) {
    return { both: 0, either: 0 };
  }
  const both = Math.floor(((1_000 + knownWordCount) * SELECTIVITY_PERCENT[selectivity]) / 100);
  return { both, either: Math.floor(both / 2) };
}

export function isFrequencyRank(rank: number | undefined): rank is number {
  return rank !== undefined && Number.isSafeInteger(rank) && rank >= 1;
}

/** An unranked word in one list can still be very common in the other. */
function rankHighlight(
  ranks: FrequencyRanks | undefined,
  { both, either }: FrequencyThresholds,
): FrequencyHighlight {
  const anime = isFrequencyRank(ranks?.anime) ? ranks.anime : Infinity;
  const conversation = isFrequencyRank(ranks?.conversation) ? ranks.conversation : Infinity;
  if (anime <= both && conversation <= both) return "relevant";
  if (anime <= either || conversation <= either) return "near";
  return "unknown";
}

/** Known and ignored stay white. An existing or pending card blocks mining. */
export function getFrequencyHighlight(
  span: SubtitleWord & Pick<SpanToken, "frequencyRanks">,
  thresholds: FrequencyThresholds,
): FrequencyHighlight {
  const status = subtitleStatus(span);
  return status === "unknown" ? rankHighlight(span.frequencyRanks, thresholds) : status;
}

export function expressionWords(token: Token): Token[] {
  const words = token.expressionWords?.filter(
    word => !isNonLexicalToken(word) && !isFunctionWordToken(word) && !word.grammarOnly,
  );
  return words && words.length >= 2 ? words : [];
}

/** Decide i+1 for the entire cue before rendering any individual word. */
export function cueHighlights(spans: SpanToken[], thresholds: FrequencyThresholds) {
  const highlights = spans.map(span =>
    span.isParenthetical || isNonLexicalToken(span.token) ? null : getFrequencyHighlight(span, thresholds),
  );
  return {
    highlights,
    canMine: !spans.some(span => span.isPending) && isSingleMiningCandidate(highlights),
  };
}
