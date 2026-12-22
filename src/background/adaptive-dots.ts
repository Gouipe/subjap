import { db } from "@/core/db";
import { ADAPTIVE_DOTS } from "@/core/options";
import { normalizeAnkiWord, type AnkiNoteInfoForWordStates } from "./anki-known";

export function dottedQueries(comprehension: string, fixedDays: number, adaptive: boolean) {
  const { minimumInterval, maximumInterval } = ADAPTIVE_DOTS;
  const days = adaptive ? minimumInterval : fixedDays;
  return {
    always: `${comprehension} (is:learn OR (is:review prop:ivl<${days}))`,
    conditional: adaptive
      ? `${comprehension} is:review prop:ivl>=${minimumInterval} prop:ivl<${maximumInterval}`
      : null,
  };
}

// Resolve the window at sync time, without adding any lookups to subtitle rendering.
// Import still applies its normal mature-duplicate, KNOWN and IGNORED precedence.
export async function dottedNotes(
  notes: AnkiNoteInfoForWordStates[],
  always: number[],
  conditional: number[],
): Promise<Set<number>> {
  const selected = new Set(always);
  if (!conditional.length) return selected;
  const candidates = new Set(conditional);
  const byKey = new Map<string, number[]>();
  for (const { noteId, fields } of notes) {
    if (noteId === undefined || !candidates.has(noteId) || selected.has(noteId)) continue;
    const key = normalizeAnkiWord(fields.Mot?.value ?? "");
    if (!key) continue;
    const ids = byKey.get(key) ?? [];
    ids.push(noteId);
    byKey.set(key, ids);
  }
  const keys = [...byKey.keys()];
  const rows = await db.encounters.bulkGet(keys);
  keys.forEach((key, index) => {
    const row = rows[index];
    if (row && row.contexts.length >= ADAPTIVE_DOTS.contexts && row.days >= ADAPTIVE_DOTS.days) return;
    for (const id of byKey.get(key)!) selected.add(id);
  });
  return selected;
}
