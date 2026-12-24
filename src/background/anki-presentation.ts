// ---------------------------------------------------------------------------
// SubJap — shared desktop presentation for Migaku-compatible Anki notes
// ---------------------------------------------------------------------------

export const MIGAKU_FIELDS = [
  "Mot",
  "Lecture",
  "Phrase",
  "Traduction",
  "Définitions",
  "Notes",
  "Image",
  "AudioMot",
  "AudioPhrase",
  "Production",
] as const;

export const MIGAKU_TEMPLATE_MARKER_V2 = 'data-subjap-template-version="2"';
export const MIGAKU_TEMPLATE_MARKER_V3 = 'data-subjap-template-version="3"';
export const MIGAKU_TEMPLATE_MARKER_V4 = 'data-subjap-template-version="4"';
export const MIGAKU_TEMPLATE_MARKER_V5 = 'data-subjap-template-version="5"';
export const MIGAKU_TEMPLATE_MARKER_V6 = 'data-subjap-template-version="6"';
export const MIGAKU_TEMPLATE_MARKER_V7 = 'data-subjap-template-version="7"';
export const MIGAKU_TEMPLATE_MARKER_V8 = 'data-subjap-template-version="8"';
export const MIGAKU_TEMPLATE_MARKER_V9 = 'data-subjap-template-version="9"';
export const MIGAKU_TEMPLATE_MARKER_V10 = 'data-subjap-template-version="10"';
export const MIGAKU_TEMPLATE_MARKER_V11 = 'data-subjap-template-version="11"';
export const MIGAKU_TEMPLATE_MARKER_V12 = 'data-subjap-template-version="12"';
export const MIGAKU_TEMPLATE_MARKER_V13 = 'data-subjap-template-version="13"';
export const MIGAKU_TEMPLATE_MARKER = 'data-subjap-template-version="14"';
export const MIGAKU_COMPREHENSION_TEMPLATE_NAME = "Compréhension";
export const MIGAKU_PRODUCTION_TEMPLATE_NAME = "Production";

export const ANKI_VOCABULARY_PARENT_DECK = "日本語::Vocabulaire";
export const ANKI_COMPREHENSION_DECK = `${ANKI_VOCABULARY_PARENT_DECK}::Compréhension`;
export const ANKI_PRODUCTION_DECK = `${ANKI_VOCABULARY_PARENT_DECK}::Production`;
/** Marks a note whose production card the extension must create outside reviews. */
export const ANKI_PRODUCTION_REQUEST_TAG = "subjap::production-demandee";
export const ANKI_PRODUCTION_BLUE_FLAG = 4;

