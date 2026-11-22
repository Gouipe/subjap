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

export type ExplanationToken = Pick<Token, "surface" | "partOfSpeech">;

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

/**
 * 文節 from SubJap's own analysis: a word with the particles and auxiliaries
 * after it (次は | キミを | 乗せてると | いいんだけど). Only a suggestion for
 * the AI, which may group neighbouring blocks or fix a wrong one.
 */
export function proposeBunsetsu(tokens: readonly ExplanationToken[]): string[] {
  const groups: string[] = [];
  let current = "";
  let afterPrefix = false;
  for (const token of tokens) {
    if (isNonLexicalToken(token)) {
      if (current) groups.push(current);
      current = "";
      afterPrefix = false;
      continue;
    }
    if (current && (afterPrefix || isAttachedToken(token))) {
      current += token.surface;
    } else {
      if (current) groups.push(current);
      current = token.surface;
    }
    afterPrefix = token.partOfSpeech.includes("接頭辞");
  }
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

export interface SentenceExplanation {
  sentence: string;
  chunks: SentenceChunk[];
  translation: string;
}

const MAX_CHUNKS = 8;
/** Must be one of the Worker's MODELS (worker/src/index.ts). */
const SENTENCE_MODEL = "gemini-4-hydrogen";

const NO_ROMAJI =
  "En français. Tout mot ou toute lecture japonaise s'écrit en kana ou en kanji, jamais en rōmaji.";

const RESPONSE_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    chunks: {
      type: "array",
      maxItems: MAX_CHUNKS,
      items: {
        type: "object",
        properties: {
          text: { type: "string", maxLength: 60 },
          meaning: { type: "string", maxLength: 120, description: NO_ROMAJI },
          role: { type: "string", maxLength: 160, description: NO_ROMAJI },
        },
        required: ["text", "meaning", "role"],
        additionalProperties: false,
      },
    },
    translation: { type: "string", maxLength: 300 },
  },
  required: ["chunks", "translation"],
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
  ];
  if (input.readings) {
    rules.push(
      `- Lectures des mots en kanji dans ce contexte : ${input.readings}. Quand tu cites une lecture, reprends celle-ci en hiragana, jamais une autre lecture du kanji.`,
    );
  }
  const bunsetsu = proposeBunsetsu(input.tokens);
  if (bunsetsu.length > 1) {
    rules.push(
      `- Découpage en 文節 proposé par l'analyseur de SubJap : ${bunsetsu.join(" | ")}. Pars de ce découpage : réunis les blocs voisins qui forment une seule unité de sens, ou corrige un bloc mal coupé, mais ne sépare jamais une particule ou un auxiliaire du mot qui le précède.`,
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
  const rawChunks = Array.isArray(record.chunks) ? record.chunks : [];
  const source = comparable(sentence);
  const chunks: SentenceChunk[] = [];
  for (const raw of rawChunks.slice(0, MAX_CHUNKS)) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const text = singleLine(item.text, 60);
    const meaning = singleLine(item.meaning, 120);
    if (!text || !meaning || !comparable(text) || !source.includes(comparable(text))) continue;
    chunks.push({ text, meaning, role: singleLine(item.role, 160) });
  }
  const translation = singleLine(record.translation, 300);
  if (chunks.length === 0 && !translation) {
    throw new Error("L’IA n’a pas pu découper cette phrase. Réessaie.");
  }
  return { sentence, chunks: attachGrammarOnlyChunks(chunks, tokens), translation };
}

/**
 * Safety net under the AI's split: a block made only of particles or
 * auxiliaries (は, を, だけど alone) joins the block before it, its
 * explanation added to that block's role.
 */
export function attachGrammarOnlyChunks(
  chunks: SentenceChunk[],
  tokens: readonly ExplanationToken[],
): SentenceChunk[] {
  if (tokens.length === 0) return chunks;
  const words: Array<{ token: ExplanationToken; start: number; end: number }> = [];
  let text = "";
  for (const token of tokens) {
    const characters = comparable(token.surface);
    words.push({ token, start: text.length, end: text.length + characters.length });
    text += characters;
  }

  const result: SentenceChunk[] = [];
  let cursor = 0;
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
      covered.every(({ token }) => isAttachedToken(token) || isNonLexicalToken(token));
    const previous = result[result.length - 1];
    if (!grammarOnly || !previous) {
      result.push({ ...chunk });
      continue;
    }
    const note = `${chunk.text} : ${chunk.role || chunk.meaning}`;
    previous.text += chunk.text;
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
 * Plain text lines of the card's Notes field:
 * 「block」 meaning, then « → role », and « Traduction : … ».
 */
export function formatSentenceExplanation(explanation: SentenceExplanation): string {
  const lines = [SENTENCE_EXPLANATION_HEADING];
  for (const chunk of explanation.chunks) {
    lines.push(`「${chunk.text}」 ${chunk.meaning}`);
    if (chunk.role) lines.push(`→ ${chunk.role}`);
  }
  if (explanation.translation) lines.push(`Traduction : ${explanation.translation}`);
  return lines.join("\n");
}
