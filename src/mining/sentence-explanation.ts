// ---------------------------------------------------------------------------
// SubJap — « Expliquer la phrase »: AI breakdown of a subtitle into logical blocks
// ---------------------------------------------------------------------------
//
// The learner asks for it (T or the word card's button); nothing is sent
// otherwise. The answer is kept for the page's lifetime so asking again, or
// mining a word of the same subtitle, needs no new request.

import { sendMessage } from "@/core/messaging";
import { DEFAULT_SENTENCE_PROMPT, getAiSettings } from "@/core/ai-settings";

export interface SentenceExplanationInput {
  /** Subtitle being explained, as displayed. */
  sentence: string;
  /** Neighbouring subtitles, context only ("" when there is none). */
  previous: string;
  next: string;
  /** Readings SubJap shows for the subtitle's kanji words, e.g. « 中（なか） »; "" if unknown. */
  readings: string;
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
  /** e.g. the sentence continues in the next subtitle; "" otherwise. */
  remark: string;
}

const MAX_CHUNKS = 8;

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
    continuation: { type: "string", enum: ["none", "previous", "next", "both"] },
  },
  required: ["chunks", "translation", "continuation"],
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
  return `${prompt}\n\n${rules.join("\n")}`;
}

/**
 * Only a cut sentence deserves a remark. The model answers with a fixed value
 * and SubJap words it: free text came back as « totally independent » filler.
 */
const CONTINUATION_REMARKS: Record<string, string> = {
  previous: "La phrase commence au sous-titre précédent.",
  next: "La phrase continue au sous-titre suivant.",
  both: "La phrase commence au sous-titre précédent et continue au suivant.",
};

/** Keep the blocks that really come from the subtitle; reject an answer without any. */
export function parseSentenceExplanation(
  value: string,
  sentence: string,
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
  const continuation = typeof record.continuation === "string" ? record.continuation : "";
  return { sentence, chunks, translation, remark: CONTINUATION_REMARKS[continuation] ?? "" };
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
  });
  const explanation = parseSentenceExplanation(response.text, input.sentence);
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
 * 「block」 meaning, then « → role », « Traduction : … » and « Remarque : … ».
 */
export function formatSentenceExplanation(explanation: SentenceExplanation): string {
  const lines = [SENTENCE_EXPLANATION_HEADING];
  for (const chunk of explanation.chunks) {
    lines.push(`「${chunk.text}」 ${chunk.meaning}`);
    if (chunk.role) lines.push(`→ ${chunk.role}`);
  }
  if (explanation.translation) lines.push(`Traduction : ${explanation.translation}`);
  if (explanation.remark) lines.push(`Remarque : ${explanation.remark}`);
  return lines.join("\n");
}