export const MIGAKU_CSS = `
.card {
  --bg: #0c0d10;
  --surface: #14161b;
  --surface-raised: #1b1e24;
  --border: #343842;
  --text: #f4f1ea;
  --muted: #b2b6bf;
  --accent: #ff624d;
  --accent-strong: #ff7966;
  --audio: #b2b6bf;
  margin: 0;
  padding: 28px;
  min-width: 760px;
  background: var(--bg);
  color: var(--text);
  font-family: "IBM Plex Sans JP", "Yu Gothic UI", "Hiragino Kaku Gothic ProN", "Meiryo", sans-serif;
  font-size: 17px;
  line-height: 1.55;
  text-align: left;
}

.card-shell {
  width: min(840px, calc(100vw - 56px));
  margin: 0 auto;
}

.front-card {
  max-width: 720px;
  min-height: 560px;
  display: grid;
  place-items: center;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface);
  text-align: center;
}

.focus {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.eyebrow {
  color: var(--accent);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.01em;
}

.word {
  color: var(--text);
  font-size: 64px;
  font-weight: 600;
  letter-spacing: 0.02em;
  line-height: 1.3;
}

.reading {
  color: var(--muted);
  font-size: 17px;
  letter-spacing: 0.08em;
}

ruby rt {
  color: var(--accent-strong);
  font-size: 0.38em;
  font-weight: 500;
}

.audio {
  min-height: 42px;
  margin-top: 8px;
}

.audio img.replay-button {
  width: 34px;
  height: 34px;
  padding: 8px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface-raised);
  box-sizing: content-box;
}

/* Recent Anki versions render replay buttons as an inline SVG disc. */
.card .audio .replay-button svg {
  width: 50px;
  height: 50px;
}

.card .audio .replay-button svg circle {
  fill: var(--surface-raised);
  stroke: var(--border);
  stroke-width: 1.5px;
}

.card .audio .replay-button svg path {
  fill: var(--text);
}

.answer-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  margin-bottom: 24px;
  padding: 18px 22px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
}

.answer-header .word {
  font-size: 32px;
}

.answer-header .reading {
  margin-left: auto;
  font-size: 17px;
}

.answer-header .audio {
  margin: 0;
}

/* Centered so the audio and translation controls share one inline row. */
.back-card {
  max-width: 800px;
  text-align: center;
}

.back-word {
  margin: 0 0 8px;
  color: var(--accent-strong);
  font-size: 44px;
  font-weight: 600;
  line-height: 1.25;
  text-align: center;
}

.back-sentence {
  max-width: 70ch;
  margin: 0 auto;
  padding: 12px 16px 4px;
  color: var(--text);
  font-size: 24px;
  line-height: 1.65;
  text-align: center;
}

.back-audio-row {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  min-height: 38px;
  margin: 6px 4px 18px;
  vertical-align: middle;
}

.audio-control {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 36px;
  padding: 5px 10px 5px 9px;
  box-sizing: border-box;
  border: 1px solid var(--border);
  background: var(--surface-raised);
  border-radius: 6px;
  color: var(--text);
  cursor: pointer;
}

.audio-label {
  color: var(--muted);
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
}

.audio-control .audio {
  display: inline-flex;
  align-items: center;
  min-height: 0;
  margin: 0;
}

.audio-control img.replay-button {
  width: 20px;
  height: 20px;
  padding: 2px;
  border: 0;
  background: transparent;
  box-sizing: content-box;
}

.card .audio-control .replay-button {
  display: inline-flex;
  margin: 0;
}

.card .audio-control .replay-button svg {
  width: 20px;
  height: 20px;
}

.card .audio-control .replay-button svg circle {
  fill: var(--muted);
  stroke: none;
}

.card .audio-control .replay-button svg path {
  fill: var(--surface-raised);
}

.audio-control:hover {
  border-color: var(--accent);
}

.audio-control:hover .audio-label,
.translation-reveal > summary:hover {
  color: var(--text);
}

.card .audio-control:hover .replay-button svg circle {
  fill: var(--text);
}

.audio-control:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.back-divider {
  height: 1px;
  margin: 0 0 22px;
  background: var(--border);
}

.definition-panel {
  max-width: 760px;
  margin: 0 auto 18px;
  text-align: left;
  padding: 16px 20px 18px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
}

.definition-panel .definitions {
  color: var(--text);
  font-size: 19px;
  font-weight: 500;
  line-height: 1.55;
}

.back-image {
  margin: 0 auto 18px;
  max-width: 760px;
}

.back-image img {
  display: block;
  width: 100%;
  max-height: 380px;
  object-fit: contain;
  border-radius: 8px;
}

.back-notes {
  max-width: 760px;
  margin: 0 auto 12px;
  text-align: left;
  padding: 14px 18px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface-raised);
}

/* Closed, it sits beside the audio controls; open, the translation takes a full row. */
.translation-reveal {
  display: inline-block;
  margin: 6px 4px 18px;
  vertical-align: middle;
  text-align: center;
}

.translation-reveal[open] {
  display: block;
  margin: 0 0 18px;
}

.translation-reveal > summary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-width: 0;
  min-height: 36px;
  box-sizing: border-box;
  padding: 5px 10px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface-raised);
  color: var(--muted);
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: 0.01em;
  transition: border-color 160ms cubic-bezier(0.22, 1, 0.36, 1), transform 160ms cubic-bezier(0.22, 1, 0.36, 1);
}

.translation-reveal > summary::-webkit-details-marker {
  display: none;
}

.translation-reveal > summary:hover {
  border-color: var(--accent);
}

.translation-content {
  max-width: 70ch;
  margin: 10px auto 0;
  padding: 12px 16px;
  border-top: 1px solid var(--border);
  color: var(--muted);
  font-size: 15px;
  line-height: 1.55;
  text-align: center;
}

.translation-reveal[open] > summary {
  display: none;
}

.back-notes {
  color: var(--text);
}

.study-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.12fr) minmax(360px, 0.88fr);
  align-items: start;
  gap: 24px;
}

.media-column,
.content-column {
  min-width: 0;
}

.media-frame {
  overflow: hidden;
  padding: 10px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
}

.media-frame img {
  display: block;
  width: 100%;
  max-height: 520px;
  object-fit: contain;
  border-radius: 10px;
}

.media-column > .audio {
  padding: 14px 4px 0;
  text-align: center;
}

.sentence-panel,
.info-panel {
  margin-bottom: 16px;
  padding: 20px 22px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
}

.sentence-panel {
  border-color: var(--border);
}

.section-label {
  margin-bottom: 8px;
  color: var(--muted);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.01em;
}

.sentence {
  color: var(--text);
  font-size: 24px;
  line-height: 1.65;
}

.translation {
  color: var(--text);
  font-size: 17px;
  line-height: 1.6;
}

.definitions {
  color: var(--text);
  line-height: 1.7;
}

.notes {
  max-width: 70ch;
  margin: 0;
  color: var(--muted);
  font-size: 14px;
  line-height: 1.55;
}

.notes-term {
  color: var(--text);
  font-weight: 600;
}

.target {
  color: var(--accent-strong);
  font-weight: 600;
}

.production-activation {
  display: flex;
  flex-direction: column;
  align-items: center;
  max-width: 760px;
  margin: 16px auto 0;
  padding: 0 12px;
  text-align: center;
}

.production-activation-button {
  padding: 8px 14px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface-raised);
  color: var(--text);
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  transition: border-color 160ms cubic-bezier(0.22, 1, 0.36, 1), color 160ms cubic-bezier(0.22, 1, 0.36, 1), background 160ms cubic-bezier(0.22, 1, 0.36, 1), transform 160ms cubic-bezier(0.22, 1, 0.36, 1);
}

.production-activation-button:hover,
.production-activation-button:focus-visible {
  border-color: var(--accent);
  color: var(--accent-strong);
  background: var(--surface);
}

.production-activation-button:disabled {
  cursor: default;
  color: var(--muted);
}

.production-activation-button[data-state="success"] {
  border-color: var(--priority-green, #78d6a3);
  color: var(--priority-green, #78d6a3);
}

.production-activation-hint {
  margin-top: 7px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.4;
}

.production-activation-status {
  display: none;
  margin-top: 5px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.4;
}

.production-activation-status:not(:empty) {
  display: block;
}

.production-activation-status[data-state="error"] {
  color: #ff8490;
}

.production-card {
  max-width: 800px;
  margin: 0 auto;
}

.production-front {
  min-height: 520px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 24px;
  padding: 32px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface);
  text-align: center;
}

.production-definitions {
  color: var(--text);
  font-size: 22px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.translation-reveal > summary:focus-visible,
.production-activation-button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.translation-reveal > summary:active {
  transform: translateY(1px);
}

@media (prefers-reduced-motion: reduce) {
  .translation-reveal > summary,
  .production-activation-button {
    transition: none;
  }
}

/* Compact desktop review: keep the familiar vertical stack inside the study window. */
@media (min-width: 901px) {
  .back-card {
    margin-top: -8px;
    margin-bottom: -10px;
  }

  .back-word {
    margin-bottom: 6px;
    font-size: 44px;
    line-height: 1.2;
  }

  .back-sentence {
    padding: 4px 10px 2px;
    font-size: 24px;
    line-height: 1.5;
  }

  .back-audio-row {
    gap: 7px;
    min-height: 36px;
    margin: 5px 4px 14px;
  }

  .audio-control {
    min-height: 34px;
    padding: 4px 9px 4px 8px;
  }

  .audio-label {
    font-size: 12px;
  }

  .translation-reveal {
    margin: 5px 4px 14px;
  }

  .translation-reveal[open] {
    margin: 0 0 14px;
  }

  .translation-reveal > summary {
    min-height: 34px;
    padding: 4px 9px;
    font-size: 12px;
  }

  .translation-content {
    margin-top: 8px;
    padding: 10px 14px;
    font-size: 15px;
    line-height: 1.5;
  }

  .back-divider {
    margin-bottom: 14px;
  }

  .definition-panel {
    margin-bottom: 16px;
    padding: 14px 18px 16px;
    border-radius: 10px;
  }

  .definition-panel .definitions {
    font-size: 18px;
    line-height: 1.5;
  }

  .definition-panel .section-label,
  .back-notes .section-label {
    margin-bottom: 6px;
    font-size: 11px;
  }

  .back-image {
    margin-bottom: 16px;
  }

  .back-image img {
    height: auto;
    max-height: min(360px, 36vh);
    border-radius: 8px;
  }

  .back-notes {
    margin-bottom: 10px;
    padding: 13px 17px;
    border-radius: 10px;
  }

  .notes {
    font-size: 14px;
    line-height: 1.5;
  }

  .production-activation {
    margin-top: 14px;
  }
}

@media (max-width: 900px) {
  .card {
    min-width: 0;
    padding: 20px;
  }

  .card-shell {
    width: 100%;
  }

  .study-grid {
    grid-template-columns: 1fr;
  }

  .production-front {
    min-height: 440px;
    padding: 22px;
  }

}

/* Back layout: one centered column read top to bottom, whatever the window width:
   study (word sheet) → scene (image, sentence, controls) → notes. */
.back-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  max-width: 760px;
  text-align: left;
}

.back-layout .study-column {
  min-width: 0;
}

/* The scene is a panel like the word sheet: image flush on top, then its caption and controls. */
.back-layout .scene-column {
  min-width: 0;
  overflow: hidden;
  padding-bottom: 18px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
  text-align: center;
}

/* The word heads the sheet with its word-level action beside it; the definitions span below. */
.word-sheet {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-areas:
    "word action"
    "definitions definitions";
  column-gap: 16px;
  align-items: start;
  padding: 18px 22px 20px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
}

.back-layout .back-word {
  grid-area: word;
  margin: 0;
  text-align: left;
}

/* The reading sits grouped under the word instead of furigana spread over it. */
.back-word ruby {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
}

.back-word rt {
  display: block;
  margin-top: 2px;
  color: var(--muted);
  font-size: 20px;
  font-weight: 500;
  letter-spacing: 0.08em;
  line-height: 1.3;
}

/* One sense per block: the kept sense leads, further senses stay secondary. */
.definitions .sense + .sense,
.production-definitions .sense + .sense {
  margin-top: 4px;
  color: var(--muted);
  font-size: 15px;
  font-weight: 400;
}

.word-sheet .definitions {
  grid-area: definitions;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
  color: var(--text);
  font-size: 19px;
  font-weight: 500;
  line-height: 1.5;
}

.back-layout .back-image {
  max-width: none;
  margin: 0;
  background: var(--bg);
}

/* High enough for a 16:9 picture to fill the column width in usual review windows. */
.back-layout .back-image img {
  max-height: min(460px, 60vh);
  border-radius: 0;
}

.back-layout .back-sentence {
  padding: 16px 20px 0;
  font-size: 28px;
}

.scene-controls {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 8px;
  margin: 12px 20px 0;
}

/* Audio controls join the translation button as direct flex items. */
.scene-controls .back-audio-row {
  display: contents;
}

.scene-controls .translation-reveal,
.scene-controls .translation-reveal[open] {
  margin: 0;
}

.scene-controls .translation-reveal[open] {
  flex-basis: 100%;
}

/* Revealed in place of its button, the translation needs no label of its own. */
.scene-column .translation-content {
  margin-top: 4px;
  padding: 12px 8px 0;
}

.scene-column .translation-content .section-label {
  display: none;
}

/* Blurred in place under the sentence: its line is reserved, so revealing it moves nothing. */
.translation-veil {
  display: block;
  max-width: 70ch;
  margin: 4px auto 0;
  padding: 2px 12px;
  border-radius: 6px;
  color: var(--text);
  font-size: 18px;
  line-height: 1.5;
  text-align: center;
  cursor: pointer;
}

.translation-veil .translation-text {
  display: inline-block;
  max-width: 100%;
  overflow-wrap: anywhere;
  filter: blur(7px);
  user-select: none;
  transition: filter 160ms cubic-bezier(0.22, 1, 0.36, 1);
}

.translation-veil:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.translation-veil.is-revealed {
  cursor: auto;
}

.translation-veil.is-revealed .translation-text {
  filter: none;
  user-select: text;
}

@media (prefers-reduced-motion: reduce) {
  .translation-veil .translation-text {
    transition: none;
  }
}

/* Keep each replay disc next to the word or sentence it plays. */
.audio-control.audio-inline {
  justify-content: center;
  min-width: 34px;
  min-height: 34px;
  margin-left: 12px;
  padding: 0 4px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface-raised);
  line-height: 1;
  vertical-align: middle;
  transition: border-color 160ms cubic-bezier(0.22, 1, 0.36, 1);
}

.audio-control.audio-inline:hover,
.audio-control.is-pressed {
  border-color: var(--accent);
}

/* Pressed by mouse or by its shortcut: the hover look, sunk by a pixel. */
.audio-control:active,
.audio-control.is-pressed {
  transform: translateY(1px);
}

.audio-control.audio-inline .audio-label {
  display: none;
}

/* Let a finger land directly on AnkiMobile's native replay link. */
.audio-control.audio-mobile {
  min-width: 44px;
  min-height: 44px;
  justify-content: center;
  padding: 0;
  border-radius: 999px;
}

.audio-control.audio-mobile .audio-label {
  display: none;
}

.card .audio-control.audio-mobile .audio :is(a, button, img.replay-button) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 42px;
  min-height: 42px;
  box-sizing: border-box;
}

.audio-control.audio-mobile .audio :is(a, button) svg,
.translation-veil:not(.is-revealed) .translation-text {
  pointer-events: none;
}

.card .audio-control.audio-inline .replay-button svg,
.audio-control.audio-inline img.replay-button {
  width: 24px;
  height: 24px;
  padding: 0;
}

.card .audio-control.audio-inline .replay-button svg circle {
  fill: var(--text);
  stroke: none;
  transition: fill 160ms cubic-bezier(0.22, 1, 0.36, 1);
}

.card .audio-control.audio-inline .replay-button svg path {
  fill: var(--surface-raised);
  transform: scale(0.7);
  transform-box: view-box;
  transform-origin: 32px 32px;
}

.card .audio-control.audio-inline:hover .replay-button svg circle,
.card .audio-control.audio-inline.is-pressed .replay-button svg circle {
  fill: var(--accent);
}

.card .audio-control.audio-inline:hover .replay-button svg path,
.card .audio-control.audio-inline.is-pressed .replay-button svg path {
  fill: var(--text);
}

@media (prefers-reduced-motion: reduce) {
  .audio-control.audio-inline,
  .card .audio-control.audio-inline .replay-button svg circle {
    transition: none;
  }

  .audio-control:active,
  .audio-control.is-pressed {
    transform: none;
  }
}

/* Activating production is a decision about the word: a discreet action beside it, top right. */
.word-sheet .production-activation {
  grid-area: action;
  align-items: flex-end;
  max-width: 260px;
  margin: 8px 0 0;
  padding: 0;
  text-align: right;
}

.word-sheet .production-activation-button {
  padding: 5px 10px;
  background: transparent;
  color: var(--muted);
  font-weight: 500;
}

/* Same hover as the scene controls: accent border, brighter text. */
.word-sheet .production-activation-button:hover,
.word-sheet .production-activation-button:focus-visible {
  color: var(--text);
}

.word-sheet .production-activation-button[data-state="success"] {
  color: var(--priority-green, #78d6a3);
}

/* The explanation stays in the button tooltip and for screen readers. */
.word-sheet .production-activation-hint {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.back-layout .back-notes {
  min-width: 0;
  max-width: none;
  margin: 0;
  background: var(--surface);
}

/* « Expliquer la phrase »: folded at the bottom of the scene, its blocks read left to right. */
.sentence-explanation {
  margin: 14px 18px 0;
}

.sentence-explanation > summary {
  display: inline-flex;
  align-items: center;
  min-height: 32px;
  box-sizing: border-box;
  padding: 5px 10px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface-raised);
  color: var(--muted);
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  list-style: none;
}

.sentence-explanation > summary::-webkit-details-marker {
  display: none;
}

.sentence-explanation > summary:hover {
  border-color: var(--accent);
}

.sentence-explanation[open] > summary {
  display: none;
}

.sentence-explanation-content {
  max-width: 70ch;
  margin: 0 auto;
  padding-top: 12px;
  border-top: 1px solid var(--border);
  text-align: left;
}

.explanation-chunks {
  display: grid;
  grid-template-columns: minmax(0, max-content) minmax(0, 1fr);
  column-gap: 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.explanation-chunks > li {
  display: contents;
}

.explanation-ja,
.explanation-gloss {
  padding: 7px 0;
  border-top: 1px solid var(--border);
}

.explanation-chunks > li:first-child > * {
  padding-top: 0;
  border-top: 0;
}

.explanation-ja {
  max-width: 18em;
  color: var(--text);
  font-size: 18px;
  font-weight: 600;
  line-height: 1.4;
}

.explanation-gloss {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 2px;
  color: var(--text);
  font-size: 14px;
  line-height: 1.5;
}

.explanation-role {
  color: var(--muted);
  font-size: 13px;
  line-height: 1.45;
}

.explanation-chunks > li[hidden] {
  display: none;
}

/* A clause of several 文節: the row or its « Détailler » button unfolds them, set in under it. */
.explanation-clause > * {
  cursor: pointer;
}

.explanation-expand {
  align-self: flex-start;
  margin-top: 5px;
  padding: 3px 10px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface-raised);
  color: var(--text);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.35;
  cursor: pointer;
}

.explanation-clause:hover .explanation-expand {
  border-color: var(--accent);
}

.explanation-clause-open .explanation-expand {
  background: transparent;
  color: var(--muted);
}

.explanation-part > .explanation-ja {
  padding-left: 14px;
  font-size: 16px;
  font-weight: 500;
}

.explanation-part > * {
  border-top-style: dashed;
}

/* « Expliquer le mot »: folded under the definitions of the word sheet. */
.word-sheet .word-explanation {
  grid-column: 1 / -1;
  margin: 14px 0 0;
}

.word-explanation-head {
  display: flex;
  flex-direction: column;
  gap: 2px;
  color: var(--text);
  font-size: 15px;
  line-height: 1.5;
}

.word-explanation-points {
  margin: 8px 0 0;
  padding: 8px 0 0;
  border-top: 1px solid var(--border);
  list-style: none;
  color: var(--muted);
  font-size: 14px;
  line-height: 1.5;
}

.word-explanation-points > li + li {
  margin-top: 4px;
}

.word-explanation-form {
  color: var(--text);
  font-weight: 600;
}

.explanation-translation {
  margin: 6px 0 0;
  padding-top: 10px;
  border-top: 1px solid var(--border);
  color: var(--text);
  font-size: 15px;
  line-height: 1.55;
}

@media (max-width: 520px) {
  .word-sheet {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: "word" "action" "definitions";
  }

  .word-sheet .production-activation {
    max-width: none;
    margin-top: 4px;
    align-items: flex-start;
    text-align: left;
  }

  .explanation-chunks {
    grid-template-columns: minmax(0, 1fr);
  }

  .explanation-gloss {
    padding-top: 0;
    border-top: 0;
  }
}

/* The column already bounds the reading measure: notes use the full panel width. */
.back-layout .notes {
  max-width: none;
}

.kanji-tiles {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 8px;
  margin: 2px 0 12px;
}

.kanji-tiles:last-child {
  margin-bottom: 0;
}

.kanji-tile {
  padding: 10px 12px 11px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface-raised);
}

.kanji-tile-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.kanji-tile-char {
  color: var(--text);
  font-size: 28px;
  font-weight: 600;
  line-height: 1.2;
}

.kanji-tile-meaning {
  color: var(--text);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.35;
}

.kanji-tile-examples {
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.5;
}

/* Use the word's natural width. A long word gets the whole row before the status. */
.back-layout.ios-review {
  gap: 12px;
}

.ios-review .word-sheet {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  column-gap: 10px;
  padding: 16px 18px;
}

.ios-review .back-word {
  max-width: 100%;
  font-size: 40px;
  overflow-wrap: anywhere;
}

.ios-review .back-word ruby {
  max-width: 100%;
}

.ios-review .back-word rt {
  font-size: 17px;
}

.ios-review .word-sheet .production-activation {
  order: 1;
  margin: 0 0 0 auto;
  text-align: right;
}

.ios-review .production-activation-status {
  font-size: 13px;
  color: var(--muted);
}

.ios-review .oral-pending {
  color: #84caff;
}

.ios-review .word-sheet .definitions,
.ios-review .word-explanation {
  order: 2;
  flex: 0 0 100%;
  min-width: 0;
  overflow-wrap: anywhere;
  box-sizing: border-box;
}

.ios-review .word-sheet .definitions {
  margin-top: 10px;
  padding-top: 10px;
  line-height: 1.4;
}

.ios-review .back-image img {
  width: 100% !important;
  max-width: 100% !important;
  height: auto;
  margin: 0 auto;
  object-fit: contain;
}

.ios-review .back-sentence {
  padding: 12px 14px 0;
  font-size: 26px;
  line-height: 1.55;
  text-wrap: balance;
}

/* Stretch Anki's own replay target over the sentence, including the speaker.
   The icon stays out of the text flow, even after a long final word. */
.ios-review .sentence-replay {
  position: relative;
  padding: 12px 30px 6px;
  box-sizing: border-box;
  overflow-wrap: anywhere;
}

.ios-review .sentence-replay .audio-control.audio-inline {
  position: absolute;
  inset: 0;
  margin: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  transform: none;
  touch-action: manipulation;
}

.ios-review .sentence-replay .audio,
.card .ios-review .sentence-replay .audio-mobile .audio :is(a, button, img.replay-button) {
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: 0;
  border-radius: 0;
  opacity: 0;
}

.ios-review .sentence-speaker {
  position: absolute;
  right: 9px;
  top: calc(50% - 6px);
  width: 18px;
  height: 18px;
  color: var(--muted);
  pointer-events: none;
}

.ios-review .sentence-replay :is(:active, .is-pressed) .sentence-speaker {
  color: var(--accent-strong);
}

.ios-review .translation-veil {
  display: grid;
  align-items: center;
  min-height: 48px;
  box-sizing: border-box;
  margin-top: 0;
  padding: 8px 16px;
  touch-action: manipulation;
}

.ios-review .back-notes {
  padding: 12px 14px;
}

.ios-review .kanji-tile {
  padding: 8px 10px;
}

/* iPhone: word, scene and notes share a single level of panels. */
.card:has(.iphone-review) {
  padding: 12px;
}

.iphone-review {
  font-family: -apple-system, "Hiragino Sans", sans-serif;
}

.iphone-review .word-sheet,
.iphone-review .scene-column,
.iphone-review .back-notes {
  border-color: #30333b;
  border-radius: 12px;
  background: #15171c;
}

.iphone-review .word-sheet {
  padding: 12px 16px;
  row-gap: 5px;
}

.iphone-review .back-word {
  flex-basis: 100%;
  font-size: clamp(34px, 10.6vw, 40px);
  line-height: 1.18;
}

.iphone-review .back-word ruby {
  flex-flow: row wrap;
  align-items: baseline;
  column-gap: 10px;
  text-align: left;
}

.iphone-review .back-word rt {
  margin: 0;
  font-size: clamp(15px, 4.4vw, 17px);
  letter-spacing: 0.045em;
}

.iphone-review .word-sheet .production-activation {
  order: 3;
  white-space: nowrap;
}

.iphone-review .oral-created {
  margin: 0;
}

.iphone-review .word-explanation {
  order: 4;
}

.iphone-review .word-sheet .definitions {
  flex: 1 1 auto;
  margin: 0;
  padding: 0;
  border: 0;
  font-weight: 400;
}

.iphone-review .scene-column {
  padding-bottom: 4px;
}

.iphone-review .back-sentence {
  padding: 10px 12px 0;
  font-size: clamp(21px, 6.15vw, 24px);
  line-height: 1.5;
}

.iphone-review .back-sentence .target {
  font-family: inherit;
  font-size: inherit !important;
  line-height: inherit;
  font-weight: inherit;
}

/* Group the speaker with the text while the native replay covers the full row. */
.iphone-review .sentence-replay {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  min-height: 48px;
}

.iphone-review .sentence-copy {
  min-width: 0;
  pointer-events: none;
  text-wrap: balance;
}

.iphone-review .sentence-speaker {
  position: static;
  flex: none;
  width: 17px;
  height: 17px;
}

.iphone-review .sentence-replay:active .sentence-speaker {
  color: var(--accent-strong);
}

.iphone-review .translation-veil {
  font-size: 17px;
}

.iphone-review .back-notes {
  padding: 12px 16px 14px;
}

.iphone-review .back-notes .section-label {
  font-size: 14px;
  margin-bottom: 5px;
}

.iphone-review .notes {
  font-size: 15px;
  overflow-wrap: anywhere;
}

.iphone-review .kanji-tiles {
  grid-template-columns: minmax(0, 1fr);
  gap: 4px;
}

.iphone-review .kanji-tile {
  padding: 6px 0;
  border: 0;
  border-radius: 0;
  background: none;
}

.iphone-review .kanji-tile-head {
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr);
  gap: 0;
  align-items: center;
}

.iphone-review .kanji-tile-char {
  font-size: 25px;
  line-height: 1.28;
}

.iphone-review .kanji-tile-meaning {
  font-size: 17px;
  font-weight: 500;
}

.iphone-review .kanji-tile-examples {
  margin: 3px 0 0 42px;
  font-size: 14px;
}

/* The exercise determines the panel color, independently of the shared note. */
.production-front,
.production-back .word-sheet,
.production-back .definition-panel,
.production-back .scene-column,
.production-back .back-notes {
  background-color: #211c2e;
}
`;

