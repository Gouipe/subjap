// ---------------------------------------------------------------------------
// SubJap — word popover (vanilla DOM)
// ---------------------------------------------------------------------------

import {
  tokenVocabularyKey,
  tokenDictionaryForm,
  type DictionaryEntry,
  type FrequencyRanks,
  type Token,
  type WordStatus,
} from "@/core/types";
import { isFrequencyRank } from "@/core/frequency";
import { toHiragana } from "@/core/kana";
import { AI_CONFIGURED } from "@/core/ai-settings";
import type { ReadingChoice } from "@/dictionary/token-lookup";
import { dictionaryReadingForToken } from "@/dictionary/match";
import { jlptLevel } from "@/dictionary/jlpt";
import { forgetVideoSurface, mountVideoSurface } from "./mount";

// ── Constants ─────────────────────────────────────────────────────────────

type RankedReading = ReadingChoice & { ranks?: FrequencyRanks };

const POPOVER_ID = "subjap-popover";
const POPOVER_WIDTH = 340;
/** Ceiling of the card, in % of the viewport (the video in fullscreen). */
const MAX_HEIGHT_VH = 60;
/** Below this, the card overlaps the subtitles rather than shrink further. */
const MIN_ROOM_HEIGHT = 200;
const VIEWPORT_MARGIN = 8;
const SUBTITLE_GAP = 12;
const SUBTITLE_SELECTOR = ":scope > .subjap-cue-line, :scope > .subjap-translation-line";
const POS_LABELS: Record<string, string> = {
  名詞: "Nom",
  動詞: "Verbe",
  形容詞: "Adjectif en -i",
  形容動詞: "Adjectif en -na",
  助詞: "Particule",
  助動詞: "Auxiliaire",
  副詞: "Adverbe",
  連体詞: "Déterminant",
  接続詞: "Conjonction",
  感動詞: "Interjection",
  接頭辞: "Préfixe",
  接尾辞: "Suffixe",
  記号: "Symbole",
  フィラー: "Hésitation",
};

// ── Event interface ───────────────────────────────────────────────────────

export interface PopoverCallbacks {
  /** Called when the user presses or releases « Connu » */
  onToggleKnown: (lemma: string, currentStatus: WordStatus | null, token: Token) => void;
  /** Called when the user presses or releases « Ignorer » */
  onToggleIgnored: (lemma: string, currentStatus: WordStatus | null, token: Token) => void;
  /** Called when the user clicks « Miner » */
  onMine: (token: Token, entry: DictionaryEntry | null) => void;
  /** Called when the user asks the AI to explain the whole subtitle. */
  onExplainSentence?: (token: Token) => void;
  /** Called when the user asks the AI to explain this word in its subtitle. */
  onExplainWord?: (token: Token) => void;
}

// ── Class ─────────────────────────────────────────────────────────────────

export class WordPopover {
  private el: HTMLDivElement;
  private callbacks: PopoverCallbacks;
  private visible = false;
  private currentLemma = "";
  private currentStatus: WordStatus | null = null;
  private currentFrequencyRanks: FrequencyRanks | undefined;
  private currentAnkiNoteCount = 0;
  private currentAnkiYoung = false;
  private currentMinedLater = false;
  private currentMineCandidate = false;
  private currentToken: Token | null = null;
  private currentEntry: DictionaryEntry | null = null;
  private miningUnreadyHint: string | null = null;
  private boundOnKeydown: (e: KeyboardEvent) => void;
  private boundOnClickOutside: (e: MouseEvent) => void;

  constructor(callbacks: PopoverCallbacks) {
    this.callbacks = callbacks;
    this.el = this.buildElement();
    this.boundOnKeydown = this.onKeydown.bind(this);
    this.boundOnClickOutside = this.onClickOutside.bind(this);
  }

  // ── Public API ─────────────────────────────────────────────────────────

