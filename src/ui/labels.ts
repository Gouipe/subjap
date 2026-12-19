// ---------------------------------------------------------------------------
// Wording shared by the popup and the options: one setting, one name.
// ---------------------------------------------------------------------------

import type { KnownSentenceSubtitles, OverlayOptions, SecondarySubtitleLanguage } from "@/core/types";

export const SECONDARY_LANGUAGE_CHOICES: ReadonlyArray<{
  value: SecondarySubtitleLanguage;
  label: string;
}> = [
  { value: "none", label: "Aucune" },
  { value: "fr", label: "Français" },
  { value: "en", label: "Anglais" },
];

export const KNOWN_SENTENCE_CHOICES: ReadonlyArray<{
  value: KnownSentenceSubtitles;
  label: string;
}> = [
  { value: "show", label: "Tout afficher" },
  { value: "hide-translation", label: "Masquer la traduction" },
  { value: "hide-all", label: "Tout masquer (écoute)" },
];

export const SLOW_REPLAY_CHOICES: ReadonlyArray<{
  value: OverlayOptions["slowReplay"];
  label: string;
}> = [
  { value: "off", label: "Jamais" },
  { value: "second", label: "Deuxième uniquement" },
  { value: "alternate", label: "Une fois sur deux" },
];

/** Pause at the end of a sentence hidden by « Phrases connues ». */
export const PAUSE_AFTER_HIDDEN_SENTENCE_LABEL = "Pause à la fin";

/** Minimum number of meaningful words for « Pause à la fin » to stop. */
export const PAUSE_MIN_WORDS_LABEL = "À partir de";
export const PAUSE_MIN_WORDS_HINT = "Interjections et particules non comptées.";

/** « 1 mot », « 3 mots ». */
export function wordCountLabel(count: number): string {
  return `${count} ${count > 1 ? "mots" : "mot"}`;
}