const isIPhone = `(element) => element.closest(".iphone") || /iPhone|iPod/.test(navigator.userAgent)`;

const isAnkiMobile = `(element) => element.closest(".iphone, .ipad") ||
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)`;

export const MIGAKU_PRODUCTION_ACTIVATION_FRAGMENT = `
{{^Production}}
<div class="production-activation">
  <span class="production-activation-tags" hidden>{{Tags}}</span>
  <button class="production-activation-button" id="subjap-activate-production" type="button"
    aria-describedby="subjap-production-hint" title="À réserver aux mots utiles à l’oral">
    Activer la production orale
  </button>
  <div class="production-activation-hint" id="subjap-production-hint">Crée une carte sœur de production orale.</div>
  <div class="production-activation-status" id="subjap-production-status" role="status" aria-live="polite"></div>
</div>
<script>
(() => {
  const button = document.getElementById("subjap-activate-production");
  const status = document.getElementById("subjap-production-status");
  if (!button || !status) return;
  const block = button.closest(".production-activation");
  const tags = block && block.querySelector(".production-activation-tags");

  const isMobile = ${isAnkiMobile};
  const isPhone = ${isIPhone};
  // AnkiMobile already displays the blue flag while the request is pending.
  if (isPhone(button)) {
    block.remove();
    return;
  }
  const mobile = isMobile(button);
  const showStatus = (message, pending = false) => {
    const done = document.createElement("div");
    done.className = "production-activation-status" + (pending ? " oral-pending" : "");
    done.textContent = message;
    block.replaceChildren(done);
  };

  if ("{{CardFlag}}" === "flag${ANKI_PRODUCTION_BLUE_FLAG}" ||
      (tags && tags.textContent.trim().split(" ").includes("${ANKI_PRODUCTION_REQUEST_TAG}"))) {
    showStatus(mobile ? "◷ Oral demandé" : "Production orale demandée", true);
    return;
  }
  if (mobile) {
    showStatus("⚐ Marqueur 4 → Oral");
    return;
  }

  const invoke = async (action, params) => {
    const response = await fetch("http://127.0.0.1:8765", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, version: 6, params: params || {} }),
    });
    if (!response.ok) throw new Error("AnkiConnect HTTP " + response.status);
    const payload = await response.json();
    if (payload.error) throw new Error(payload.error);
    return payload.result;
  };

  button.addEventListener("click", async () => {
    button.disabled = true;
    status.dataset.state = "";
    status.textContent = "Activation en cours…";
    try {
      const permission = await invoke("requestPermission");
      if (permission && permission.permission === "denied") {
        throw new Error("autorisation AnkiConnect refusée");
      }

      const current = await invoke("guiCurrentCard");
      if (!current || !current.cardId) throw new Error("carte courante introuvable");
      const cards = await invoke("cardsInfo", { cards: [current.cardId] });
      const currentInfo = cards && cards[0];
      if (!currentInfo || !currentInfo.note) throw new Error("note courante introuvable");

      // Only tag the note: creating, moving or suspending a card now would make Anki
      // rebuild its queue and possibly replace the card under review with another one.
      await invoke("addTags", { notes: [currentInfo.note], tags: "${ANKI_PRODUCTION_REQUEST_TAG}" });
      showStatus("Production orale demandée");
    } catch (error) {
      button.disabled = false;
      status.dataset.state = "error";
      status.textContent = "Activation impossible. Vérifie qu’Anki est ouvert, puis réessaie.";
    }
  });
})();
</script>
{{/Production}}
{{#Production}}
<div class="production-activation">
  <div class="production-activation-status oral-created">Production orale activée</div>
</div>
{{/Production}}
`;

