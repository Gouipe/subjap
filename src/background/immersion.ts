import { TARGETS, type ImmersionReport, type Progress } from "@/core/immersion-report";
import { db } from "@/core/db";
import type { EncounterBatch, EncounterStats } from "@/core/immersion";

const REPLAY_MS = 10 * 60_000;
const DIVERSITY_CAP = 64;

function remember(list: string[], id?: string): void {
  if (id && list.length < DIVERSITY_CAP && !list.includes(id)) list.push(id);
}

const PROGRESS_KEY = "immersionProgress";
type Totals = Omit<Progress, "days"> & { dates: number[]; legacyDays: number };

// Read the old per-word counters once. Only the last date of each word was
// retained, so the union of those dates and the largest count give lower bounds.
async function totals(): Promise<Totals> {
  const saved = await db.settings.get(PROGRESS_KEY);
  if (saved) return saved.value as Totals;
  const result: Totals = { dotted: 0, words: 0, mixed: 0, dates: [], legacyDays: 0 };
  const dates = new Set<number>();
  await db.encounters.each(row => {
    const dotted = row.knownDotted + row.mixedDotted;
    result.dotted += dotted;
    if (dotted) result.words++;
    result.mixed += row.mixedDotted;
    if (row.lastDay) {
      const [y = 0, m = 0, d = 0] = row.lastDay.split("-").map(Number);
      dates.add(y * 10000 + m * 100 + d);
    }
    result.legacyDays = Math.max(result.legacyDays, row.days);
  });
  result.dates = [...dates];
  return result;
}

function progress({ dotted, words, mixed, dates, legacyDays }: Totals): Progress {
  return { dotted, words, mixed, days: Math.max(legacyDays, dates.length) };
}

export function immersionProgress(): Promise<Progress> {
  return db.transaction("r", db.encounters, db.settings, async () => progress(await totals()));
}

export function immersionReport(currentOptions: ImmersionReport["currentOptions"]): Promise<ImmersionReport> {
  return db.transaction("r", db.encounters, db.settings, async () => {
    const words: ImmersionReport["words"] = [];
    await db.encounters.each(row => {
      const { knownPlain, knownDotted, mixedPlain, mixedDotted, days } = row;
      words.push({
        word: row.key, knownPlain, knownDotted, mixedPlain, mixedDotted, days,
        probable: knownPlain + knownDotted + mixedDotted,
        contexts: row.contexts.length, sessions: row.sessions.length,
      });
    });
    return {
      version: 1 as const, exportedAt: new Date().toISOString(), currentOptions,
      targets: TARGETS, progress: progress(await totals()), diversityCap: DIVERSITY_CAP, words,
    };
  });
}

// One transaction for the whole line, including concurrent tabs. No raw cue history.
export async function recordEncounters(batch: EncounterBatch, now = new Date()): Promise<void> {
  const { context, session, known, words } = batch;
  const time = now.getTime();
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].join("-");
  await db.transaction("rw", db.encounters, db.settings, async () => {
    const rows = await db.encounters.bulkGet(words.map(word => word.key));
    const changes: EncounterStats[] = [];
    let dottedCount = 0;
    let newWords = 0;
    let activeDay = false;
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
      if (dotted) {
        dottedCount++;
        if (!row.knownDotted && !row.mixedDotted) newWords++;
      }
      row[counter]++;
      if (probable) {
        if (row.lastDay !== day) {
          row.days++;
          activeDay = true;
        }
        row.lastDay = day;
        row.lastEncounter = time;
        remember(row.contexts, context);
        remember(row.sessions, session);
      }
      changes.push(row);
    });
    if (activeDay || dottedCount) {
      // Read before bulkPut so the initial backfill excludes this batch.
      const summary = await totals();
      const today = now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
      const newDay = activeDay && !summary.dates.includes(today);
      if (newDay) {
        // Only dates after all legacy data can safely extend the old lower bound.
        if (summary.legacyDays > summary.dates.length && summary.dates.every(date => date < today)) {
          summary.legacyDays++;
        }
        summary.dates.push(today);
      }
      summary.dotted += dottedCount;
      summary.words += newWords;
      if (!known) summary.mixed += dottedCount;
      if (newDay || dottedCount) await db.settings.put({ key: PROGRESS_KEY, value: summary });
    }
    if (changes.length) await db.encounters.bulkPut(changes);
  });
}