  /**
   * Show the popover positioned near `anchor` with the given data.
   */
  show(params: {
    anchor: HTMLElement;
    token: Token;
    entry?: DictionaryEntry | null;
    readings?: RankedReading[];
    onSelectReading?: (choice: RankedReading) => void;
    wordStatus?: WordStatus | null;
    inheritedFrom?: string;
    /** Both source ranks remain visible for known and already mined words. */
    frequencyRanks?: FrequencyRanks;
    /** Number of existing Anki notes whose normalized `Mot` matches the lemma. */
    ankiNoteCount?: number;
    /** Known through a studied Anki card that is within the learning window. */
    ankiYoung?: boolean;
    /** Already set aside with « Plus tard ». */
    minedLater?: boolean;
  }): void {
    const { anchor, token, entry, wordStatus, frequencyRanks, ankiNoteCount } = params;
    this.currentAnkiYoung = params.ankiYoung === true;
    this.currentMinedLater = params.minedLater === true;
    // Follow the subtitle's i+1 decision, including pending and multi-word cues.
    this.currentMineCandidate = anchor.classList.contains("subjap-token--mine-candidate");

    this.currentToken = token;
    this.currentEntry = entry ?? null;
    this.currentLemma = tokenVocabularyKey(token);
    this.currentStatus = wordStatus ?? null;
    this.currentFrequencyRanks = frequencyRanks;
    this.currentAnkiNoteCount = Math.max(0, ankiNoteCount ?? 0);

    this.populateContent(
      token,
      entry,
      wordStatus,
      frequencyRanks,
      this.currentAnkiNoteCount,
      params.inheritedFrom,
    );
    this.prepareReadings(anchor, params.readings ?? [], params.onSelectReading);
    // A mining action may have hidden the popover with display:none so the
    // browser screenshot cannot catch its opacity transition mid-flight.
    this.el.style.removeProperty("display");
    this.positionNear(anchor);
    const content = this.el.querySelector(".subjap-popover__content")!;
    content.scrollTop = 0;
    this.updateScrollFade();
    this.el.classList.add("subjap-popover--visible");
    this.visible = true;

    // Delay listener registration to avoid immediate close from the click
    // that triggered this show.
    requestAnimationFrame(() => {
      document.addEventListener("keydown", this.boundOnKeydown);
      document.addEventListener("mousedown", this.boundOnClickOutside, true);
    });
  }

  /** Hide the popover, optionally without leaving an opacity transition. */
  hide(options: { immediate?: boolean } = {}): void {
    if (!this.visible) return;
    this.setStatusOpen(false);
    this.el.classList.remove("subjap-popover--visible");
    this.visible = false;
    if (options.immediate) this.el.style.display = "none";
    document.removeEventListener("keydown", this.boundOnKeydown);
    document.removeEventListener("mousedown", this.boundOnClickOutside, true);
  }

  /** Tear down the popover and remove its DOM. */
  destroy(): void {
    this.hide();
    forgetVideoSurface(this.el);
    this.el.remove();
  }

  /** Keep Miner clickable so it can explain how to enable audio capture. */
  setMiningUnready(hint: string | null): void {
    this.miningUnreadyHint = hint;
    this.renderMineButton();
  }

  private renderMineButton(): void {
    const mineBtn = this.el.querySelector(".subjap-btn--mine") as HTMLButtonElement;
    mineBtn.classList.toggle(
      "subjap-btn--priority",
      this.currentMineCandidate &&
        !this.currentMinedLater &&
        this.currentAnkiNoteCount === 0 &&
        (this.currentStatus === null || this.currentStatus === "unknown"),
    );
    if (this.miningUnreadyHint !== null) mineBtn.title = this.miningUnreadyHint;
    else mineBtn.removeAttribute("title");
  }

  /** Fade the bottom of the senses while some remain below. */
  private updateScrollFade(): void {
    const content = this.el.querySelector(".subjap-popover__content") as HTMLElement;
    const more = content.scrollTop + content.clientHeight < content.scrollHeight - 2;
    content.classList.toggle("subjap-popover__content--more", more);
  }

  /** Word of the card on screen, null when it is hidden. */
  getVisibleToken(): Token | null {
    return this.visible ? this.currentToken : null;
  }

  /** Returns the root element (for mounting). */
  getElement(): HTMLDivElement {
    return this.el;
  }

  // ── Build ──────────────────────────────────────────────────────────────