export const MIGAKU_REVIEW_SHORTCUTS_FRAGMENT = `
<script id="subjap-anki-review-shortcuts">
(() => {
  if (window.__subjapReviewShortcutsInstalled) return;
  window.__subjapReviewShortcutsInstalled = true;

  const commands = {
    "&": "ease1",
    "é": "ease2",
    '"': "ease3",
    "'": "ease4",
  };

  const isEditable = (target) => {
    if (!(target instanceof HTMLElement)) return false;
    return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
  };

  document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isEditable(event.target)) return;
    const command = commands[event.key];
    if (!command) return;

    event.preventDefault();
    event.stopPropagation();
    if (typeof window.pycmd === "function") {
      window.pycmd(command);
      return;
    }

    const button = document.querySelector('[onclick*="' + command + '"]');
    if (button instanceof HTMLElement) button.click();
  }, true);
})();
</script>
`;

// Keep the managed script ID stable so existing templates receive both shortcuts.
export const MIGAKU_AUDIO_CONTROLS_FRAGMENT = `
<script id="subjap-anki-audio-controls">
(() => {
  const isMobile = ${isAnkiMobile};
  const back = document.querySelector(".back-card");
  const mobileReview = back && isMobile(back);
  const isPhone = ${isIPhone};
  const phoneReview = back && isPhone(back);
  if (mobileReview) back.classList.add("ios-review");
  if (phoneReview) back.classList.add("iphone-review");
  const replaySelector = "a.replay-button, button.replay-button, img.replay-button, .audio-mobile .audio a, .audio-mobile .audio button";
  const audioShortcuts = [
    { selector: ".audio-word", key: "Z", label: "Rejouer le mot" },
    { selector: ".audio-phrase", key: "Q", label: "Rejouer la phrase" },
  ];
  const controls = document.querySelectorAll(".audio-control");
  controls.forEach((control) => {
    const mobile = isMobile(control);
    if (mobile) {
      control.classList.add("audio-mobile", "tappable");
      control.querySelector(".audio")?.classList.add("tappable");
    }
    control.setAttribute("role", "button");
    control.setAttribute("tabindex", "0");
    const shortcut = audioShortcuts.find(({ selector }) => control.matches(selector));
    if (shortcut) {
      control.setAttribute("aria-label", shortcut.label);
      control.setAttribute("aria-keyshortcuts", shortcut.key);
      control.setAttribute("title", shortcut.label);
    }
  });

  // The translation sits blurred right under the sentence, its space already taken, so revealing it
  // moves nothing. Built from the template's details block, which stays the fallback without script.
  const translationReveal = document.querySelector(".back-card details.translation-reveal");
  const translationContent = translationReveal?.querySelector(".translation-content");
  if (translationReveal && translationContent && !document.querySelector(".back-card .translation-veil")) {
    translationContent.querySelector(".section-label")?.remove();
    const text = document.createElement("span");
    text.className = "translation-text";
    text.setAttribute("aria-hidden", "true");
    text.append(...translationContent.childNodes);
    const veil = document.createElement("div");
    veil.className = "translation-veil tappable";
    veil.setAttribute("role", "button");
    veil.setAttribute("tabindex", "0");
    veil.setAttribute("aria-label", "Afficher la traduction");
    veil.setAttribute("aria-keyshortcuts", "W");
    veil.setAttribute("title", "Afficher la traduction");
    veil.appendChild(text);
    const sentence = document.querySelector(".back-card .back-sentence");
    if (sentence) sentence.after(veil);
    else translationReveal.before(veil);
    translationReveal.remove();
  }

  // Each replay sits beside what it plays: the word's after the word, the sentence's at its end.
  // The controls row then disappears once nothing is left in it.
  [
    [".back-card .audio-control.audio-word", ".back-card .back-word"],
    [".back-card .audio-control.audio-phrase", ".back-card .back-sentence"],
  ].forEach(([controlSelector, hostSelector]) => {
    const control = document.querySelector(controlSelector);
    const host = document.querySelector(hostSelector);
    if (!control || !host || host.contains(control)) return;
    control.classList.add("audio-inline");
    if (mobileReview && control.matches(".audio-phrase")) {
      const replay = control.querySelector(replaySelector);
      if (replay) {
        host.classList.add("sentence-replay");
        replay.classList.add("tappable");
        replay.setAttribute("aria-label", "Rejouer la phrase");
        control.removeAttribute("role");
        control.removeAttribute("tabindex");
        if (phoneReview) {
          const copy = document.createElement("span");
          copy.className = "sentence-copy";
          copy.append(...host.childNodes);
          host.appendChild(copy);
        }
        (phoneReview ? host : control).insertAdjacentHTML("beforeend",
          '<svg class="sentence-speaker" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
          '<path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14"/></svg>');
      }
    }
    host.appendChild(control);
  });
  document.querySelectorAll(".back-card .back-audio-row").forEach((row) => {
    if (!row.querySelector(".audio-control")) row.remove();
  });
  document.querySelectorAll(".back-card .scene-controls").forEach((row) => {
    if (row.children.length === 0) row.remove();
  });

  // « Expliquer la phrase » and « Expliquer le mot » add blocks headed « Explication de la
  // phrase » and « Explication du mot » to the Notes: they fold under the sentence and under
  // the word, revealed on demand like the translation.
  document.querySelectorAll(".back-card .notes").forEach((notes) => {
    if (notes.dataset.subjapExplanation) return;
    notes.dataset.subjapExplanation = "1";

    let lines = [];
    let current = [];
    Array.from(notes.childNodes).forEach((node) => {
      if (node.nodeName === "BR") {
        lines.push(current);
        current = [];
      } else {
        current.push(node);
      }
    });
    lines.push(current);
    const lineText = (line) => line.map((node) => node.textContent).join("").trim();
    let taken = false;
    // The text lines of the block under this heading, removed from the Notes with a blank line around it.
    const takeBlock = (heading) => {
      const start = lines.findIndex((line) => lineText(line) === heading);
      if (start < 0) return null;
      let end = start + 1;
      while (end < lines.length && lineText(lines[end]) !== "") end++;
      const body = lines.slice(start + 1, end).map(lineText);
      const before = start > 0 && lineText(lines[start - 1]) === "" ? start - 1 : start;
      lines = [...lines.slice(0, before), ...lines.slice(before === start && end < lines.length ? end + 1 : end)];
      taken = true;
      return body;
    };
    const element = (tag, className, text) => {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };
    const foldable = (className, label) => {
      const details = element("details", className);
      details.appendChild(element("summary", "", label));
      const content = element("div", "sentence-explanation-content");
      details.appendChild(content);
      return { details, content };
    };

    const scene = document.querySelector(".back-card .scene-column");
    const sentence = scene && !scene.querySelector(".sentence-explanation") ? takeBlock("Explication de la phrase") : null;
    if (sentence) {
      // Clauses, each with its 文節 on lines starting with « ・ »; « → » gives the role of the line above.
      const clauses = [];
      let last = null;
      let translation = "";
      sentence.forEach((text) => {
        const chunk = /^(・)?\\s*「(.+?)」\\s*(.*)$/u.exec(text);
        const role = /^→\\s*(.*)$/u.exec(text);
        const translated = /^Traduction :\\s*(.*)$/u.exec(text);
        if (chunk) {
          last = { text: chunk[2], meaning: chunk[3], role: "", parts: [] };
          if (chunk[1] && clauses.length > 0) clauses[clauses.length - 1].parts.push(last);
          else clauses.push(last);
        } else if (role && last) last.role = role[1];
        else if (translated) translation = translated[1];
      });
      if (clauses.length > 0 || translation) {
        const { details, content } = foldable("sentence-explanation", "Voir l’explication de la phrase");
        const row = (item, className) => {
          const entry = element("li", className);
          const gloss = element("span", "explanation-gloss");
          gloss.appendChild(element("span", "", item.meaning));
          if (item.role) gloss.appendChild(element("span", "explanation-role", item.role));
          entry.append(element("span", "explanation-ja", item.text), gloss);
          return entry;
        };
        if (clauses.length > 0) {
          const list = element("ol", "explanation-chunks");
          clauses.forEach((clause) => {
            const head = row(clause, clause.parts.length > 0 ? "explanation-clause" : "");
            list.appendChild(head);
            if (clause.parts.length === 0) return;
            // The clause first; its 文節 unfold from the row or its « Détailler » button.
            const parts = clause.parts.map((part) => {
              const entry = row(part, "explanation-part");
              entry.hidden = true;
              list.appendChild(entry);
              return entry;
            });
            const label = (expanded) =>
              expanded ? "▾ Masquer le détail" : "▸ Détailler · " + parts.length + " blocs";
            const toggle = element("button", "explanation-expand", label(false));
            toggle.type = "button";
            toggle.setAttribute("aria-expanded", "false");
            head.querySelector(".explanation-gloss").appendChild(toggle);
            head.addEventListener("click", (event) => {
              if (event.target !== toggle && String(window.getSelection() || "") !== "") return;
              const expanded = toggle.getAttribute("aria-expanded") !== "true";
              toggle.setAttribute("aria-expanded", String(expanded));
              toggle.textContent = label(expanded);
              head.classList.toggle("explanation-clause-open", expanded);
              parts.forEach((entry) => (entry.hidden = !expanded));
            });
          });
          content.appendChild(list);
        }
        if (translation) content.appendChild(element("p", "explanation-translation", "« " + translation + " »"));
        scene.appendChild(details);
      }
    }

    const sheet = document.querySelector(".back-card .word-sheet");
    const word = sheet && !sheet.querySelector(".word-explanation") ? takeBlock("Explication du mot") : null;
    if (word) {
      // 「construction」 meaning, then one « ・ » line per point, its Japanese piece in 「」.
      let head = null;
      const points = [];
      word.forEach((text) => {
        const point = /^・\\s*(?:「(.+?)」)?\\s*(.*)$/u.exec(text);
        const construction = /^「(.+?)」\\s*(.*)$/u.exec(text);
        if (point) points.push({ form: point[1] || "", explanation: point[2] });
        else if (construction && !head) head = { text: construction[1], meaning: construction[2] };
      });
      if (head || points.length > 0) {
        const { details, content } = foldable("sentence-explanation word-explanation", "Voir l’explication du mot");
        if (head) {
          const title = element("div", "word-explanation-head");
          title.append(element("span", "explanation-ja", head.text), element("span", "", head.meaning));
          content.appendChild(title);
        }
        if (points.length > 0) {
          const list = element("ul", "word-explanation-points");
          points.forEach((point) => {
            const entry = element("li");
            if (point.form) entry.append(element("span", "word-explanation-form", point.form), " ");
            entry.append(point.explanation);
            list.appendChild(entry);
          });
          content.appendChild(list);
        }
        sheet.appendChild(details);
      }
    }

    if (!taken) return;
    // The rest of the Notes stays in place.
    notes.replaceChildren();
    lines.forEach((line, index) => {
      notes.append(...line);
      if (index < lines.length - 1) notes.appendChild(document.createElement("br"));
    });
    if (lines.every((line) => lineText(line) === "")) notes.closest(".back-notes")?.remove();
  });

  // Notes are plain text lines: kanji headings and their examples become tiles; the remaining
  // lines stay as text with emphasized enrichment labels. Unrecognized lines are kept as they are.
  document.querySelectorAll(".back-card .notes").forEach((notes) => {
    if (notes.dataset.subjapFormatted) return;
    notes.dataset.subjapFormatted = "1";

    const isBlock = (node) => node.nodeType === Node.ELEMENT_NODE && /^(?:DIV|P)$/u.test(node.nodeName);
    const lines = [];
    let current = [];
    Array.from(notes.childNodes).forEach((node) => {
      if (node.nodeName === "BR") {
        lines.push(current);
        current = [];
      } else if (isBlock(node)) {
        if (current.length > 0) lines.push(current);
        lines.push([node]);
        current = [];
      } else {
        current.push(node);
      }
    });
    lines.push(current);
    const lineText = (line) => line.map((node) => node.textContent).join("").trim();

    const tiles = [];
    const rest = [];
    let tile = null;
    lines.forEach((line) => {
      const text = lineText(line);
      const heading = /^(\\p{Script=Han}{1,2}) — (.+)$/u.exec(text);
      if (heading) {
        tile = { character: heading[1], meaning: heading[2], examples: [] };
        tiles.push(tile);
        return;
      }
      if (tile && text.startsWith("・")) {
        tile.examples.push(text.slice(1).trim());
        return;
      }
      tile = null;
      rest.push(line);
    });
    if (tiles.length === 0 && !rest.some((line) => /^(?:Synonyme|Nuance|Homophone|Association) :/u.test(lineText(line)))) return;

    // Drop the blank lines left around extracted tiles.
    const textLines = [];
    rest.forEach((line) => {
      const blank = lineText(line) === "";
      if (blank && (textLines.length === 0 || textLines[textLines.length - 1] === null)) return;
      textLines.push(blank ? null : line);
    });
    while (textLines.length > 0 && textLines[textLines.length - 1] === null) textLines.pop();

    notes.replaceChildren();
    if (tiles.length > 0) {
      const grid = document.createElement("div");
      grid.className = "kanji-tiles";
      tiles.forEach((item) => {
        const element = document.createElement("div");
        element.className = "kanji-tile";
        const head = document.createElement("div");
        head.className = "kanji-tile-head";
        const character = document.createElement("span");
        character.className = "kanji-tile-char";
        character.textContent = item.character;
        const meaning = document.createElement("span");
        meaning.className = "kanji-tile-meaning";
        meaning.textContent = item.meaning;
        head.append(character, meaning);
        element.appendChild(head);
        if (item.examples.length > 0) {
          const list = document.createElement("ul");
          list.className = "kanji-tile-examples";
          item.examples.forEach((example) => {
            const entry = document.createElement("li");
            entry.textContent = example;
            list.appendChild(entry);
          });
          element.appendChild(list);
        }
        grid.appendChild(element);
      });
      notes.appendChild(grid);
    }
    if (textLines.length === 0) return;

    const text = document.createElement("div");
    text.className = "notes-text";
    textLines.forEach((line, index) => {
      if (line) {
        const [first, ...others] = line;
        const label = first && first.nodeType === Node.TEXT_NODE
          ? /^(\\s*)((?:Synonyme|Nuance|Homophone|Association) :)/u.exec(first.data)
          : null;
        if (label) {
          const remainder = first.splitText(label[0].length);
          const term = document.createElement("span");
          term.className = "notes-term";
          term.textContent = label[2];
          first.data = label[1];
          text.append(first, term, remainder, ...others);
        } else {
          text.append(...line);
        }
      }
      const last = line && line[line.length - 1];
      if (index < textLines.length - 1 && !(last && isBlock(last))) {
        text.appendChild(document.createElement("br"));
      }
    });
    notes.appendChild(text);
  });

  // The production block follows the card in the template: move it into the word sheet.
  // Deferred because Anki runs the card's scripts in document order while this one executes;
  // moving the block (and its script) earlier now would make Anki skip that script.
  setTimeout(() => {
    const activation = document.querySelector(".production-activation");
    const sheet = document.querySelector(".back-layout .word-sheet");
    if (activation && sheet && !sheet.contains(activation)) {
      const created = activation.querySelector(".oral-created");
      if (mobileReview && created) created.textContent = phoneReview ? "✓ Oral" : "✓ Carte orale créée";
      sheet.appendChild(activation);
    }
  }, 0);

  // Anki reuses the document between cards: replace, rather than accumulate, listeners.
  if (window.__subjapAudioControlsCleanup) window.__subjapAudioControlsCleanup();

  const activate = (control) => {
    const replay = control.querySelector(replaySelector);
    const clickable = replay?.closest("a, button") ?? replay;
    if (!(clickable instanceof HTMLElement)) return false;
    clickable.click();
    return true;
  };

  // A keyboard activation briefly shows the pressed button, as a mouse click would.
  const flash = (control) => {
    clearTimeout(control.__subjapFlashTimer);
    control.classList.add("is-pressed");
    control.__subjapFlashTimer = setTimeout(() => control.classList.remove("is-pressed"), 200);
  };

  // Once revealed, the translation stays visible for the rest of the card.
  const revealTranslation = (veil) => {
    if (veil.classList.contains("is-revealed")) return;
    veil.classList.add("is-revealed");
    ["role", "tabindex", "aria-label", "aria-keyshortcuts", "title"].forEach((name) => veil.removeAttribute(name));
    veil.querySelector(".translation-text")?.removeAttribute("aria-hidden");
  };

  const onClick = (event) => {
    if (!(event.target instanceof Element)) return;
    const veil = event.target.closest(".back-card .translation-veil");
    if (veil) {
      revealTranslation(veil);
      return;
    }
    const control = event.target.closest(".audio-control");
    if (!control || event.target.closest(replaySelector)) return;
    activate(control);
  };
  const onKeyDown = (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.repeat || event.isComposing) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea, select"))) return;
    if (!event.shiftKey && event.key.toLowerCase() === "w") {
      const veil = document.querySelector(".back-card .translation-veil");
      const translation = document.querySelector(".back-card details.translation-reveal");
      if (veil) revealTranslation(veil);
      else if (translation instanceof HTMLDetailsElement) translation.open = true;
      if (veil || translation) {
        event.preventDefault();
        event.stopPropagation();
      }
      return;
    }
    const audioKeys = { q: ".audio-phrase", z: ".audio-word" };
    const audioSelector = event.shiftKey ? undefined : audioKeys[event.key.toLowerCase()];
    if (audioSelector) {
      const control = document.querySelector(".back-card .audio-control" + audioSelector);
      if (control && activate(control)) {
        flash(control);
        event.preventDefault();
        event.stopPropagation();
      }
      return;
    }
    if (event.key !== "Enter" && event.key !== " ") return;
    if (event.target instanceof Element && event.target.matches(".translation-veil:not(.is-revealed)")) {
      event.preventDefault();
      event.stopPropagation();
      revealTranslation(event.target);
      return;
    }
    const control = event.target instanceof Element && event.target.matches(".audio-control") ? event.target : null;
    if (!control) return;
    event.preventDefault();
    event.stopPropagation();
    if (activate(control)) flash(control);
  };
  document.addEventListener("click", onClick, true);
  document.addEventListener("keydown", onKeyDown, true);
  window.__subjapAudioControlsCleanup = () => {
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("keydown", onKeyDown, true);
  };
})();
</script>
`;

