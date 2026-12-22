import { scopedReading } from "@/vocabulary/identity";
import { canonicalizeLexicalKey } from "@/core/lexical-key";
import type { AnkiWordPresence, MessageMap, WordState, WordStatus } from "@/core/types";

/** IndexedDB projection. Subtitles receive the winning decision only. */
export type StoredWord = WordState & { anki?: WordState };

export function visibleDecision({ anki: _, ...decision }: StoredWord): WordState {
  return decision;
}

// IGNORED is an explicit opt-out and must win when notes/tags conflict across
// decks; otherwise the presence of the same word in Anki can turn it purple.
// Acquired vocabulary wins over stale UNKNOWN/LEARNING tags in other notes.
export const WORD_STATUS_PRIORITY: Record<WordStatus, number> = {
  unknown: 1,
  learning: 2,
  known: 3,
  ignored: 4,
};

export function chooseWordState(states: Array<WordState | undefined>): WordState | null {
  return (
    states
      .filter((state): state is WordState => state !== undefined)
      .sort((left, right) => {
        const leftSource = left.source === "manual" ? 2 : 1;
        const rightSource = right.source === "manual" ? 2 : 1;
        return (
          rightSource - leftSource ||
          Number(!!scopedReading(right.key)) - Number(!!scopedReading(left.key)) ||
          (left.source === "manual" && right.source === "manual"
            ? (right.updatedAt ?? right.knownAt ?? 0) - (left.updatedAt ?? left.knownAt ?? 0)
            : 0) ||
          WORD_STATUS_PRIORITY[right.status] - WORD_STATUS_PRIORITY[left.status]
        );
      })[0] ?? null
  );
}

export function resolveWordMetadata(
  { key, candidates }: { key: string; candidates: string[] },
  states: ReadonlyMap<string, WordState | undefined>,
  cards: ReadonlyMap<string, AnkiWordPresence | undefined>,
  pending: ReadonlySet<string>,
): MessageMap["word:getBatchResult"]["items"][number] {
  const state = chooseWordState(candidates.map((candidate) => states.get(candidate)));
  return {
    key,
    state,
    ...(state?.status === "known" && cards.get(state.key)?.studied && { studiedKey: state.key }),
    ankiNoteCount: candidates.reduce(
      (n, candidate) => n + (cards.get(candidate)?.noteCount ?? 0),
      0,
    ),
    minedLater: candidates.some((candidate) => pending.has(candidate)),
  };
}

// A lookup can include many aliases. Only its winning decision may be changed.
export function planWithdrawal(
  { key, expected, status, defaultStatus, scope }: MessageMap["word:unset"],
  states: Array<StoredWord | undefined>,
): { state: WordState | null; remove?: string; put?: WordState } {
  const current = chooseWordState(states);
  // A sync or another tab may have replaced the decision since it was shown.
  if (
    expected === undefined ||
    current?.key !== expected?.key ||
    current?.source !== expected?.source ||
    current?.status !== expected?.status ||
    current?.updatedAt !== expected?.updatedAt ||
    current?.knownAt !== expected?.knownAt ||
    (current?.status ?? defaultStatus) !== status
  )
    return { state: current };

  // An old broad decision can still be valid for all other readings.
  if (scope && scopedReading(scope)?.key === key && current?.key !== scope) {
    const put: WordState = {
      key: scope,
      status: "unknown",
      source: "manual",
      updatedAt: Date.now(),
    };
    return { state: put, put };
  }
  const remove = current?.source === "manual" ? current.key : undefined;
  const fallback = remove
    ? chooseWordState(
        states.map((candidate) => (candidate?.key === remove ? candidate.anki : candidate)),
      )
    : current;
  // Reveal another explicit decision, even if it has the same status.
  if (fallback?.source === "manual" || (fallback?.status ?? defaultStatus) !== status) {
    return { state: fallback, remove };
  }

  // An import or a default would immediately restore the withdrawn status.
  // Override only the spelling that supplied the decision.
  const put: WordState = {
    key: current?.key ?? canonicalizeLexicalKey(key),
    status: "unknown",
    source: "manual",
    updatedAt: Date.now(),
  };
  return { state: put, put };
}