  private buildElement(): HTMLDivElement {
    const el = document.createElement("div");
    el.id = POPOVER_ID;
    el.className = "subjap-popover";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", "Détails du mot japonais");
    el.innerHTML = `
      <div class="subjap-popover__header">
        <div class="subjap-popover__headline"><span class="subjap-popover__surface"></span><button type="button" class="subjap-popover__reading" disabled></button></div>
        <div class="subjap-popover__meta">
          <span class="subjap-popover__pos"></span>
          <span class="subjap-popover__jlpt"></span>
          <span class="subjap-popover__rank"></span>
        </div>
        <div class="subjap-popover__mined"></div>
        <div class="subjap-popover__grammar"></div>
      </div>
      <div class="subjap-popover__content">
        <div class="subjap-popover__choices" hidden></div>
        <div class="subjap-popover__defs"></div>
      </div>
      ${AI_CONFIGURED ? `
        <div class="subjap-popover__ai" role="group" aria-label="Explications IA">
          <button class="subjap-btn subjap-btn--explain subjap-btn--explain-word" aria-label="Expliquer le mot" title="Expliquer la forme de ce mot dans la phrase, ou la construction dont il fait partie, avec l’IA (E)" aria-keyshortcuts="E">Expliquer le mot <kbd>E</kbd></button>
          <button class="subjap-btn subjap-btn--explain" aria-label="Expliquer la phrase" title="Découper et traduire toute la phrase avec l’IA (T)" aria-keyshortcuts="T">Expliquer la phrase <kbd>T</kbd></button>
        </div>` : ""}
      <div class="subjap-popover__actions">
        <button class="subjap-btn subjap-btn--mine">Miner</button>
        <div class="subjap-popover__states" role="group" aria-label="Statut du mot">
          <button class="subjap-btn subjap-btn--state subjap-btn--toggle-known" aria-pressed="false"></button>
          <button class="subjap-btn subjap-btn--more" aria-label="Autre statut" aria-expanded="false">▾</button>
          <button class="subjap-btn subjap-btn--state subjap-btn--toggle-ignored" aria-pressed="false"></button>
        </div>
      </div>
    `;

    const states = el.querySelector<HTMLElement>(".subjap-popover__states")!;
    states.addEventListener("focusout", (event) => {
      if (!states.contains(event.relatedTarget as Node | null)) this.setStatusOpen(false);
    });

    // Event delegation on the buttons (a click may land on a <kbd> inside one)
    el.addEventListener("click", (e) => {
      const target = (e.target as HTMLElement).closest("button");
      if (!target) return;
      if (target.classList.contains("subjap-btn--toggle-known")) {
        this.handleToggleKnown();
      } else if (target.classList.contains("subjap-btn--toggle-ignored")) {
        this.handleToggleIgnored();
      } else if (target.classList.contains("subjap-btn--mine")) {
        this.handleMine();
      } else if (target.classList.contains("subjap-btn--more")) {
        this.setStatusOpen(target.getAttribute("aria-expanded") !== "true");
      } else if (target.classList.contains("subjap-btn--explain-word")) {
        this.handleExplainWord();
      } else if (target.classList.contains("subjap-btn--explain")) {
        this.handleExplainSentence();
      }
    });

    el.querySelector(".subjap-popover__content")!.addEventListener("scroll", () =>
      this.updateScrollFade(),
    );

    // Inject popover styles (once)
    this.injectPopoverStyles();

    return el;
  }