export const MIGAKU_FRONT_TEMPLATE = `
<div class="card-shell front-card" ${MIGAKU_TEMPLATE_MARKER}>
  <div class="focus">
    <div class="word">{{Mot}}</div>
    {{#Lecture}}<div class="reading">{{Lecture}}</div>{{/Lecture}}
    {{#AudioMot}}<div class="audio audio-word">{{AudioMot}}</div>{{/AudioMot}}
  </div>
</div>
`;

/** Single-column back body used up to template version 13, recognized to upgrade it in place. */
export const MIGAKU_LEGACY_BACK_BODY = `
  <div class="back-word">{{Mot}}</div>
  {{#Phrase}}<div class="back-sentence">{{Phrase}}</div>{{/Phrase}}
  <div class="back-audio-row" aria-label="Écoute">
    {{#AudioMot}}<div class="audio-control audio-word"><span class="audio-label">Mot</span><div class="audio">{{AudioMot}}</div></div>{{/AudioMot}}
    {{#AudioPhrase}}<div class="audio-control audio-phrase"><span class="audio-label">Phrase</span><div class="audio">{{AudioPhrase}}</div></div>{{/AudioPhrase}}
  </div>

  {{#Traduction}}
  <details class="translation-reveal">
    <summary>Voir la traduction</summary>
    <div class="translation-content">
      <div class="section-label">Traduction</div>
      {{Traduction}}
    </div>
  </details>
  {{/Traduction}}

  <div class="back-divider"></div>

  {{#Définitions}}
  <div class="definition-panel">
    <div class="section-label">Définition</div>
    <div class="definitions">{{Définitions}}</div>
  </div>
  {{/Définitions}}

  {{#Image}}<div class="back-image">{{Image}}</div>{{/Image}}

  {{#Notes}}
  <div class="back-notes">
    <div class="section-label">Notes</div>
    <div class="notes">{{Notes}}</div>
  </div>
  {{/Notes}}
`;

