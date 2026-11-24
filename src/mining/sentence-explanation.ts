// ---------------------------------------------------------------------------
// SubJap — « Expliquer la phrase »: AI breakdown of a subtitle into logical blocks
// ---------------------------------------------------------------------------
//
// The learner asks for it (T or the word card's button); nothing is sent
// otherwise. The answer is kept for the page's lifetime so asking again, or
// mining a word of the same subtitle, needs no new request.

import { sendMessage } from "@/core/messaging";
import { DEFAULT_SENTENCE_PROMPT, getAiSettings } from "@/core/ai-settings";
import { isNonLexicalToken } from "@/core/frequency";
import type { Token } from "@/core/types";

export type ExplanationToken = Pick<Token, "surface" | "partOfSpeech"> &
  Partial<Pick<Token, "partOfSpeechDetails" | "lemma">>;

export interface SentenceExplanationInput {
  /** Subtitle being explained, as displayed. */
  sentence: string;
  /** Neighbouring subtitles, context only ("" when there is none). */
  previous: string;
  next: string;
  /** Readings SubJap shows for the subtitle's kanji words, e.g. « 中（なか） »; "" if unknown. */
  readings: string;
  /** SubJap's words of the subtitle, in order; [] when not analysed yet. */
  tokens: ExplanationToken[];
}

/** Particles, auxiliaries and suffixes never start a 文節: they follow their word. */
function isAttachedToken(token: ExplanationToken): boolean {
  return (
    token.partOfSpeech.length > 0 &&
    token.partOfSpeech.every((pos) => pos === "助詞" || pos === "助動詞" || pos === "接尾辞")
  );
}

const isPredicate = (token: ExplanationToken): boolean =>
  token.partOfSpeech.includes("動詞") || token.partOfSpeech.includes("形容詞");

/**
 * True when `token` belongs to the 文節 of the word before it: a particle,
 * an auxiliary, an auxiliary verb after a verb (理解し + きれない, 書いて +
 * みる), or する after a noun that takes it (理解 + し).
 */
function attachesToPrevious(token: ExplanationToken, previous: ExplanationToken | undefined): boolean {
  if (isAttachedToken(token)) return true;
  if (!previous) return false;
  const details = token.partOfSpeechDetails ?? [];
  if (isPredicate(token) && details.includes("非自立可能") && isPredicate(previous)) return true;
  return (
    token.partOfSpeech.includes("動詞") &&
    token.lemma === "為る" &&
    previous.partOfSpeech.includes("名詞") &&
    (previous.partOfSpeechDetails ?? []).includes("サ変可能")
  );
}

/**
 * 文節 from SubJap's own analysis: a word with the particles and auxiliaries
 * after it (次は | キミを | 乗せてると | いいんだけど). Only a suggestion for
 * the AI, which may group neighbouring blocks or fix a wrong one.
 */
export function proposeBunsetsu(tokens: readonly ExplanationToken[]): string[] {
  const groups: string[] = [];
  let current = "";
  let afterPrefix = false;
  tokens.forEach((token, index) => {
    if (isNonLexicalToken(token)) {
      if (current) groups.push(current);
      current = "";
      afterPrefix = false;
      return;
    }
    if (current && (afterPrefix || attachesToPrevious(token, tokens[index - 1]))) {
      current += token.surface;
    } else {
      if (current) groups.push(current);
      current = token.surface;
    }
    afterPrefix = token.partOfSpeech.includes("接頭辞");
  });
  if (current) groups.push(current);
  return groups;
}

export interface SentenceChunk {
  /** Exact characters of the subtitle. */
  text: string;
  meaning: string;
  /** What the block attaches to or why its form matters; "" when obvious. */
  role: string;
}

/** A clause of the subtitle, with its 文節; [] when the clause is a single one. */
export interface SentenceClause extends SentenceChunk {
  chunks: SentenceChunk[];
}

export interface SentenceExplanation {
  sentence: string;
  clauses: SentenceClause[];
  translation: string;
}

/**
 * Finest blocks, in order: a clause's 文節, or the clause itself when it has
 * none. They are what the subtitle underlines.
 */
export function explanationBlocks(explanation: SentenceExplanation): SentenceChunk[] {
  return explanation.clauses.flatMap((clause) => (clause.chunks.length > 0 ? clause.chunks : [clause]));
}

