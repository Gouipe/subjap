export const REMINDER_KEY = "subjap_immersion_reminder";
export const TARGETS = { dotted: 750, words: 100, days: 14, mixed: 150 };
export type Progress = typeof TARGETS;

export function readyForReview(p: Progress): boolean {
  return p.dotted >= TARGETS.dotted && p.words >= TARGETS.words &&
    p.days >= TARGETS.days && p.mixed >= TARGETS.mixed;
}

// Missing means opt-out. Zero arms the reminder immediately, a timestamp snoozes it.
export function reminderDue(value: unknown, now = Date.now()): boolean {
  return typeof value === "number" && value >= 0 && value <= now;
}

export interface ImmersionReport {
  version: 1;
  exportedAt: string;
  currentOptions: { markYoungWords: boolean; youngIntervalDays: number; adaptiveDots: boolean };
  targets: Progress;
  progress: Progress;
  diversityCap: number;
  words: {
    word: string;
    knownPlain: number;
    knownDotted: number;
    mixedPlain: number;
    mixedDotted: number;
    probable: number;
    days: number;
    contexts: number;
    sessions: number;
  }[];
}
