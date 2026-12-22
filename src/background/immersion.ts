import { db } from "@/core/db";
import type { EncounterBatch, EncounterStats } from "@/core/immersion";

const REPLAY_MS = 10 * 60_000;
const DIVERSITY_CAP = 64;

function remember(list: string[], id?: string): void {
  if (id && list.length < DIVERSITY_CAP && !list.includes(id)) list.push(id);
}

// One transaction for the whole line, including concurrent tabs. No raw cue history.
export async function recordEncounters(batch: EncounterBatch, now = new Date()): Promise<void> {
  const { context, session, known, words } = batch;
  const time = now.getTime();
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].join("-");
  await db.transaction("rw", db.encounters, async () => {
    const rows = await db.encounters.bulkGet(words.map(word => word.key));
    const changes: EncounterStats[] = [];
    words.forEach(({ key, dotted }, index) => {
      const row: EncounterStats = rows[index] ?? {
        key, knownPlain: 0, knownDotted: 0, mixedPlain: 0, mixedDotted: 0,
        days: 0, contexts: [], sessions: [], recent: [],
      };
      const probable = known || dotted;
      const previous = row.recent.find(item => item.context === context && time - item.time < REPLAY_MS);
      if (previous) {
        // A later reveal can turn an unmarked exposure into a probable encounter.
        if (previous.probable || !probable) return;
        row.mixedPlain--;
        previous.probable = true;
      } else {
        row.recent = row.recent.filter(item => time - item.time < REPLAY_MS).slice(-31);
        row.recent.push({ context, time, probable });
      }
      const counter = known
        ? (dotted ? "knownDotted" : "knownPlain")
        : (dotted ? "mixedDotted" : "mixedPlain");
      row[counter]++;
      if (probable) {
        if (row.lastDay !== day) row.days++;
        row.lastDay = day;
        row.lastEncounter = time;
        remember(row.contexts, context);
        remember(row.sessions, session);
      }
      changes.push(row);
    });
    if (changes.length) await db.encounters.bulkPut(changes);
  });
}