export const MIGAKU_BACK_BODY = `<div class="card-shell back-card back-layout" ${MIGAKU_TEMPLATE_MARKER}>
  <section class="study-column">
    <div class="word-sheet">
      <div class="back-word">{{Mot}}</div>
      {{#Définitions}}<div class="definitions">{{Définitions}}</div>{{/Définitions}}
    </div>
  </section>

  <section class="scene-column">
    {{#Image}}<div class="back-image">{{Image}}</div>{{/Image}}
    {{#Phrase}}<div class="back-sentence">{{Phrase}}</div>{{/Phrase}}
    <div class="scene-controls">
      <div class="back-audio-row" aria-label="Écoute">
        {{#AudioMot}}<div class="audio-control audio-word"><span class="audio-label">Mot</span><div class="audio">{{AudioMot}}</div></div>{{/AudioMot}}
        {{#AudioPhrase}}<div class="audio-control audio-phrase"><span class="audio-label">Phrase</span><div class="audio">{{AudioPhrase}}</div></div>{{/AudioPhrase}}
      </div>
      {{#Traduction}}
      <details class="translation-reveal">
        <summary>Voir la traduction</summary>
        <div class="translation-content">
          <div class="section-label">Traduction</div>
          {{Traduction}}
        </div>
      </details>
      {{/Traduction}}
    </div>
  </section>

  {{#Notes}}
  <section class="back-notes">
    <div class="section-label">Notes</div>
    <div class="notes">{{Notes}}</div>
  </section>
  {{/Notes}}
</div>`;

