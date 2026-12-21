import { db } from "@/core/db";
import { WORD_STATES_REVISION_STORAGE_KEY } from "@/core/cloud-sync";
import { lexicalKeyCandidates } from "@/core/lexical-key";
import type { AnkiWordPresence, MessageMap, WordState } from "@/core/types";
import {
  countAnkiWordPresenceChanges,
  planImportedStateReconciliation,
  type ImportedAnkiWordState,
} from "./anki-known";
import {
  planWithdrawal,
  resolveWordMetadata,
  visibleDecision,
  type StoredWord,
} from "@/vocabulary/decisions";

// v6 rows remain readable by older versions. The top-level fields are the
// effective decision for this spelling. The second source stays local.
function imported(row?: StoredWord): WordState | undefined {
  return row?.source === "import" ? row : row?.anki;
}

function overlay(manual: StoredWord, signal?: WordState): StoredWord {
  const decision = visibleDecision(manual);
  return signal ? { ...decision, anki: signal } : decision;
}

export async function announceWordStatesChanged(): Promise<void> {
  await chrome.storage.local.set({ [WORD_STATES_REVISION_STORAGE_KEY]: crypto.randomUUID() });
}

export async function storedSpellings(): Promise<string[]> {
  return db.transaction("r", db.wordStates, db.ankiWords, async () => {
    const [states, cards] = await Promise.all([
      db.wordStates.toCollection().primaryKeys(),
      db.ankiWords.toCollection().primaryKeys(),
    ]);
    return [...new Set([...states, ...cards])];
  });
}

export async function readVocabulary(items: MessageMap["word:getBatch"]["items"]) {
  const requests = items.map(({ key, aliases = [] }) => ({
    key,
    candidates: lexicalKeyCandidates(key, ...aliases),
  }));
  const keys = [...new Set(requests.flatMap((request) => request.candidates))];
  return db.transaction("r", db.wordStates, db.ankiWords, db.pendingMines, async () => {
    const [states, cards, pending] = await Promise.all([
      db.wordStates.bulkGet(keys),
      db.ankiWords.bulkGet(keys),
      db.pendingMines.where("key").anyOf(keys).keys(),
    ]);
    const byKey = new Map(
      states.flatMap((row) => (row ? [[row.key, visibleDecision(row)] as const] : [])),
    );
    const notes = new Map(keys.map((key, i) => [key, cards[i]]));
    const later = new Set(pending.map(String));
    return requests.map((request) => resolveWordMetadata(request, byKey, notes, later));
  });
}

// Used by local edits, triage and cloud adoption. Never copy a foreign Anki
// snapshot or erase the signal belonging to this device.
export async function decide(
  states: WordState[],
  removals: string[] = [],
  expectedManual?: ReadonlyMap<string, WordState>,
): Promise<void> {
  const keys = [...new Set([...states.map((state) => state.key), ...removals])];
  if (!keys.length) return;
  await db.transaction("rw", db.wordStates, async () => {
    const current = await db.wordStates.bulkGet(keys);
    const rows = new Map(keys.map((key, index) => [key, current[index]]));
    const changes = new Map<string, StoredWord | undefined>();

    // A delayed account response must not erase a newer local decision.
    function unchanged(key: string) {
      if (!expectedManual) return true;
      const row = rows.get(key);
      const local = row?.source === "manual" ? row : undefined;
      const expected = expectedManual.get(key);
      return (
        local?.status === expected?.status &&
        local?.updatedAt === expected?.updatedAt &&
        local?.knownAt === expected?.knownAt
      );
    }

    for (const key of removals) {
      const row = rows.get(key);
      if (row?.source === "manual" && unchanged(key)) changes.set(key, imported(row));
    }
    for (const state of states) {
      const { key } = state;
      if (!unchanged(key)) continue;
      const row = changes.has(key) ? changes.get(key) : rows.get(key);
      const next = visibleDecision(state);
      if (next.source === "manual") changes.set(key, overlay(next, imported(row)));
      else if (next.source === "import")
        changes.set(key, row?.source === "manual" ? overlay(row, next) : next);
      else if (next.source === "frequency-list" && !row) changes.set(key, next);
    }
    const writes: StoredWord[] = [];
    const deletes: string[] = [];
    for (const [key, row] of changes) {
      if (row) writes.push(row);
      else deletes.push(key);
    }
    if (deletes.length) await db.wordStates.bulkDelete(deletes);
    if (writes.length) await db.wordStates.bulkPut(writes);
  });
}

export async function withdraw(payload: MessageMap["word:unset"]) {
  const keys = lexicalKeyCandidates(payload.key, ...(payload.aliases ?? []), payload.scope ?? "");
  return db.transaction("rw", db.wordStates, async () => {
    const change = planWithdrawal(payload, await db.wordStates.bulkGet(keys));
    if (change.remove) await decide([], [change.remove]);
    if (change.put) await decide([change.put]);
    return { ...change, state: change.state && visibleDecision(change.state) };
  });
}

export async function reconcileImports(
  desired: ImportedAnkiWordState[],
  presences: AnkiWordPresence[],
) {
  return db.transaction("rw", db.wordStates, db.ankiWords, async () => {
    const rows = await db.wordStates.toArray();
    const byKey = new Map(rows.map((row) => [row.key, row]));
    const signals = rows.flatMap((row) => imported(row) ?? []);
    const { upserts, removals } = planImportedStateReconciliation(signals, desired);
    const writes: StoredWord[] = [];
    const deletes: string[] = [];
    for (const key of removals) {
      const row = byKey.get(key)!;
      if (row.source === "manual") writes.push(overlay(row));
      else deletes.push(key);
    }
    for (const signal of upserts) {
      const row = byKey.get(signal.key);
      writes.push(row?.source === "manual" ? overlay(row, signal) : signal);
    }
    if (deletes.length) await db.wordStates.bulkDelete(deletes);
    if (writes.length) await db.wordStates.bulkPut(writes);
    const presenceChanged = countAnkiWordPresenceChanges(await db.ankiWords.toArray(), presences);
    if (presenceChanged) {
      await db.ankiWords.clear();
      if (presences.length) await db.ankiWords.bulkPut(presences);
    }
    return { upserts, removals, presenceChanged };
  });
}