const MAX_CLAUSES = 6;
const MAX_CLAUSE_CHUNKS = 8;
/** Must be one of the Worker's MODELS (worker/src/index.ts). */
const SENTENCE_MODEL = "gpt-6.2-sol";

const NO_ROMAJI =
  "En français. Tout mot ou toute lecture japonaise s'écrit en kana ou en kanji, jamais en rōmaji.";

const CHUNK_PROPERTIES = {
  text: { type: "string", maxLength: 60 },
  meaning: { type: "string", maxLength: 120, description: NO_ROMAJI },
  role: { type: "string", maxLength: 160, description: NO_ROMAJI },
};

const RESPONSE_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    clauses: {
      type: "array",
      maxItems: MAX_CLAUSES,
      items: {
        type: "object",
        properties: {
          ...CHUNK_PROPERTIES,
          chunks: {
            type: "array",
            maxItems: MAX_CLAUSE_CHUNKS,
            description: "Les 文節 de la proposition ; liste vide si elle n'en a qu'un.",
            items: {
              type: "object",
              properties: CHUNK_PROPERTIES,
              required: ["text", "meaning", "role"],
              additionalProperties: false,
            },
          },
        },
        required: ["text", "meaning", "role", "chunks"],
        additionalProperties: false,
      },
    },
    translation: { type: "string", maxLength: 300 },
  },
  required: ["clauses", "translation"],
  additionalProperties: false,
};

const cache = new Map<string, SentenceExplanation>();
/** Latest explanation per subtitle text, for the mining dialog. */
const bySentence = new Map<string, SentenceExplanation>();

function singleLine(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/gu, " ").trim().slice(0, maxLength);
}

/** Spaces and punctuation do not change which characters a block covers. */
export function comparable(text: string): string {
  return text.replace(/[\s\p{P}\p{S}]/gu, "");
}

function buildPrompt(input: SentenceExplanationInput, template: string): string {
  const values: Record<string, string> = {
    sentence: input.sentence,
    previous: input.previous || "aucun",
    next: input.next || "aucun",
    readings: input.readings || "inconnues",
  };
  const prompt = template.replace(/\{\{([a-zA-Z]+)\}\}/g, (placeholder, key: string) =>
    values[key] ?? placeholder,
  );
  // Appended whatever the editable instructions say, including ones saved
  // before these rules existed: the word card's readings win, never romaji.
  const rules = [
    "Règles toujours applicables :",
    "- N'écris jamais de rōmaji : tout mot, verbe, particule ou lecture japonaise s'écrit en kana ou en kanji (いる, et non iru ; なか, et non naka).",
    "- Deux niveaux : la réplique se découpe en propositions, chaque proposition en sous-blocs d'un 文節 chacun (un verbe composé ou une expression figée reste un seul sous-bloc). Une proposition d'un seul 文節 a une liste de sous-blocs vide.",
    "- Une proposition s'arrête après une forme qui la relie à la suite : 〜て／〜で, 〜ば, 〜たら, 〜なら, 〜から, 〜ので, 〜けど／〜が, 〜のに, 〜ながら, 〜まま（で）, 〜ように, 〜ために, 〜と (condition)… Une réplique qui en contient une a donc au moins deux propositions ; ne fais une seule proposition que pour une réplique vraiment simple.",
    "- Un sous-bloc ne coupe jamais un verbe de son auxiliaire ni un nom de son する : 理解しきれない, 勉強している, 食べてしまった restent entiers.",
    "- Quand une forme non évidente porte le sens, explique brièvement sa formation et le rôle de ses éléments (base + auxiliaire ou suffixe), par exemple うまい → うま + そう : la terminaison い disparaît et そう marque l'apparence.",
  ];
  if (input.readings) {
    rules.push(
      `- Lectures des mots en kanji dans ce contexte : ${input.readings}. Quand tu cites une lecture, reprends celle-ci en hiragana, jamais une autre lecture du kanji.`,
    );
  }
  const bunsetsu = proposeBunsetsu(input.tokens);
  if (bunsetsu.length > 1) {
    rules.push(
      `- Découpage en 文節 proposé par l'analyseur de SubJap : ${bunsetsu.join(" | ")}. Pars-en pour les sous-blocs : corrige un 文節 mal coupé, réunis-en deux seulement pour un verbe composé ou une expression figée, mais ne sépare jamais une particule ou un auxiliaire du mot qui le précède.`,
    );
  }
  return `${prompt}\n\n${rules.join("\n")}`;
}