const MIGAKU_SHARED_BACK_TEMPLATE = `
${MIGAKU_BACK_BODY}
${MIGAKU_REVIEW_SHORTCUTS_FRAGMENT}
${MIGAKU_AUDIO_CONTROLS_FRAGMENT}
`;

export const MIGAKU_BACK_TEMPLATE = `
${MIGAKU_SHARED_BACK_TEMPLATE}
${MIGAKU_PRODUCTION_ACTIVATION_FRAGMENT}
`;

export const MIGAKU_PRODUCTION_FRONT_TEMPLATE = `
{{#Production}}
<div class="production-card production-front" ${MIGAKU_TEMPLATE_MARKER}>
  {{^Définitions}}Définition manquante{{/Définitions}}
  {{#Définitions}}<div class="production-definitions">{{Définitions}}</div>{{/Définitions}}
</div>
{{/Production}}
`;

/** Mark only the production side, preserving custom classes and surrounding TTS. */
export function markProductionBack(template: string): string {
  return template.replace(
    /(<div\b[^>]*?\sclass=["'])((?:[^"']*\s)?back-card(?:\s[^"']*)?)(["'])/u,
    (original, start: string, classes: string, end: string) =>
      classes.split(/\s+/u).includes("production-back")
        ? original
        : `${start}${classes} production-back${end}`,
  );
}

export const MIGAKU_PRODUCTION_BACK_TEMPLATE = markProductionBack(MIGAKU_SHARED_BACK_TEMPLATE);
