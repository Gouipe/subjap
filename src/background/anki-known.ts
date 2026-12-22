import { toHiragana } from "@/core/kana";
import { WORD_STATUS_PRIORITY } from "@/vocabulary/decisions";
import type { AnkiWordPresence, WordState, WordStatus } from "@/core/types";
import { canonicalizeLexicalKey } from "@/core/lexical-key";
import { honorificBaseReading, matchesBaseReading } from "@/core/honorifics";

export interface AnkiNoteInfoForWordStates {
  noteId?: number;
  modelName?: string;
  fields: Record<string, { value: string }>;
  tags?: string[];
}

/** Suspended technical notes that only carry imported Migaku word statuses. */
const MIGAKU_STATUS_MODEL_NAME = "Migaku Vocabulary Status";

export interface ImportedAnkiWordState {
  key: string;
  status: WordStatus;
  knownBaseReading?: string;
  /** Known only through studied cards that are within the learning window. */
  young?: boolean;
}

const TAG_STATUS: Record<string, WordStatus> = {
  KNOWN: "known",
  IGNORED: "ignored",
  UNKNOWN: "unknown",
  LEARNING: "learning",
};



/** Normalize Migaku bracket syntax and SubJap/Anki ruby HTML to a lemma key. */
function cleanAnkiField(value: string): string {
  return value
    .normalize("NFC")
    .replace(/<rt\b[^>]*>[\s\S]*?<\/rt>/gi, "")
    .replace(/<[^>]*>/g, "")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\{([^}]*)\}/g, "$1")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, "")
    .replace(/^["'“”‘’「」『』（）()【】、。！？!?.,，．…]+/, "")
    .replace(/["'“”‘’「」『』（）()【】、。！？!?.,，．…]+$/, "")
    .trim();
}

export function normalizeAnkiWord(value: string): string {
  return canonicalizeLexicalKey(cleanAnkiField(value));
}

export function extractAnkiWordStates(
  notes: AnkiNoteInfoForWordStates[],
  learnedNoteIds: ReadonlySet<number> = new Set(),
  youngNoteIds: ReadonlySet<number> = new Set(),
): ImportedAnkiWordState[] {
  const byWord = new Map<string, WordStatus>();
  const baseReadings = new Map<string, string>();
  // A word is young when a studied card is within the learning window and nothing else
  // (a mature card, a KNOWN tag) says it is firmly known.
  const youngWords = new Set<string>();
  const firmlyKnownWords = new Set<string>();
  for (const note of notes) {
    const key = normalizeAnkiWord(note.fields.Mot?.value ?? "");
    if (!key) continue;
    const statuses = (note.tags ?? [])
      .map((tag) => TAG_STATUS[tag.toUpperCase()])
      .filter((status): status is WordStatus => status !== undefined);
    if (statuses.includes("known")) firmlyKnownWords.add(key);
    if (note.noteId !== undefined && learnedNoteIds.has(note.noteId)) {
      statuses.push("known");
      if (youngNoteIds.has(note.noteId)) youngWords.add(key);
      else firmlyKnownWords.add(key);
    }
    // Test the reading on this very note. Another note with the same spelling
    // can be known under a different reading (店: てん vs みせ).
    for (const status of statuses) {
      const current = byWord.get(key);
      if (!current || WORD_STATUS_PRIORITY[status] > WORD_STATUS_PRIORITY[current]) {
        byWord.set(key, status);
        baseReadings.delete(key);
      }
      if (status !== byWord.get(key) || (status !== "known" && status !== "ignored")) continue;
      const reading = honorificBaseReading(key, cleanAnkiField(note.fields.Lecture?.value ?? ""));
      // Among notes with the winning status, one matching reading is sufficient.
      if (reading && (!baseReadings.has(key) || matchesBaseReading(key, reading))) {
        baseReadings.set(key, reading);
      }
    }
  }
  return [...byWord].map(([key, status]) => {
    const state: ImportedAnkiWordState = { key, status };
    if (status === "known") {
      if (youngWords.has(key) && !firmlyKnownWords.has(key)) state.young = true;
    }
    const reading = baseReadings.get(key);
    if (reading) state.knownBaseReading = reading;
    return state;
  });
}

/** Count every Anki study note (status notes excluded) by its normalized `Mot` field. */
export function extractAnkiWordPresences(
  notes: AnkiNoteInfoForWordStates[],
  learned?: ReadonlySet<number>,
): AnkiWordPresence[] {
  const studied = new Set<string>();
  const counts = new Map<string, number>();
  const readings = new Map<string, NonNullable<AnkiWordPresence["readings"]>>();
  for (const note of notes) {
    // Status notes feed word states through their tags, but they are not
    // cards the user studies: counting them would mark UNKNOWN words as
    // already mined.
    if (note.modelName === MIGAKU_STATUS_MODEL_NAME) continue;
    const key = normalizeAnkiWord(note.fields.Mot?.value ?? "");
    if (!key) continue;
    const isStudied = note.noteId !== undefined && learned?.has(note.noteId);
    if (isStudied) studied.add(key);
    const reading = toHiragana(cleanAnkiField(note.fields.Lecture?.value ?? "").normalize("NFKC"));
    if (/^[ぁ-ゖー]+$/u.test(reading)) {
      const byReading = readings.get(key) ?? {};
      let status = byReading[reading] ?? "anki";
      const statuses = (note.tags ?? []).map(tag => TAG_STATUS[tag.toUpperCase()]);
      if (isStudied) statuses.push("known");
      for (const candidate of statuses) {
        if (candidate && (status === "anki" || WORD_STATUS_PRIORITY[candidate] > WORD_STATUS_PRIORITY[status])) {
          status = candidate;
        }
      }
      byReading[reading] = status;
      readings.set(key, byReading);
    }
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].map(([key, noteCount]) => ({
    key, noteCount,
    ...(studied.has(key) && { studied: true }),
    ...(readings.has(key) && { readings: readings.get(key) }),
  }));
}

export function countAnkiWordPresenceChanges(
  current: AnkiWordPresence[],
  desired: AnkiWordPresence[],
): number {
  const currentByKey = new Map(current.map((entry) => [entry.key, entry]));
  const desiredByKey = new Map(desired.map((entry) => [entry.key, entry]));
  const keys = new Set([...currentByKey.keys(), ...desiredByKey.keys()]);
  let changed = 0;
  for (const key of keys) {
    const before = currentByKey.get(key);
    const after = desiredByKey.get(key);
    if (
      before?.noteCount !== after?.noteCount ||
      before?.studied !== after?.studied ||
      Object.keys(before?.readings ?? {}).length !== Object.keys(after?.readings ?? {}).length ||
      Object.entries(before?.readings ?? {}).some(([reading, status]) => after?.readings?.[reading] !== status)
    ) changed += 1;
  }
  return changed;
}

export function planImportedStateReconciliation(
  current: WordState[],
  desired: ImportedAnkiWordState[],
  now = Date.now(),
): { upserts: WordState[]; removals: string[] } {
  const currentByKey = new Map(current.map((state) => [state.key, state]));
  const desiredByKey = new Map(desired.map((state) => [state.key, state]));
  const removals = current
    .filter((state) => state.source === "import" && !desiredByKey.has(state.key))
    .map((state) => state.key);
  const upserts: WordState[] = [];
  for (const desiredState of desired) {
    const existing = currentByKey.get(desiredState.key);
    if (existing?.source === "manual") continue;
    if (
      existing?.source === "import" &&
      existing.status === desiredState.status &&
      existing.knownBaseReading === desiredState.knownBaseReading &&
      existing.young === desiredState.young
    ) continue;
    upserts.push({
      ...desiredState,
      knownAt:
        desiredState.status === "known"
          ? existing?.knownAt ?? now
          : undefined,
      source: "import",
    });
  }
  return { upserts, removals };
}
