// ---------------------------------------------------------------------------
// SubJap — « Expliquer le mot »: AI explanation of one word in its subtitle
// ---------------------------------------------------------------------------
//
// Asked from the word card (button or E). The AI gets the word, its subtitle
// and the neighbouring ones, and judges what deserves explaining: most often
// the conjugation or grammar rule behind the word's form, or the construction
// it belongs to. Kept for the page's lifetime, like the sentence explanation.

import { sendMessage } from "@/core/messaging";
import { comparable } from "./sentence-explanation";

export interface WordExplanationInput {
  /** The word as written in the subtitle. */
  word: string;
  /** Its dictionary form, "" when the same. */
  dictionaryForm: string;
  sentence: string;
  previous: string;
  next: string;
  /** Readings SubJap shows for the subtitle's kanji words; "" if unknown. */
  readings: string;
}

export interface WordExplanationPoint {
  /** Piece of the construction in Japanese; "" for a point on its use. */
  form: string;
  explanation: string;
}

export interface WordExplanation {
  word: string;
  sentence: string;
  /** Characters of the subtitle explained: the word, or the construction it belongs to. */
  construction: string;
  meaning: string;
  points: WordExplanationPoint[];
}

const MAX_POINTS = 5;
/** Must be one of the Worker's MODELS (worker/src/index.ts). */
const WORD_MODEL = "gpt-6.2-sol";

const NO_ROMAJI =
  "En français. Tout mot ou toute lecture japonaise s'écrit en kana ou en kanji, jamais en rōmaji.";

const RESPONSE_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    construction: { type: "string", maxLength: 40 },
    meaning: { type: "string", maxLength: 160, description: NO_ROMAJI },
    points: {
      type: "array",
      maxItems: MAX_POINTS,
      items: {
        type: "object",
        properties: {
          form: { type: "string", maxLength: 40 },
          explanation: { type: "string", maxLength: 260, description: NO_ROMAJI },
        },
        required: ["form", "explanation"],
        additionalProperties: false,
      },
    },
  },
  required: ["construction", "meaning", "points"],
  additionalProperties: false,
};

function buildPrompt(input: WordExplanationInput): string {
  const dictionaryForm =
    input.dictionaryForm && input.dictionaryForm !== input.word
      ? ` (forme du dictionnaire : ${input.dictionaryForm})`
      : "";
  const lines = [
    "Explique à un apprenant francophone un mot précis d'une réplique de sous-titre japonais.",
    "",
    `Mot sélectionné : ${input.word}${dictionaryForm}`,
    `Réplique : ${input.sentence}`,
    `Sous-titre précédent (contexte seulement) : ${input.previous || "aucun"}`,
    `Sous-titre suivant (contexte seulement) : ${input.next || "aucun"}`,
    `Lectures des mots en kanji dans ce contexte : ${input.readings || "inconnues"}`,
    "",
    "Règles impératives :",
    "- Concentre-toi sur le mot sélectionné, tel qu'il est employé dans cette réplique. Juge toi-même ce qui mérite d'être expliqué : le plus souvent la conjugaison ou la règle de grammaire qui donne sa forme au mot, ou la construction grammaticale dont il fait partie avec ses voisins (par exemple 〜きれない, 〜てしまう, 〜わけにはいかない).",
    "- Dans construction, recopie exactement les caractères de la réplique qui forment l'unité expliquée : le mot seul, ou la construction entière quand le mot en fait partie.",
    "- Dans meaning, donne en quelques mots le sens de cette unité dans ce contexte.",
    "- Dans points, décompose l'unité en ses morceaux utiles, dans l'ordre (radical, auxiliaire, terminaison, particule…) : form est le morceau tel qu'écrit dans la réplique, suivi de sa forme de base entre parenthèses quand elle diffère (きれ（きる）) ; explanation dit son rôle en une phrase. Ajoute si utile un dernier point, avec form vide, sur l'emploi : nuance, registre, rattachement au reste de la phrase. Au plus 5 points.",
    "- Pour une formation non évidente, montre explicitement la base et l'ajout ou la terminaison qui produit la forme, avec le rôle de chaque morceau. Par exemple, うまそう vient de うまい → うま + そう : い disparaît devant そう, qui exprime l'apparence.",
    "- Pour un mot simple sans forme ni construction à expliquer, ne redonne pas sa définition : un seul point, avec form vide, sur son emploi ici suffit.",
    "- Quand tu cites la lecture d'un mot, écris-la en hiragana et reprends celle des lectures fournies, jamais une autre lecture du kanji. N'écris jamais de rōmaji.",
    "- N'ajoute aucun texte hors du JSON.",
  ];
  return lines.join("\n");
}

