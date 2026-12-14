import { tokenDictionaryForm, type SubtitleCue, type Token } from "@/core/types";
import { subtitleCueKey } from "@/subtitles/timeline";

export function withChosenReading(token: Token, reading: string): Token {
  return { ...token, reading, dictionaryReading: reading, manualReading: true };
}

/** A replay can change the end time, but the cue and word offsets remain stable. */
function occurrenceKey(cue: SubtitleCue, token: Token): string {
  return JSON.stringify([
    subtitleCueKey(cue),
    cue.text,
    token.startOffset,
    token.endOffset,
    tokenDictionaryForm(token),
  ]);
}

/** Only explicit choices survive re-tokenisation. Never mutate the tokenizer cache. */
export class CueReadings {
  private session: string | null = null;
  private readonly readings = new Map<string, string>();

  setSession(session: string | null): void {
    if (this.session !== session) this.readings.clear();
    this.session = session;
  }

  remember(cue: SubtitleCue, token: Token): void {
    this.readings.set(occurrenceKey(cue, token), token.reading);
  }

  restore(cue: SubtitleCue, tokens: Token[]): Token[] {
    if (!this.readings.size) return tokens;
    return tokens.map((token) => {
      const reading = this.readings.get(occurrenceKey(cue, token));
      return reading ? withChosenReading(token, reading) : token;
    });
  }
}