  private injectPopoverStyles(): void {
    if (document.getElementById("subjap-popover-styles")) return;
    const s = document.createElement("style");
    s.id = "subjap-popover-styles";
    s.textContent = `
      /* The host page may style scrollbars (Re:ANIME paints them violet): keep the theme ones. */
      #${POPOVER_ID}, #${POPOVER_ID} *:not(.subjap-popover__content) {
        scrollbar-color: #4a4f5a transparent !important;
        scrollbar-width: thin !important;
      }
      /* The list of senses: a slim bar without arrows. Chrome ignores the
         ::-webkit-scrollbar rules below while scrollbar-color or
         scrollbar-width is set, which hosts do (Re:ANIME, on every element). */
      #${POPOVER_ID} .subjap-popover__content {
        scrollbar-color: auto !important;
        scrollbar-width: auto !important;
      }
      #${POPOVER_ID} .subjap-popover__content::-webkit-scrollbar {
        width: 6px;
        background: transparent;
      }
      #${POPOVER_ID} .subjap-popover__content::-webkit-scrollbar-button {
        display: none;
      }
      #${POPOVER_ID} .subjap-popover__content::-webkit-scrollbar-track {
        background: transparent;
      }
      #${POPOVER_ID} .subjap-popover__content::-webkit-scrollbar-thumb {
        background: #3a3f4a;
        border-radius: 3px;
      }
      #${POPOVER_ID} .subjap-popover__content::-webkit-scrollbar-thumb:hover {
        background: #4a4f5a;
      }
      .subjap-popover {
        position: fixed;
        z-index: 2147483647;
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        width: min(${POPOVER_WIDTH}px, calc(100vw - 16px));
        max-height: min(${MAX_HEIGHT_VH}vh, calc(100vh - 16px));
        max-height: min(${MAX_HEIGHT_VH}dvh, calc(100dvh - 16px));
        overflow: hidden;
        background: #14161b;
        color: #f4f1ea;
        border: 1px solid #2c3038;
        border-radius: 12px;
        padding: 14px 18px 10px;
        overflow-wrap: anywhere;
        font-family: "IBM Plex Sans JP", "Yu Gothic UI", "Hiragino Kaku Gothic ProN", Meiryo, sans-serif;
        font-size: 13px;
        line-height: 1.5;
        user-select: text;
        box-shadow: 0 6px 8px rgba(0,0,0,0.38);
        opacity: 0;
        transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1);
        pointer-events: none;
      }
      .subjap-popover--visible {
        opacity: 1;
        pointer-events: auto;
      }
      /* The word and its reading side by side, read as one unit. */
      .subjap-popover__headline {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        column-gap: 10px;
      }
      .subjap-popover__surface {
        font-size: 28px;
        font-weight: 600;
        line-height: 1.3;
        color: #f4f1ea;
      }
      .subjap-popover__header,
      .subjap-popover__actions {
        flex: none;
      }
      .subjap-popover__content {
        flex: 1 1 auto;
        min-height: 0;
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-gutter: stable;
        margin-top: 12px;
      }
      /* More senses below: the last line fades out. */
      .subjap-popover__content--more {
        -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 32px), transparent);
        mask-image: linear-gradient(to bottom, #000 calc(100% - 32px), transparent);
      }
      #subjap-popover .subjap-popover__reading,
      #subjap-popover .subjap-popover__choice {
        appearance: none;
        background: transparent;
        border: 0;
        margin: 0;
        padding: 0;
        font: inherit;
        text-align: left;
        color: inherit;
        cursor: pointer;
      }
      #subjap-popover .subjap-popover__reading:disabled { cursor: auto; opacity: 1; }
      #subjap-popover .subjap-popover__reading:enabled::after {
        content: "";
        display: inline-block;
        vertical-align: 0.22em;
        width: 6px;
        height: 6px;
        margin-left: 8px;
        border: solid currentColor;
        border-width: 0 1.5px 1.5px 0;
        transform: rotate(45deg);
      }
      #subjap-popover .subjap-popover__reading[aria-expanded="true"]::after {
        transform: rotate(225deg);
        vertical-align: 0.04em;
      }
      #subjap-popover .subjap-popover__reading:enabled:hover { color: #f4f1ea; }
      #subjap-popover .subjap-popover__choice {
        display: flex;
        align-items: baseline;
        gap: 6px;
        width: 100%;
        padding: 6px 4px;
        border-radius: 6px;
      }
      #subjap-popover .subjap-popover__choice:hover,
      #subjap-popover .subjap-popover__choice:focus-visible { background: #292c33; }
      .subjap-popover__choice span { color: #b2b6bf; }
      .subjap-popover__choice .subjap-popover__gloss {
        flex: 1;
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
      }
      #subjap-popover .subjap-popover__content [hidden] { display: none; }
      #subjap-popover .subjap-popover__reading {
        font-size: 17px;
        font-weight: 500;
        letter-spacing: 0.02em;
        color: #b2b6bf;
      }
      .subjap-popover__reading:empty {
        display: none;
      }
      /* Keep both ranks together, even after a long part-of-speech label. */
      .subjap-popover__meta {
        display: flex;
        flex-wrap: wrap;
        column-gap: 12px;
        font-size: 12px;
        color: #b2b6bf;
        margin-top: 4px;
      }
      .subjap-popover__meta > :empty {
        display: none;
      }
      .subjap-popover__jlpt {
        white-space: nowrap;
      }
      .subjap-popover__pos {
        font-weight: 600;
        color: #f4f1ea;
      }
      .subjap-popover__rank {
        font-variant-numeric: tabular-nums;
      }
      .subjap-popover__grammar {
        font-size: 12px;
        color: #b2b6bf;
        margin-top: 4px;
        line-height: 1.5;
        white-space: pre-line;
      }
      .subjap-popover__grammar:empty {
        display: none;
      }
      /* One numbered line per sense: a few meanings, not a column of words. */
      .subjap-popover__defs {
        display: grid;
        grid-template-columns: auto 1fr;
        column-gap: 8px;
        row-gap: 4px;
        align-items: baseline;
        padding-bottom: 4px;
        font-size: 15px;
      }
      .subjap-popover__sense-num {
        /* Center on the first line even when a definition wraps. */
        align-self: start;
        line-height: 1lh;
        font-size: 12px;
        font-weight: 600;
        color: #8a8f99;
        font-variant-numeric: tabular-nums;
        text-align: right;
      }
      .subjap-popover__def {
        grid-column: 2;
        font-size: inherit;
        color: #f4f1ea;
      }
      .subjap-popover__def--alone {
        grid-column: 1 / -1;
      }
      /* « Déjà miné »: a pill, since it changes the mining decision; told
         apart by brightness, not a new hue: orange means "act", green and
         blue mean "mine this". */
      .subjap-popover__mined {
        display: table;
        margin-top: 6px;
        padding: 1px 8px;
        border: 1px solid #4a4f5a;
        border-radius: 999px;
        background: #252932;
        font-size: 11px;
        font-weight: 600;
        color: #f4f1ea;
      }
      .subjap-popover__mined:empty {
        display: none;
      }
      /* AI help: after the dictionary, quiet, outside the scrolling list. */
      .subjap-popover__ai {
        flex: none;
        display: flex;
        align-items: center;
        gap: 4px;
        margin-top: 10px;
        color: #b2b6bf;
      }
      .subjap-popover__ai kbd {
        font: inherit;
        font-size: 11px;
        margin-left: 3px;
        color: #b2b6bf;
        border: 1px solid #4a4f5a;
        border-radius: 4px;
        padding: 0 4px;
      }
      .subjap-btn.subjap-btn--explain {
        flex: 1 1 0;
        padding: 4px 2px;
        border-color: transparent;
        background: transparent;
        color: #f4f1ea;
        font-size: 12px;
        white-space: normal;
      }
      .subjap-btn.subjap-btn--explain:is(:hover, :focus-visible) {
        background: rgba(255,255,255,0.09);
        text-decoration: underline;
        text-underline-offset: 3px;
      }
      .subjap-popover__actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 6px;
        padding-top: 10px;
        border-top: 1px solid #2c3038;
      }
      .subjap-btn {
        padding: 6px 8px;
        border: 1px solid #343842;
        border-radius: 8px;
        background: #1b1e24;
        color: #f4f1ea;
        font-size: 13px;
        cursor: pointer;
        user-select: none;
        transition: background 160ms cubic-bezier(0.22, 1, 0.36, 1), transform 160ms cubic-bezier(0.22, 1, 0.36, 1);
        white-space: nowrap;
      }
      .subjap-btn:hover {
        background: #252932;
      }
      .subjap-btn:focus-visible {
        outline: 2px solid #ff624d;
        outline-offset: 2px;
      }
      .subjap-btn:active {
        transform: translateY(1px);
      }
      .subjap-btn--mine, .subjap-popover__states {
        flex: 1 1 calc(50% - 4px);
        box-sizing: border-box;
      }
      .subjap-btn--priority {
        background: #ff624d;
        border-color: #ff624d;
        color: #0c0d10;
        font-weight: 600;
      }
      .subjap-popover__states {
        position: relative;
        display: grid;
        grid-template-columns: 1fr 34px;
      }
      .subjap-btn--state:first-child {
        border-radius: 8px 0 0 8px;
      }
      .subjap-btn--more {
        border-radius: 0 8px 8px 0;
        border-left: 0;
        font-size: 15px;
        padding: 0;
      }
      .subjap-btn--more[aria-expanded="false"] + button {
        display: none;
      }
      .subjap-btn--state:last-child {
        position: absolute;
        left: 0;
        box-sizing: border-box;
        z-index: 1;
        bottom: calc(100% + 4px);
        width: 100%;
        box-shadow: 0 4px 8px rgba(0,0,0,0.38);
      }
      .subjap-btn--state[aria-pressed="true"] {
        background: #2c313b;
        color: #f4f1ea;
        font-weight: 600;
      }
      .subjap-btn--priority:hover {
        background: #ff7966;
      }
      @media (prefers-reduced-motion: reduce) {
        .subjap-popover {
          transition: none;
        }
      }
    `;
    document.head.appendChild(s);
  }

