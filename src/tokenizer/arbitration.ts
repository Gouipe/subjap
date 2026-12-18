import { toHiragana } from "@/core/kana";
import type { DictionaryEntry, Token } from "@/core/types";
import { markParentheticalTokens } from "@/subtitles/parenthetical";
import { isNegative } from "./group";
import data from "../dictionary/jmdict-alternatives.json?raw";

const index = new Map<string, DictionaryEntry[]>();
for (const entry of (JSON.parse(data) as { entries: DictionaryEntry[] }).entries) {
  for (const form of new Set([...entry.spellings!, ...entry.readings!])) {
    const entries = index.get(form) ?? [];
    entries.push(entry);
    index.set(form, entries);
  }
}

interface Choice {
  start: number;
  end: number;
  entry: DictionaryEntry;
  pos: string;
  score: number;
  reading: string;
  label?: string;
  rejected?: "reading" | "context";
}

const normalize = (s: string) => s.replace(/ねえ$/u, "ない");
const boundary = (t?: Token) => !t || /[\s。、！？!?…]/u.test(t.surface);
const pos = (t?: Token) => t?.partOfSpeech[0];

// Scores are gains over keeping the morphological path (zero). A dictionary
// hit alone never pays for a boundary. Require evidence for a change of role.
function evidence(tokens: Token[], start: number, end: number, entry: DictionaryEntry) {
  const first = pos(tokens[start]);
  const last = pos(tokens[end - 1]);
  const before = tokens[start - 1];
  const tail = tokens[end - 1]!;
  // A single visual line break is a separate spacer between words.
  const next = tokens[end]?.surface === "\n" ? tokens[end + 1] : tokens[end];
  const has = (tag: string) => entry.partOfSpeech.includes(tag);
  const tagged = (tag: string) => entry.senses.some(s => s.tags?.includes(tag));
  const parts = tokens.slice(start, end).filter(t => t.surface !== "\n");
  const size = parts.length;
  const kana = parts.every(t => /^[ぁ-ゖ\n]+$/u.test(t.surface));
  if (size === 1) {
    // The predicate wrapper can conceal a compound already resolved by
    // split-words. Do not reinterpret its polite inflection as a new head.
    if (tail.components?.some(t => t.dictionaryCompound)) return;
    if (!tail.components?.some(isNegative)) return;
    const standalone = has("int") || (has("exp") && !entry.spellings?.length && tail.grammar?.length);
    if (standalone && first === "動詞" && kana && boundary(before) && boundary(next))
      return { pos: "表現", score: 3 };
    return;
  }
  // いくら何でも is a fixed concession. Only its internal pause is
  // optional. Never let a skipped space license a shorter dictionary hit.
  if (entry.headword === "いくら何でも" && has("exp") && last === "助詞" &&
      /^(?:いくら|幾ら)$/u.test(parts[0]!.surface))
    return { pos: "表現", score: 5 };
  if (parts.some(t => t.surface === " ")) return;

  // A line break can split a quotation. Require an actual left pause,
  // and a detached marker on the right (never the start of から).
  if (has("conj") && has("exp") && first === "助詞" && size === 3 &&
      /^(?:と|って)$/u.test(parts[0]!.surface) && parts[1]?.lemma === "言う" &&
      tail.surface === "か") {
    const left = before?.surface === "\n" ? tokens[start - 2] : before;
    if ((!left || /^[。、！？!?…]$/u.test(left.surface)) && boundary(tokens[end]))
      return { pos: "接続詞", score: 5 };
    return;
  }

  // やら here marks uncertainty, unlike topic は after an ordinary adverb.
  if (entry.headword === "どうやら" && first === "副詞" && last === "助詞")
    return { pos: "副詞", score: 4 };
  // Standalone connective only. In 答えはそれなのに the pronoun is a predicate.
  if (entry.headword === "それなのに" && first === "代名詞" &&
      (boundary(before) || before?.surface === "：" || before?.surface === ":"))
    return { pos: "接続詞", score: 4 };

  // Fixed indifference, unlike productive permission (食べてもいい).
  if (has("exp") && has("adj-ix") && first === "副詞" && last === "形容詞" &&
      size === 4 && parts[1]?.surface === "で" && parts[2]?.surface === "も")
    return { pos: "表現", score: 5 };
  if (has("adj-pn")) {
    if (first === "副詞" && last === "動詞" && !tail.grammar?.length && kana && (pos(next) === "名詞" ||
        pos(next) === "代名詞" || pos(next) === "形状詞" || next?.surface === "の"))
      return { pos: "連体詞", score: 5 };
    return;
  }
  if (has("exp") && !has("adv") && size >= 3 && (first === "助詞" || first === "代名詞") &&
      pos(parts[1]) === "助詞" && last === "動詞" && tokens[end - 1]?.grammar?.length) {
    const gloss = entry.senses[0]?.glosses ?? [];
    if (entry.headword === "とは限らない" && tail.components?.some(isNegative))
      return { pos: "表現", score: 6, label: "négation partielle" };
    if (gloss.includes("perhaps")) return { pos: "表現", score: 6, label: "possibilité" };
  }
  if (has("adj-i") && size === 2 && first === "動詞" && last === "動詞" && tokens[end - 1]?.grammar?.length)
    return { pos: "形容詞", score: 4 };
  if (has("adv") && (first === "代名詞" || first === "副詞") && kana &&
      (last === "助詞" || last === "動詞") && (tagged("uk") || !entry.spellings?.length)) {
    // A copula + question particle before a verb may introduce an
    // embedded question. Keep it compositional in that context.
    if (pos(parts[1]) === "助動詞" && pos(next) === "動詞") return;
    if (has("int") && last === "助詞") return;
    if (pos(next) === "助詞" && !has("adj-no")) return;
    if (size === 2 && last === "助詞" &&
        (first === "副詞" || (has("n") && !has("adj-no")) ||
         (!has("adj-no") && !(entry.common && tail.partOfSpeechDetails?.includes("格助詞"))))) return;
    return { pos: "副詞", score: last === "動詞" ? 5 : 3 };
  }
  if (has("conj") && first === "代名詞" && size >= 3 && boundary(before) && tagged("uk"))
    return { pos: "接続詞", score: 3 };
  if (!has("int") && !has("exp")) return;
  const polite = tagged("pol") || tagged("hum");
  const imperative = tail.conjugationForm?.startsWith("命令形");
  // Strong evidence for a fixed register beats a shorter noun embedded
  // inside it. A productive verb + imperative keeps its inflection.
  if ((first === "接頭辞" || first === "感動詞" || first === "名詞") &&
      ((polite && !has("n") && (last === "動詞" || last === "接尾辞")) ||
       (imperative && first !== "感動詞") || (has("int") && first === "接頭辞" && !has("n"))))
    return { pos: "表現", score: 6 };
  if (first === "形容詞" && last === "接尾辞" && has("n"))
    return { pos: "名詞", score: 4 };
}