/** Keep the blocks that really come from the subtitle; reject an answer without any. */
export function parseSentenceExplanation(
  value: string,
  sentence: string,
  tokens: readonly ExplanationToken[] = [],
): SentenceExplanation {
  const parsed: unknown = JSON.parse(value);
  if (!parsed || typeof parsed !== "object") throw new Error("Réponse IA invalide.");
  const record = parsed as Record<string, unknown>;
  const rawClauses = Array.isArray(record.clauses) ? record.clauses : [];
  const source = comparable(sentence);
  let clauses: SentenceClause[] = [];
  for (const raw of rawClauses.slice(0, MAX_CLAUSES)) {
    const clause = parseChunk(raw, source);
    if (!clause) continue;
    const rawChunks = Array.isArray((raw as Record<string, unknown>).chunks)
      ? ((raw as Record<string, unknown>).chunks as unknown[])
      : [];
    const chunks = rawChunks
      .slice(0, MAX_CLAUSE_CHUNKS)
      .map((item) => parseChunk(item, comparable(clause.text)))
      .filter((chunk): chunk is SentenceChunk => chunk !== null);
    const parts = chunks.length > 0
      ? fillGaps(chunks, comparable(clause.text), (text) => ({ text, meaning: "", role: "" }))
      : [];
    clauses.push({ ...clause, chunks: parts });
  }
  const translation = singleLine(record.translation, 300);
  if (clauses.length === 0 && !translation) {
    throw new Error("L’IA n’a pas pu découper cette phrase. Réessaie.");
  }
  if (clauses.length > 0) {
    clauses = fillGaps(clauses, source, (text) => ({ text, meaning: "", role: "", chunks: [] }));
  }

  clauses = attachGrammarOnlyChunks(clauses, tokens, 0, (previous, clause) => {
    // Its words go on as one more 文節 of the clause before, merged below.
    if (previous.chunks.length > 0) {
      const { text, meaning, role } = clause;
      previous.chunks.push(...(clause.chunks.length > 0 ? clause.chunks : [{ text, meaning, role }]));
    }
    return previous.chunks.length > 0;
  });
  const tokenText = tokens.map((token) => comparable(token.surface)).join("");
  let cursor = 0;
  clauses = clauses.map((clause) => {
    const at = tokenText.indexOf(comparable(clause.text), cursor);
    if (at >= 0) cursor = at + comparable(clause.text).length;
    const chunks = attachGrammarOnlyChunks(clause.chunks, tokens, Math.max(at, 0));
    // One 文節 spanning the whole clause says nothing more than the clause.
    if (chunks.length === 1 && comparable(chunks[0]!.text) === comparable(clause.text)) {
      return { ...clause, role: clause.role || chunks[0]!.role, chunks: [] };
    }
    return { ...clause, chunks };
  });
  // A single clause holding the whole line adds a level that says nothing:
  // its 文節 are shown directly.
  const only = clauses[0];
  if (clauses.length === 1 && only && only.chunks.length > 1 && comparable(only.text) === source) {
    clauses = only.chunks.map((chunk) => ({ ...chunk, chunks: [] }));
  }
  return { sentence, clauses, translation };
}

/**
 * Blocks covering all of `whole` (comparable characters), in order: a part
 * the AI left out (ままで forgotten among a clause's 文節) becomes a block of
 * its own, without meaning, so the subtitle never loses words. A block out
 * of order or overlapping the previous one is dropped.
 */
function fillGaps<T extends SentenceChunk>(items: T[], whole: string, make: (text: string) => T): T[] {
  const result: T[] = [];
  let cursor = 0;
  for (const item of items) {
    const characters = comparable(item.text);
    const at = whole.indexOf(characters, cursor);
    if (at < 0) continue;
    if (at > cursor) result.push(make(whole.slice(cursor, at)));
    result.push(item);
    cursor = at + characters.length;
  }
  if (result.length > 0 && cursor < whole.length) result.push(make(whole.slice(cursor)));
  return result;
}

/** A block whose characters come from `source`, or null. */
function parseChunk(raw: unknown, source: string): SentenceChunk | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Record<string, unknown>;
  const text = singleLine(item.text, 60);
  const meaning = singleLine(item.meaning, 120);
  if (!text || !meaning || !comparable(text) || !source.includes(comparable(text))) return null;
  return { text, meaning, role: singleLine(item.role, 160) };
}