  // ── Content ────────────────────────────────────────────────────────────

  private populateContent(
    token: Token,
    entry: DictionaryEntry | null | undefined,
    wordStatus: WordStatus | null | undefined,
    frequencyRanks: FrequencyRanks | undefined,
    ankiNoteCount: number,
    inheritedFrom?: string,
  ): void {
    // Base form and reading
    const surfaceEl = this.el.querySelector(".subjap-popover__surface")!;
    const dictionaryForm = tokenDictionaryForm(token);
    surfaceEl.textContent = dictionaryForm;

    const readingEl = this.el.querySelector(".subjap-popover__reading")!;
    const baseReading = dictionaryReadingForToken(token, entry);
    const reading = baseReading ? toHiragana(baseReading) : "";
    // A kana-only word: the reading would repeat the headword.
    readingEl.textContent = reading === toHiragana(dictionaryForm) ? "" : reading;

    // Part of speech
    const posEl = this.el.querySelector(".subjap-popover__pos")!;
    const posLabels = token.partOfSpeech.map((p) => POS_LABELS[p] ?? p).filter(Boolean);
    posEl.textContent = posLabels.length > 0 ? posLabels.join(" · ") : "";

    const level = jlptLevel(dictionaryForm, reading);
    const jlpt = this.el.querySelector<HTMLElement>(".subjap-popover__jlpt")!;
    jlpt.textContent = `JLPT ${level ?? "—"}`;
    jlpt.title = level
      ? "Niveau indicatif selon OpenJLPT, de N5 (débutant) à N1 (avancé)."
      : "Aucun niveau fiable pour cette graphie et cette lecture dans OpenJLPT.";

    const grammarEl = this.el.querySelector(".subjap-popover__grammar")!;
    const annotations = (token.grammar ?? [])
      .map((annotation) =>
        annotation.kind === "plural-suffix"
          ? `${annotation.surface} — suffixe pluriel`
          : annotation.label ? `${annotation.surface} — ${annotation.label}` : annotation.surface,
      )
      .join("\n");
    const base = token.components?.[0];
    const decomposition =
      base &&
      (token.dictionaryCompound ||
        token.grammar?.some((annotation) => annotation.kind === "inflection"))
      ? `${(token.segments ?? token.components!.map((component) => component.surface))
          .map((segment) => segment.replace(/\n/gu, ""))
          .join(" + ")}\n`
      : "";
    grammarEl.textContent = decomposition + annotations;

    // Definitions
    const defsContainer = this.el.querySelector(".subjap-popover__defs")!;
    defsContainer.replaceChildren();
    const senses = (entry?.senses ?? [])
      .map((sense) => sense.glosses.filter(Boolean).join(", "))
      .filter(Boolean);
    if (senses.length > 1) {
      senses.forEach((sense, index) => {
        const numSpan = document.createElement("span");
        numSpan.className = "subjap-popover__sense-num";
        numSpan.textContent = String(index + 1);
        const defDiv = document.createElement("div");
        defDiv.className = "subjap-popover__def";
        defDiv.textContent = sense;
        defsContainer.append(numSpan, defDiv);
      });
    } else {
      // A single sense needs no number.
      const defDiv = document.createElement("div");
      defDiv.className = "subjap-popover__def subjap-popover__def--alone";
      defDiv.textContent = senses[0] ?? "Aucune définition dans le dictionnaire";
      defsContainer.appendChild(defDiv);
    }

    // Frequency, and whether a card already exists
    const rankEl = this.el.querySelector(".subjap-popover__rank")!;
    rankEl.textContent = frequencyRanksLabel(frequencyRanks);
    rankEl.setAttribute("title", "Le rang 1 est le plus fréquent. Un tiret indique un rang indisponible.");
    const minedEl = this.el.querySelector(".subjap-popover__mined")!;
    minedEl.textContent = inheritedFrom
      ? (wordStatus === "ignored" ? "Ignoré" : "Connu") + " via " + inheritedFrom
      : minedLabel(ankiNoteCount, wordStatus, this.currentAnkiYoung);

    this.renderMineButton();

    if (this.currentMinedLater && !minedEl.textContent) minedEl.textContent = "Mis de côté";

    // Toggle button
    const toggleBtn = this.el.querySelector(".subjap-btn--toggle-known") as HTMLButtonElement;
    toggleBtn.textContent = wordStatus === "known" ? "✓ Connu" : "Connu";
    toggleBtn.setAttribute("aria-pressed", String(wordStatus === "known"));

    const ignoreBtn = this.el.querySelector(".subjap-btn--toggle-ignored") as HTMLButtonElement;
    ignoreBtn.textContent = wordStatus === "ignored" ? "✓ Ignoré" : "Ignorer";
    ignoreBtn.setAttribute("aria-pressed", String(wordStatus === "ignored"));

    const states = this.el.querySelector<HTMLElement>(".subjap-popover__states")!;
    const primary = wordStatus === "ignored" ? ignoreBtn : toggleBtn;
    const alternate = primary === ignoreBtn ? toggleBtn : ignoreBtn;
    const more = states.querySelector<HTMLButtonElement>(".subjap-btn--more")!;
    more.title = primary === ignoreBtn ? "Marquer comme connu" : "Ignorer ce mot";
    more.setAttribute("aria-label", more.title);
    const restoreFocus = states.contains(document.activeElement);
    if (states.firstElementChild !== primary) {
      states.prepend(primary);
      states.append(alternate);
    }
    this.setStatusOpen(false);
    if (restoreFocus && this.visible) primary.focus({ preventScroll: true });
  }