function materialize(tokens: Token[], choice: Choice): Token {
  const { start, end, entry, reading, label } = choice;
  const parts = tokens.slice(start, end);
  const surface = parts.map(t => t.surface).join("");
  return {
    surface, startOffset: parts[0]!.startOffset, endOffset: parts.at(-1)!.endOffset,
    reading: parts.map(t => t.reading).join("").replaceAll(" ", ""), dictionaryReading: reading,
    lemma: entry.headword, canonicalKey: entry.headword, dictionaryForm: entry.headword,
    partOfSpeech: [choice.pos], dictionaryCompound: true, lexicalEntry: entry,
    ...(entry.partOfSpeech.includes("exp") && !label ? { expressionWords: parts } : {}),
    components: parts.flatMap(t => t.components ?? [t]),
    ...(label ? { grammarOnly: true, grammar: [{ surface, kind: "other", label }] } : {}),
  };
}

/** Maximum total evidence on disjoint spans. Equal paths keep the original
 * token at the disputed start. Trace is opt-in and never logs cue text. */
export function arbitrate(tokens: Token[], trace?: (choice: Choice) => void): Token[] {
  const hidden = markParentheticalTokens(tokens);
  const gains = new Array<number>(tokens.length + 1).fill(0);
  const path = new Map<number, Choice>();
  for (let start = tokens.length - 1; start >= 0; start--) {
    let best = gains[start + 1]!;
    let winner: Choice | undefined;
    let surface = "", reading = "";
    for (let j = start; j < Math.min(tokens.length, start + 6); j++) {
      const t = tokens[j]!;
      if (hidden[j] || t.lexicalEntry || t.dictionaryCompound) break;
      if (j > start && (t.startOffset == null || tokens[j - 1]!.endOffset !== t.startOffset)) break;
      if (j > start && t.surface === "\n") continue;
      if (t.surface === " " && j === start + 1 && /^(?:いくら|幾ら)$/u.test(surface)) continue;
      if (!t.reading) break;
      surface += t.surface.replaceAll("\n", "");
      reading += toHiragana(t.reading);
      const form = t.grammar?.length ? normalize(surface) : surface;
      for (const entry of index.get(form) ?? []) {
        // UniDic pronounces written 言う as ゆう. Only reconcile it with
        // JMdict's いう on the exact marker spelling, never on a kana guess.
        const base = /^(?:と|って)言うか$/u.test(form)
          ? reading.replace(/ゆうか$/u, "いうか")
          : t.grammar?.length ? normalize(reading) : reading;
        const match = entry.readings!.some(r => toHiragana(r) === base) &&
          (entry.spellings!.includes(form) || form === reading || form === base);
        const role = match && evidence(tokens, start, j + 1, entry);
        const choice = { start, end: j + 1, entry, reading: base, ...(role || { pos: "", score: 0 }) };
        trace?.(role ? choice : { ...choice, rejected: match ? "context" : "reading" });
        if (!role) continue;
        const total = gains[j + 1]! + role.score * 10 + Number(entry.common);
        if (total === best) winner = undefined;
        if (total > best) {
          best = total;
          winner = choice;
        }
      }
    }
    if (winner) path.set(start, winner);
    gains[start] = winner ? best : gains[start + 1]!;
  }
  const result: Token[] = [];
  for (let i = 0; i < tokens.length;) {
    const choice = path.get(i);
    result.push(choice ? materialize(tokens, choice) : tokens[i]!);
    i = choice?.end ?? i + 1;
  }
  return result;
}
