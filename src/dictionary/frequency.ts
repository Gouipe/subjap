import { isNonLexicalToken } from "@/vocabulary/presentation";
import { honorificBase } from "@/core/honorifics";
import { toHiragana } from "@/core/kana";

/** JPDB stays independent of the two video sources for triage and AI examples. */
export const FREQUENCY_DATA_VERSION = "jpdb-v2.2-20241013-v6";

export const SUBTITLE_FREQUENCY_PATH = "frequency/jpdb-v2.2-top10000.tsv";

export interface FrequencyEntry {
  key: string;
  /** Best rank of the spelling, whatever its reading. */
  rank: number;
  /** A kanji spelling's rank per reading (未だ: まだ 90th; いまだ unranked). */
  readings?: Record<string, number>;
}

function normalizeKey(value: string): string {
  return value.trim().normalize("NFKC");
}

function isLearningEntry(key: string): boolean {
  return key.length > 0 && key !== "[TOTAL]" && !/[<>[\]]/.test(key);
}

function entriesFromBestRanks(bestRanks: Map<string, number>): FrequencyEntry[] {
  return [...bestRanks.entries()]
    .map(([key, rank]) => ({ key, rank }))
    .sort((a, b) => a.rank - b.rank || a.key.localeCompare(b.key));
}

/**
 * Parse the bundled JPDB list: `word<TAB>rank`, plus
 * `<TAB>reading` on each reading of a kanji spelling.
 */
export function parseFrequencyList(text: string): FrequencyEntry[] {
  const bestRanks = new Map<string, number>();
  const readingRanks = new Map<string, Record<string, number>>();

  for (const line of text.split(/\r?\n/)) {
    const [rawKey, rawRank, rawReading] = line.split("\t");
    const key = normalizeKey(rawKey ?? "");
    const rank = Number.parseInt(rawRank ?? "", 10);
    if (!isLearningEntry(key) || !Number.isFinite(rank) || rank < 1) continue;

    bestRanks.set(key, Math.min(bestRanks.get(key) ?? Infinity, rank));
    const reading = normalizeKey(rawReading ?? "");
    if (reading) {
      const readings = readingRanks.get(key) ?? {};
      readings[reading] = Math.min(readings[reading] ?? Infinity, rank);
      readingRanks.set(key, readings);
    }
  }

  return entriesFromBestRanks(bestRanks).map((entry) => {
    const readings = readingRanks.get(entry.key);
    return readings ? { ...entry, readings } : entry;
  });
}

function extensionUrl(path: string): string {
  if (typeof chrome !== "undefined" && chrome.runtime?.getURL) {
    return chrome.runtime.getURL(path);
  }
  return `/${path}`;
}

async function fetchSubtitleFrequencyRanks(path: string): Promise<FrequencyEntry[]> {
  const response = await fetch(extensionUrl(path));
  if (!response.ok) {
    throw new Error(`Subtitle frequency list HTTP ${response.status}: ${response.statusText}`);
  }
  return parseFrequencyList(await response.text());
}

export async function fetchJapaneseFrequencyRanks(): Promise<FrequencyEntry[]> {
  return fetchSubtitleFrequencyRanks(SUBTITLE_FREQUENCY_PATH);
}

// A spelling-sensitive source independent of the UniDic analysis being checked.
let jiten: Promise<Map<string, FrequencyEntry["readings"]>> | undefined;
export async function jitenReadingEvidence(form: string) {
  jiten ??= fetchSubtitleFrequencyRanks("frequency/jiten-anime-top20000.tsv")
    .then(entries => new Map(entries.map(entry => [entry.key, entry.readings])))
    .catch((error: unknown) => {
      console.warn("[SubJap] Jiten reading evidence unavailable:", error);
      return new Map<string, FrequencyEntry["readings"]>();
    });
  return (await jiten).get(form);
}

export const ANIME_FREQUENCY_PATH = "frequency/anime-unidic.tsv";

const EXCLUDED = new Set(["助詞", "助動詞", "感動詞", "フィラー", "言いよどみ", "空白"]);

/** Filter after ranking so grammatical units retain their place in each corpus. */
export function isVideoLexeme(surface: string, pos: string): boolean {
  return !!pos && !EXCLUDED.has(pos) && !isNonLexicalToken({ surface, partOfSpeech: [pos] });
}

/** Sum sublinear contributions after merging all forms within each title. */
export function addAnimeTitle(scores: Map<string, number>, counts: ReadonlyMap<string, number>) {
  for (const [key, count] of counts) {
    // Integer millionths keep ties independent of the order of the titles.
    const weight = Math.round(Math.sqrt(count) * 1_000_000);
    scores.set(key, (scores.get(key) ?? 0) + weight);
  }
}