  // ── Positioning ────────────────────────────────────────────────────────

  private prepareReadings(
    anchor: HTMLElement,
    choices: RankedReading[],
    select?: (choice: RankedReading) => void,
  ): void {
    const button = this.el.querySelector<HTMLButtonElement>(".subjap-popover__reading")!;
    const list = this.el.querySelector<HTMLElement>(".subjap-popover__choices")!;
    const defs = this.el.querySelector<HTMLElement>(".subjap-popover__defs")!;
    const content = this.el.querySelector<HTMLElement>(".subjap-popover__content")!;
    list.replaceChildren();
    list.hidden = true;
    defs.hidden = false;
    button.onclick = null;
    button.disabled = choices.length < 2 || !select;
    button.removeAttribute("aria-expanded");
    button.title = "";
    if (button.disabled || !select) return;

    button.title = "Choisir la lecture pour cette phrase";
    const toggle = (open: boolean) => {
      // The bottom edge is anchored above the subtitles. Keep the reading
      // button under the pointer when switching to a shorter list or definition.
      const height = this.el.getBoundingClientRect().height;
      button.setAttribute("aria-expanded", String(open));
      list.hidden = !open;
      defs.hidden = open;
      content.scrollTop = 0;
      this.positionNear(anchor, height);
      this.updateScrollFade();
    };
    button.setAttribute("aria-expanded", "false");
    button.onclick = () => toggle(list.hidden);
    const current = button.textContent;
    const order = (choice: RankedReading) =>
      choice.token.reading === current ? 0 : choice.ranks?.anime ?? Infinity;
    for (const choice of [...choices].sort((a, b) => order(a) - order(b))) {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "subjap-popover__choice";
      const active = choice.token.reading === current;
      row.setAttribute("aria-pressed", String(active));
      row.textContent = (active ? "✓ " : "　") + choice.token.reading;
      const gloss = document.createElement("span");
      gloss.className = "subjap-popover__gloss";
      gloss.textContent = choice.entry.senses[0]?.glosses[0] ?? "";
      const rank = document.createElement("span");
      rank.textContent = choice.ranks?.anime?.toLocaleString("fr-FR") ?? "";
      row.title = [gloss.textContent, frequencyRanksLabel(choice.ranks)].filter(Boolean).join(" · ");
      row.append(gloss, rank);
      row.onclick = () => {
        if (active && this.currentToken?.manualReading) toggle(false);
        else select(choice);
        button.focus({ preventScroll: true });
      };
      list.append(row);
    }
  }

