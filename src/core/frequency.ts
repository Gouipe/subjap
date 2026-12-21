import type { FrequencyRanks, MiningSelectivity, SpanToken } from "./types";
import { isNonLexicalToken, subtitleStatus, type SubtitleWord } from "@/vocabulary/presentation";

export {
  isNonLexicalToken, isFunctionWordToken, isKanaExclamation, isDefaultIgnoredToken,
  effectiveWordState, isAllKnownOrIgnored, expressionWords,
} from "@/vocabulary/presentation";

export const CONVERSATION_STATUS_KEY = "subjap_conversation_status";

export type FrequencyHighlight =
  | "known"
  | "ignored"
  | "learning"
  | "relevant"
  | "near"
  | "unknown";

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