/** Offline export. A tie across the cutoff keeps every key at that rank. */
export function rankAnimeLexemes(counts: ReadonlyMap<string, number>, limit: number): string[] {
  const sorted = [...counts].sort(([a, x], [b, y]) => y - x || (a < b ? -1 : a > b ? 1 : 0));
  const rows: string[] = [];
  let rank = 0;
  for (const [i, [key, count]] of sorted.entries()) {
    if (count !== sorted[i - 1]?.[1]) rank = i + 1;
    if (rank > limit) break;
    const [lemma, reading, pos] = key.split("\t");
    if (lemma && reading && pos && isVideoLexeme(lemma, pos)) {
      rows.push([lemma, rank, reading, pos].join("\t"));
    }
  }
  return rows;
}

export interface VideoFrequencyIndex {
  source: "anime" | "conversation";
  ranks: ReadonlyMap<string, number>;
  aliases: ReadonlyMap<string, number>;
  expressions: ReadonlyMap<string, number>;
}

/**
 * Both corpora rank UniDic lexemes by reading and POS.
 * Both lists arrive in source order. Keep the first occurrence of a duplicate
 * key and every distinct key in a tie, without renumbering.
 */
export function parseVideoFrequencyList(
  text: string,
  source: VideoFrequencyIndex["source"],
): VideoFrequencyIndex {
  const ranks = new Map<string, number>();
  const aliases = new Map<string, number>();
  const expressions = new Map<string, number>();
  for (const line of text.split(/\r?\n/u)) {
    const fields = line.split("\t");
    if (source === "anime" && (fields[0] === "[alias]" || fields[0] === "[Jiten]")) {
      const alias = fields[0] === "[alias]";
      const rank = Number(fields[1]);
      const parts = fields.slice(2).map(normalizeKey);
      if (parts.length !== (alias ? 4 : 2) || parts.some(p => !p) ||
          !/^[1-9]\d*$/u.test(fields[1] ?? "") || !Number.isSafeInteger(rank)) continue;
      const index = alias ? aliases : expressions;
      const key = parts.join("\t");
      if (!index.has(key)) index.set(key, rank);
      continue;
    }
    if (fields.length !== 4) continue;
    const [form = "", rawRank = "", kana = "", pos = "*"] = fields.map(normalizeKey);
    const rank = Number(rawRank);
    if (
      !isLearningEntry(form) ||
      !/^[1-9]\d*$/u.test(rawRank) ||
      !Number.isSafeInteger(rank) ||
      !kana ||
      !pos
    )
      continue;
    const key = [form, toHiragana(kana), pos].join("\t");
    if (!ranks.has(key)) ranks.set(key, rank);
  }
  return { source, ranks, aliases, expressions };
}

interface FrequencyMatch {
  rank: number;
  base?: string;
  jiten?: true;
}

export function rankVideoTerm(term: string, index: VideoFrequencyIndex): number | undefined {
  return matchVideoTerm(term, index)?.rank;
}

/** Resolve one frequencyTerm key and retain the source of a borrowed rank. */
export function matchVideoTerm(term: string, index: VideoFrequencyIndex): FrequencyMatch | undefined {
  const [form, reading, lexeme, pos, extra] = term.split("\t");
  if (!form || !reading || !lexeme || !pos || extra !== undefined) return undefined;
  const rank = (word: string, kana = reading) => {
    const value = index.ranks.get([word, kana, pos].join("\t"));
    return value === undefined ? undefined : { rank: value };
  };

  const exact = rank(lexeme);
  if (exact !== undefined) return exact;
  const alias = index.aliases.get(term);
  if (alias) return { rank: alias };
  const base = honorificBase(form, reading, pos);
  if (base) {
    // The JMdict headword and UniDic may spell the prefix differently.
    const full = (form !== lexeme ? rank(form) : undefined) ?? rank("御" + base);
    if (full) return full;
    const noun = rank(base, reading.slice(1));
    if (noun) return { ...noun, base };
  }
  // These common alternations are grouped under the lemma reading.
  if (lexeme === "良い" && reading === "いい") return rank(lexeme, "よい");
  if (lexeme === "皆" && reading === "みんな") return rank(lexeme, "みな");

  // UniDic conjugates 信じる as 信ずる. Change the reading together with
  // the ending, and only for verbs whose lexeme confirms that alternation.
  if (pos === "動詞" && lexeme.endsWith("ずる") && /[じず]る$/u.test(reading)) {
    const modern = rank(lexeme.slice(0, -2) + "じる", reading.slice(0, -2) + "じる");
    const literary = rank(lexeme, reading.slice(0, -2) + "ずる");
    if (literary || modern) return literary ?? modern;
  }
  // Only prevalidated multi-unit forms. Never infer a word from kana alone.
  const fallback = index.expressions.get([form, reading].join("\t"));
  return fallback ? { rank: fallback, jiten: true } : undefined;
}