  private positionNear(anchor: HTMLElement, minHeight = 0): void {
    const anchorRect = anchor.getBoundingClientRect();
    const subtitleTop = this.getSubtitleBlockTop(anchor);

    // The card grows with its content, up to its ceiling and the room left
    // above the subtitles; the senses scroll beyond that.
    this.el.style.removeProperty("max-height");
    if (subtitleTop !== null) {
      const room = Math.max(MIN_ROOM_HEIGHT, subtitleTop - SUBTITLE_GAP - VIEWPORT_MARGIN);
      this.el.style.maxHeight = `min(${MAX_HEIGHT_VH}vh, ${Math.round(room)}px)`;
    }
    const ceiling = this.el.style.maxHeight || `min(${MAX_HEIGHT_VH}dvh, calc(100dvh - 16px))`;
    this.el.style.minHeight = minHeight ? `min(${minHeight}px, ${ceiling})` : "";

    const popoverHeight = this.el.offsetHeight || 180;
    const popoverWidth = this.el.offsetWidth || 260;

    // Center horizontally over the anchor, then clamp to viewport
    let left = anchorRect.left + anchorRect.width / 2 - popoverWidth / 2;
    const viewW = window.innerWidth;
    const viewH = window.innerHeight;
    const margin = VIEWPORT_MARGIN;
    left = Math.max(margin, Math.min(left, viewW - popoverWidth - margin));

    let top: number;
    if (subtitleTop !== null) {
      // Subtitles are a protected region: keep the entire popover above them.
      top = Math.max(margin, subtitleTop - SUBTITLE_GAP - popoverHeight);
    } else {
      // Generic fallback for anchors outside the SubJap subtitle overlay.
      top = anchorRect.top - popoverHeight - margin;
      if (top < margin) {
        top = anchorRect.bottom + margin;
        if (top + popoverHeight > viewH - margin) {
          top = viewH - popoverHeight - margin;
        }
      }
    }
    const maxTop = Math.max(margin, viewH - popoverHeight - margin);
    top = Math.max(margin, Math.min(top, maxTop));

    this.el.style.left = `${Math.round(left)}px`;
    this.el.style.top = `${Math.round(top)}px`;
  }

  private getSubtitleBlockTop(anchor: HTMLElement): number | null {
    const overlay = anchor.closest<HTMLElement>("#subjap-overlay-container");
    if (!overlay) return null;

    const tops = Array.from(
      overlay.querySelectorAll<HTMLElement>(SUBTITLE_SELECTOR),
      (element) => element.getBoundingClientRect().top,
    ).filter(Number.isFinite);
    return tops.length > 0 ? Math.min(...tops) : null;
  }

  // ── Handlers ───────────────────────────────────────────────────────────

  private handleToggleKnown(): void {
    this.callbacks.onToggleKnown(this.currentLemma, this.currentStatus, this.currentToken!);
    // Update local state optimistically
    this.currentStatus = this.currentStatus === "known" ? "unknown" : "known";
    this.populateContent(
      this.currentToken!,
      this.currentEntry,
      this.currentStatus,
      this.currentFrequencyRanks,
      this.currentAnkiNoteCount,
    );
  }

