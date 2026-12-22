import type { RenderedCue } from "./types";
import { isAllKnownOrIgnored, isNonLexicalToken } from "@/vocabulary/presentation";
import { normalizeCueText } from "@/subtitles/normalize";
import { fingerprint } from "./fingerprint";

export interface EncounterBatch {
  context: string;
  session?: string;
  known: boolean;
  words: { key: string; dotted: boolean }[];
}

export interface EncounterStats {
  key: string;
  // A mixed cue contains at least one word outside known/ignored.
  knownPlain: number;
  knownDotted: number;
  mixedDotted: number;
  mixedPlain: number; // exposure only
  days: number;
  lastDay?: string;
  lastEncounter?: number;
  contexts: string[];
  sessions: string[];
  recent: { context: string; time: number; probable: boolean }[];
}

export function encounterBatch({ cue, spans }: RenderedCue, markYoung: boolean): EncounterBatch | null {
  const words = new Map<string, boolean>();
  for (const span of spans) {
    if (span.isPending) return null;
    const { studiedKey, wordState } = span;
    if (!studiedKey || wordState?.status !== "known" || span.isParenthetical || isNonLexicalToken(span.token)) continue;
    words.set(studiedKey, markYoung && wordState.young === true);
  }
  if (!words.size) return null;
  return {
    context: fingerprint(normalizeCueText(cue.text).normalize("NFC").replace(/\s+/gu, "")),
    session: cue.source?.sessionId ? fingerprint(cue.source.sessionId) : undefined,
    known: isAllKnownOrIgnored(spans),
    words: Array.from(words, ([key, dotted]) => ({ key, dotted })),
  };
}