/**
 * Safety net under the AI's split: a block made only of particles or
 * auxiliaries (は, を, だけど alone) joins the block before it, its
 * explanation added to that block's role. `from` is where the blocks start in
 * the subtitle's characters; `absorb` may take the block in another way, and
 * returns true when it did.
 */
export function attachGrammarOnlyChunks<T extends SentenceChunk>(
  chunks: T[],
  tokens: readonly ExplanationToken[],
  from = 0,
  absorb?: (previous: T, chunk: T) => boolean,
): T[] {
  if (tokens.length === 0) return chunks;
  const words: Array<{ token: ExplanationToken; previous?: ExplanationToken; start: number; end: number }> = [];
  let text = "";
  for (const [index, token] of tokens.entries()) {
    const characters = comparable(token.surface);
    words.push({ token, previous: tokens[index - 1], start: text.length, end: text.length + characters.length });
    text += characters;
  }

  const result: T[] = [];
  let cursor = from;
  for (const chunk of chunks) {
    const characters = comparable(chunk.text);
    const at = text.indexOf(characters, cursor);
    const covered =
      at < 0
        ? []
        : words.filter((word) => word.end > word.start && word.start < at + characters.length && word.end > at);
    if (at >= 0) cursor = at + characters.length;
    const grammarOnly =
      covered.length > 0 &&
      covered.every(({ token, previous }) => attachesToPrevious(token, previous) || isNonLexicalToken(token));
    const previous = result[result.length - 1];
    if (!grammarOnly || !previous) {
      result.push({ ...chunk });
      continue;
    }
    const absorbed = absorb?.(previous, chunk) ?? false;
    previous.text += chunk.text;
    const explanation = chunk.role || chunk.meaning;
    if (absorbed || !explanation) continue;
    const note = `${chunk.text} : ${explanation}`;
    previous.role = previous.role ? `${previous.role} ${note}` : note;
  }
  return result;
}

/** Ask the Worker, unless this subtitle was already explained with the same instructions. */
export async function explainSentence(
  input: SentenceExplanationInput,
  options: { force?: boolean } = {},
): Promise<SentenceExplanation> {
  const { sentencePrompt } = await getAiSettings();
  const template = sentencePrompt || DEFAULT_SENTENCE_PROMPT;
  const key = JSON.stringify({ input, template });
  const cached = cache.get(key);
  if (cached && !options.force) {
    bySentence.set(comparable(input.sentence), cached);
    return cached;
  }

  const response = await sendMessage("ai:generateEnrichment", {
    prompt: buildPrompt(input, template),
    responseSchema: RESPONSE_SCHEMA,
    // Understanding the line matters more here than for the enrichment.
    model: SENTENCE_MODEL,
  });
  const explanation = parseSentenceExplanation(response.text, input.sentence, input.tokens);
  cache.set(key, explanation);
  bySentence.set(comparable(input.sentence), explanation);
  return explanation;
}

/**
 * Explanation already requested for this subtitle. A mined cue may be one of
 * several subtitles explained together, or the explanation one part of it.
 */
export function findSentenceExplanation(sentence: string): SentenceExplanation | null {
  const target = comparable(sentence);
  if (!target) return null;
  const exact = bySentence.get(target);
  if (exact) return exact;
  for (const [explained, explanation] of [...bySentence].reverse()) {
    if (explained.includes(target)) return explanation;
  }
  return null;
}

/** Heading the Anki card script recognizes to lay the explanation out under the sentence. */
export const SENTENCE_EXPLANATION_HEADING = "Explication de la phrase";

/**
 * Plain text lines of the card's Notes field: 「clause」 meaning, then
 * « → role », its 文節 as « ・「block」 meaning » with their own role line,
 * and « Traduction : … ».
 */
export function formatSentenceExplanation(explanation: SentenceExplanation): string {
  const lines = [SENTENCE_EXPLANATION_HEADING];
  for (const clause of explanation.clauses) {
    lines.push(`「${clause.text}」 ${clause.meaning}`);
    if (clause.role) lines.push(`→ ${clause.role}`);
    for (const chunk of clause.chunks) {
      lines.push(`・「${chunk.text}」 ${chunk.meaning}`);
      if (chunk.role) lines.push(`→ ${chunk.role}`);
    }
  }
  if (explanation.translation) lines.push(`Traduction : ${explanation.translation}`);
  return lines.join("\n");
}