  private handleToggleIgnored(): void {
    this.callbacks.onToggleIgnored(this.currentLemma, this.currentStatus, this.currentToken!);
    // Optimistic: after releasing « Ignorer » the subtitle shows whatever Anki or the
    // defaults say about the word; the popover shows it as unknown meanwhile.
    this.currentStatus = this.currentStatus === "ignored" ? "unknown" : "ignored";
    this.populateContent(
      this.currentToken!,
      this.currentEntry,
      this.currentStatus,
      this.currentFrequencyRanks,
      this.currentAnkiNoteCount,
    );
  }

  private handleMine(): void {
    if (!this.currentToken) return;
    // The callback starts screenshot capture synchronously. Hide first and do
    // it immediately, otherwise the 180 ms opacity transition can be baked
    // into the captured frame as a translucent popover.
    this.hide({ immediate: true });
    this.callbacks.onMine(this.currentToken, this.currentEntry);
  }

  private setStatusOpen(open: boolean): void {
    const more = this.el.querySelector<HTMLButtonElement>(".subjap-btn--more")!;
    more.setAttribute("aria-expanded", String(open));
    if (open) (more.nextElementSibling as HTMLButtonElement).focus({ preventScroll: true });
  }

  /** Also the E shortcut, while the card is on screen. */
  explainWord(): void {
    this.handleExplainWord();
  }

  private handleExplainWord(): void {
    if (!this.currentToken || !this.visible) return;
    const token = this.currentToken;
    // The explanation opens in the panel above the subtitle, in place of the card.
    this.hide({ immediate: true });
    this.callbacks.onExplainWord?.(token);
  }

  private handleExplainSentence(): void {
    if (!this.currentToken) return;
    this.hide({ immediate: true });
    this.callbacks.onExplainSentence?.(this.currentToken);
  }

  private onKeydown(e: KeyboardEvent): void {
    if (e.key === "Escape") {
      const more = this.el.querySelector<HTMLButtonElement>('.subjap-btn--more[aria-expanded="true"]');
      if (more) {
        this.setStatusOpen(false);
        more.focus({ preventScroll: true });
        return;
      }
      this.hide();
    }
  }

  private onClickOutside(e: MouseEvent): void {
    if (!this.el.contains(e.target as Node)) {
      this.hide();
    }
  }
}

// ── Singleton helpers ─────────────────────────────────────────────────────

let singleton: WordPopover | null = null;

/**
 * Get or create the singleton popover instance mounted to `document.body`.
 */
export function getPopover(callbacks: PopoverCallbacks): WordPopover {
  if (!singleton) {
    singleton = new WordPopover(callbacks);
    mountVideoSurface(singleton.getElement());
  }
  return singleton;
}

/**
 * Show the singleton popover.
 */
export function showPopover(params: Parameters<WordPopover["show"]>[0]): void {
  if (!singleton) return;
  singleton.show(params);
}

/** Word of the card on screen, null when none. */
export function visiblePopoverToken(): Token | null {
  return singleton?.getVisibleToken() ?? null;
}

/** « Expliquer le mot » for the card on screen (E). */
export function explainPopoverWord(): void {
  singleton?.explainWord();
}

/** See {@link WordPopover.setMiningUnready}. */
export function setPopoverMiningUnready(hint: string | null): void {
  singleton?.setMiningUnready(hint);
}

/** Hide the singleton popover (if it exists). */
export function hidePopover(): void {
  if (!singleton) return;
  singleton.hide();
}

/** Hide and destroy the singleton popover. */
export function destroyPopover(): void {
  if (singleton) {
    singleton.destroy();
    singleton = null;
  }
}

/**
 * Whether the word already has a card, and how far its study went: a card
 * not studied yet is a cue to start it while the scene is fresh. The count
 * only shows for duplicates, the one case that changes the decision.
 */
export function minedLabel(
  ankiNoteCount: number,
  wordStatus: WordStatus | null | undefined,
  young: boolean,
): string {
  if (ankiNoteCount <= 0) return "";
  const label = ankiNoteCount > 1 ? `Déjà miné ×${ankiNoteCount}` : "Déjà miné";
  if (wordStatus === "known") return young ? `${label} · en cours` : label;
  if (wordStatus === "ignored") return label;
  return `${label} · pas encore étudié`;
}

function frequencyRanksLabel(ranks?: FrequencyRanks): string {
  if (!isFrequencyRank(ranks?.anime) && !isFrequencyRank(ranks?.conversation)) return "";
  const ordinal = (rank?: number) =>
    !isFrequencyRank(rank) ? "—" : rank === 1 ? "1ᵉʳ" : `${rank.toLocaleString("fr-FR")}ᵉ`;
  const label = (rank?: number, base?: string) =>
    isFrequencyRank(rank) && base ? `${ordinal(rank)} (${base})` : ordinal(rank);
  return `Anime ${label(ranks?.anime, ranks?.animeJiten ? "Jiten" : ranks?.animeBase)} · Conversation ${label(ranks?.conversation, ranks?.conversationBase)}`;
}
