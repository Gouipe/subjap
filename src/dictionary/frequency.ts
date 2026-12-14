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

async function fetchSubtitleFrequencyRanks(): Promise<FrequencyEntry[]> {
  const response = await fetch(extensionUrl(SUBTITLE_FREQUENCY_PATH));
  if (!response.ok) {
    throw new Error(`Subtitle frequency list HTTP ${response.status}: ${response.statusText}`);
  }
  return parseFrequencyList(await response.text());
}

export async function fetchJapaneseFrequencyRanks(): Promise<FrequencyEntry[]> {
  return fetchSubtitleFrequencyRanks();
}

export const ANIME_FREQUENCY_PATH = "frequency/jiten-anime-top20000.tsv";

export interface VideoFrequencyIndex {
  source: "anime" | "conversation";
  ranks: ReadonlyMap<string, number>;
}

/**
 * Jiten ranks written forms. CEJC ranks UniDic lexemes by reading and POS.
 * Both lists arrive in source order. Keep the first occurrence of a duplicate
 * key and every distinct key in a tie, without renumbering.
 */
export function parseVideoFrequencyList(
  text: string,
  source: VideoFrequencyIndex["source"],
): VideoFrequencyIndex {
  const ranks = new Map<string, number>();
  for (const line of text.split(/\r?\n/u)) {
    const fields = line.split("\t");
    if (fields.length !== (source === "anime" ? 3 : 4)) continue;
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
  return { source, ranks };
}

// A different kanji can change the sense even under a shared UniDic lexeme
// (撮る / 取る). Only use verified alternate spellings when the written one
// is missing from Jiten. A kana reading alone is not evidence of identity.
const ANIME_VARIANTS = new Map([
  // JMdict 2083140 lists both readings for the same spelling.
  ["どうでも良い\tどうでもいい", "どうでもいい"],
  ["どうでも良い\tどうでもよい", "どうでもよい"],
  ["未だ\tいまだ", "いまだ"],
  ["明日\tあす", "あす"],
  ["見付ける\tみつける", "見つける"],
  ["云う\tいう", "言う"],
  ["観る\tみる", "見る"],
  ["恐い\tこわい", "怖い"],
]);

interface FrequencyMatch {
  rank: number;
  base?: string;
}

export function rankVideoTerm(term: string, index: VideoFrequencyIndex): number | undefined {
  return matchVideoTerm(term, index)?.rank;
}

/** Resolve one frequencyTerm key and retain the source of a borrowed rank. */
export function matchVideoTerm(term: string, index: VideoFrequencyIndex): FrequencyMatch | undefined {
  const [form, reading, lexeme, pos, extra] = term.split("\t");
  if (!form || !reading || !lexeme || !pos || extra !== undefined) return undefined;
  const anime = index.source === "anime";
  const rank = (word: string, kana = reading) => {
    const value = index.ranks.get([word, kana, anime ? "*" : pos].join("\t"));
    return value === undefined ? undefined : { rank: value };
  };

  if (anime) {
    const exact = rank(form);
    if (exact !== undefined) return exact;
    const variant = ANIME_VARIANTS.get([form, reading].join("\t"));
    if (variant) return rank(variant);
    if (form !== lexeme && /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u.test(form)) {
      // Stylistic katakana, then the lexeme chosen by UniDic under this
      // reading. Never pick an unrelated kanji by pronunciation alone.
      const kanaRank = rank(toHiragana(form)) ?? rank(lexeme);
      if (kanaRank !== undefined) return kanaRank;
    }
  } else {
    const exact = rank(lexeme);
    if (exact !== undefined) return exact;
    const base = honorificBase(form, reading, pos);
    if (base) {
      // The JMdict headword and UniDic may spell the prefix differently.
      const full = (form !== lexeme ? rank(form) : undefined) ?? rank("御" + base);
      if (full) return full;
      const noun = rank(base, reading.slice(1));
      return noun && { ...noun, base };
    }
    // These common alternations are grouped under the lemma reading.
    if (lexeme === "良い" && reading === "いい") return rank(lexeme, "よい");
    if (lexeme === "皆" && reading === "みんな") return rank(lexeme, "みな");
  }

  // UniDic conjugates 信じる as 信ずる. Change the reading together with
  // the ending, and only for verbs whose lexeme confirms that alternation.
  if (pos === "動詞" && lexeme.endsWith("ずる") && /[じず]る$/u.test(reading)) {
    const modern = rank(lexeme.slice(0, -2) + "じる", reading.slice(0, -2) + "じる");
    const literary = rank(lexeme, reading.slice(0, -2) + "ずる");
    return anime ? (modern ?? literary) : (literary ?? modern);
  }
  return undefined;
}