function singleLine(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/gu, " ").trim().slice(0, maxLength);
}

export function parseWordExplanation(value: string, input: WordExplanationInput): WordExplanation {
  const parsed: unknown = JSON.parse(value);
  if (!parsed || typeof parsed !== "object") throw new Error("Réponse IA invalide.");
  const record = parsed as Record<string, unknown>;
  const construction = singleLine(record.construction, 40);
  const meaning = singleLine(record.meaning, 160);
  const points: WordExplanationPoint[] = [];
  for (const raw of Array.isArray(record.points) ? record.points.slice(0, MAX_POINTS) : []) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const explanation = singleLine(item.explanation, 260);
    if (explanation) points.push({ form: singleLine(item.form, 40), explanation });
  }
  if (!meaning && points.length === 0) throw new Error("L’IA n’a pas pu expliquer ce mot. Réessaie.");
  // A construction that is not in the subtitle would be a made-up heading.
  const inSentence = construction && comparable(input.sentence).includes(comparable(construction));
  return {
    word: input.word,
    sentence: input.sentence,
    construction: inSentence ? construction : input.word,
    meaning,
    points,
  };
}

const cache = new Map<string, WordExplanation>();
/** Latest explanation per subtitle and word, for the mining dialog. */
const byWord = new Map<string, WordExplanation>();

function wordKey(sentence: string, word: string): string {
  return `${comparable(sentence)}\u0000${word}`;
}

/** Answer already received for this exact request, without asking again. */
export function cachedWordExplanation(input: WordExplanationInput): WordExplanation | null {
  return cache.get(JSON.stringify(input)) ?? null;
}

export async function explainWord(
  input: WordExplanationInput,
  options: { force?: boolean } = {},
): Promise<WordExplanation> {
  const key = JSON.stringify(input);
  const cached = cache.get(key);
  if (cached && !options.force) {
    byWord.set(wordKey(input.sentence, input.word), cached);
    return cached;
  }
  const response = await sendMessage("ai:generateEnrichment", {
    prompt: buildPrompt(input),
    responseSchema: RESPONSE_SCHEMA,
    model: WORD_MODEL,
  });
  const explanation = parseWordExplanation(response.text, input);
  cache.set(key, explanation);
  byWord.set(wordKey(input.sentence, input.word), explanation);
  return explanation;
}

/** Explanation already requested for this word of this subtitle (or of a longer one containing it). */
export function findWordExplanation(sentence: string, word: string): WordExplanation | null {
  const exact = byWord.get(wordKey(sentence, word));
  if (exact) return exact;
  const target = comparable(sentence);
  if (!target) return null;
  for (const explanation of [...byWord.values()].reverse()) {
    if (explanation.word === word && comparable(explanation.sentence).includes(target)) return explanation;
  }
  return null;
}

/** Heading the Anki card script recognizes to fold the explanation under the word. */
export const WORD_EXPLANATION_HEADING = "Explication du mot";

/**
 * Plain text lines of the card's Notes field: 「construction」 meaning, then
 * one « ・「form」 explanation » line per point (« ・ explanation » without form).
 */
export function formatWordExplanation(explanation: WordExplanation): string {
  const lines = [WORD_EXPLANATION_HEADING, `「${explanation.construction}」 ${explanation.meaning}`.trim()];
  for (const point of explanation.points) {
    lines.push(point.form ? `・「${point.form}」 ${point.explanation}` : `・ ${point.explanation}`);
  }
  return lines.join("\n");
}
