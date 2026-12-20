// ---------------------------------------------------------------------------
// SubJap — Migaku Memory note formatting
// ---------------------------------------------------------------------------

import type { RenderedCue, SpanToken } from "@/core/types";

/** Escape user/dictionary text before placing it in an Anki HTML field. */
export function escapeAnkiHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Format the word field in the same spirit as the Migaku export: keep the
 * Japanese form and add ruby when a kanji form has a known reading.
 */
export function formatMigakuWord(surface: string, reading: string): string {
  const escapedSurface = escapeAnkiHtml(surface);
  if (!reading || !/[\u3400-\u9fff\uF900-\uFAFF]/u.test(surface)) {
    return escapedSurface;
  }
  return `<ruby>${escapedSurface}<rt>${escapeAnkiHtml(reading)}</rt></ruby>`;
}

/** Render a mined subtitle with the selected token highlighted. */
export function formatMigakuSentence(cue: RenderedCue, targetToken: SpanToken): string {
  return cue.spans
    .map((span) => {
      const target = span.token === targetToken.token;
      const className = target ? ' class="target"' : "";
      return `<span${className}>${escapeAnkiHtml(span.token.surface).replace(/\n/gu, "<br>")}</span>`;
    })
    .join("");
}

/** One block per kept sense: the card leads with the first and keeps the others secondary. */
export function formatMigakuDefinitions(definitions: string[]): string {
  return definitions.map((definition) => `<div class="sense">${escapeAnkiHtml(definition)}</div>`).join("");
}

/** Convert multiline user text to safe HTML while preserving line breaks. */
export function formatMigakuNotes(text: string): string {
  return escapeAnkiHtml(text).replace(/\r?\n/gu, "<br>");
}

/** Translations shown per dictionary sense: the card stays a reminder, not a dictionary page. */
const MAX_SENSE_GLOSSES = 3;

/** "a · b · c · …": the ellipsis tells the sense has more translations than shown. */
export function senseLabel(glosses: string[]): string {
  const shown = glosses.slice(0, MAX_SENSE_GLOSSES);
  if (glosses.length > MAX_SENSE_GLOSSES) shown.push("…");
  return shown.join(" · ");
}

/** Anki interprets fields as HTML. Only the already formatted phrase is HTML here. */
export function formatMigakuFields(input: {
  word: string;
  reading: string;
  phrase: string;
  definitions: string[];
  translation?: string;
  notes?: string;
}) {
  return {
    Mot: formatMigakuWord(input.word, input.reading),
    Lecture: escapeAnkiHtml(input.reading),
    Phrase: input.phrase,
    Traduction: escapeAnkiHtml(input.translation ?? ""),
    Définitions: formatMigakuDefinitions(input.definitions),
    Notes: formatMigakuNotes(input.notes ?? ""),
    Image: "",
    AudioMot: "",
    AudioPhrase: "",
  };
}
