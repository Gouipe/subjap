// ---------------------------------------------------------------------------
// SubJap — « Expliquer la phrase » panel, above the subtitles (vanilla DOM)
// ---------------------------------------------------------------------------

import type { SentenceExplanation } from "@/mining/sentence-explanation";
import { forgetVideoSurface, mountVideoSurface } from "./mount";

const PANEL_ID = "subjap-explanation";
const PANEL_WIDTH = 620;
const VIEWPORT_MARGIN = 8;
const SUBTITLE_GAP = 12;
const SUBTITLE_SELECTOR =
  "#subjap-overlay-container > .subjap-cue-line, #subjap-overlay-container > .subjap-translation-line";

export interface ExplanationPanelCallbacks {
  onClose: () => void;
  onRetry: () => void;
  /** Reopen the word card the panel was opened from. */
  onBack: () => void;
  /** A block's row is hovered (its index), or left (null). */
  onHoverGroup: (group: number | null) => void;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/gu, "&amp;")
    .replace(/</gu, "&lt;")
    .replace(/>/gu, "&gt;")
    .replace(/"/gu, "&quot;");
}

export class ExplanationPanel {
  private el: HTMLDivElement;
  private body: HTMLDivElement;
  private visible = false;
  private readonly onResize = (): void => this.position();

  constructor(private callbacks: ExplanationPanelCallbacks) {
    this.injectStyles();
    this.el = document.createElement("div");
    this.el.id = PANEL_ID;
    this.el.setAttribute("role", "dialog");
    this.el.setAttribute("aria-label", "Explication de la phrase");
    this.el.hidden = true;
    this.el.innerHTML = `
      <button type="button" class="subjap-explanation__close" data-action="close" aria-label="Fermer l’explication" title="Fermer (T ou Échap)">×</button>
      <div class="subjap-explanation__body" aria-live="polite"></div>
      <div class="subjap-explanation__foot">
        <button type="button" class="subjap-explanation__back" data-action="back" hidden>← Retour au mot</button>
        <span class="subjap-explanation__hint"><kbd>T</kbd> Fermer</span>
      </div>`;
    this.body = this.el.querySelector(".subjap-explanation__body")!;
    this.el.addEventListener("click", (event) => {
      const action = (event.target as HTMLElement).closest<HTMLElement>("[data-action]")?.dataset.action;
      if (action === "close") this.callbacks.onClose();
      else if (action === "retry") this.callbacks.onRetry();
      else if (action === "back") this.callbacks.onBack();
    });
    this.el.addEventListener("mouseover", (event) => {
      const row = (event.target as HTMLElement).closest<HTMLElement>("[data-group]");
      this.callbacks.onHoverGroup(row ? Number(row.dataset.group) : null);
    });
    this.el.addEventListener("mouseleave", () => this.callbacks.onHoverGroup(null));
    mountVideoSurface(this.el);
  }

  isVisible(): boolean {
    return this.visible;
  }

  /** Light the row of a block hovered in the subtitle; null clears it. */
  highlightGroup(group: number | null): void {
    this.body.querySelectorAll<HTMLElement>("[data-group]").forEach((row) => {
      row.classList.toggle("subjap-explanation__chunk--active", Number(row.dataset.group) === group);
    });
    this.body.classList.toggle("subjap-explanation__body--focus", group !== null);
  }

  /** « ← Retour au mot » only makes sense when a word card opened the panel. */
  setBackVisible(visible: boolean): void {
    this.el.querySelector<HTMLButtonElement>(".subjap-explanation__back")!.hidden = !visible;
  }

  showLoading(): void {
    this.body.innerHTML = '<p class="subjap-explanation__status">Explication en cours…</p>';
    this.show();
  }

  showError(message: string): void {
    this.body.innerHTML = `
      <p class="subjap-explanation__error">${escapeHtml(message)}</p>
      <button type="button" class="subjap-explanation__retry" data-action="retry">Réessayer</button>`;
    this.show();
  }

  showExplanation(explanation: SentenceExplanation): void {
    const rows = explanation.chunks
      .map(
        (chunk, index) => `<li class="subjap-explanation__chunk" data-group="${index}">
          <span class="subjap-explanation__ja" lang="ja">${escapeHtml(chunk.text)}</span>
          <span class="subjap-explanation__gloss">
            <span class="subjap-explanation__meaning">${escapeHtml(chunk.meaning)}</span>
            ${chunk.role ? `<span class="subjap-explanation__role">${escapeHtml(chunk.role)}</span>` : ""}
          </span>
        </li>`,
      )
      .join("");
    this.body.innerHTML = `
      ${rows ? `<ol class="subjap-explanation__chunks" aria-label="Blocs de la phrase">${rows}</ol>` : ""}
      ${explanation.translation ? `<p class="subjap-explanation__translation">« ${escapeHtml(explanation.translation)} »</p>` : ""}
      ${explanation.remark ? `<p class="subjap-explanation__remark">${escapeHtml(explanation.remark)}</p>` : ""}`;
    this.show();
  }

  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    this.el.hidden = true;
    window.removeEventListener("resize", this.onResize);
    document.removeEventListener("fullscreenchange", this.onResize);
  }

  destroy(): void {
    this.hide();
    forgetVideoSurface(this.el);
    this.el.remove();
  }

  private show(): void {
    mountVideoSurface(this.el);
    this.el.hidden = false;
    this.position();
    if (this.visible) return;
    this.visible = true;
    window.addEventListener("resize", this.onResize);
    document.addEventListener("fullscreenchange", this.onResize);
  }

  /** Centered over the subtitles and kept entirely above them, like the word card. */
  private position(): void {
    const lines = Array.from(document.querySelectorAll<HTMLElement>(SUBTITLE_SELECTOR))
      .map((line) => line.getBoundingClientRect())
      .filter((rect) => rect.height > 0);
    const viewW = window.innerWidth;
    const viewH = window.innerHeight;
    const width = Math.min(PANEL_WIDTH, viewW - 2 * VIEWPORT_MARGIN);
    const center =
      lines.length > 0
        ? (Math.min(...lines.map((r) => r.left)) + Math.max(...lines.map((r) => r.right))) / 2
        : viewW / 2;
    const bottom =
      lines.length > 0 ? Math.min(...lines.map((r) => r.top)) - SUBTITLE_GAP : viewH - VIEWPORT_MARGIN;
    const left = Math.max(VIEWPORT_MARGIN, Math.min(center - width / 2, viewW - width - VIEWPORT_MARGIN));
    this.el.style.width = `${Math.round(width)}px`;
    this.el.style.left = `${Math.round(left)}px`;
    this.el.style.bottom = `${Math.round(Math.max(VIEWPORT_MARGIN, viewH - bottom))}px`;
    this.el.style.maxHeight = `${Math.round(Math.max(120, bottom - VIEWPORT_MARGIN))}px`;
  }

  private injectStyles(): void {
    if (document.getElementById("subjap-explanation-styles")) return;
    const style = document.createElement("style");
    style.id = "subjap-explanation-styles";
    style.textContent = `
      #${PANEL_ID} {
        position: fixed;
        /* Just under the word card, which may open over it from a subtitle word. */
        z-index: 2147483646;
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        background: #14161b;
        color: #f4f1ea;
        border: 1px solid #343842;
        border-radius: 10px;
        box-shadow: 0 6px 8px rgba(0,0,0,0.38);
        font-family: "IBM Plex Sans JP", "Yu Gothic UI", "Hiragino Kaku Gothic ProN", Meiryo, sans-serif;
        font-size: 14px;
        line-height: 1.55;
        text-align: left;
        user-select: text;
        animation: subjap-explanation-in 180ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      #${PANEL_ID}[hidden] { display: none; }
      #${PANEL_ID}, #${PANEL_ID} * {
        scrollbar-color: #4a4f5a transparent !important;
        scrollbar-width: thin !important;
      }
      @keyframes subjap-explanation-in {
        from { opacity: 0; transform: translateY(4px); }
        to { opacity: 1; transform: none; }
      }
      #${PANEL_ID} .subjap-explanation__close {
        position: absolute;
        top: 6px;
        right: 6px;
        width: 28px;
        height: 28px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: #b2b6bf;
        font-family: inherit; font-size: 20px; line-height: 1;
        cursor: pointer;
      }
      #${PANEL_ID} .subjap-explanation__close:hover { background: #1b1e24; color: #f4f1ea; }
      #${PANEL_ID} button:focus-visible { outline: 2px solid #ff624d; outline-offset: 2px; }
      #${PANEL_ID} .subjap-explanation__body {
        flex: 1 1 auto;
        min-height: 0;
        overflow-y: auto;
        overscroll-behavior: contain;
        padding: 14px 40px 4px 16px;
      }
      #${PANEL_ID} .subjap-explanation__chunks {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        grid-template-columns: minmax(0, max-content) minmax(0, 1fr);
        column-gap: 16px;
      }
      #${PANEL_ID} .subjap-explanation__chunk {
        display: contents;
      }
      #${PANEL_ID} .subjap-explanation__ja,
      #${PANEL_ID} .subjap-explanation__gloss {
        padding: 7px 0;
        border-top: 1px solid #343842;
      }
      #${PANEL_ID} .subjap-explanation__ja,
      #${PANEL_ID} .subjap-explanation__gloss {
        transition: opacity 160ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      #${PANEL_ID} .subjap-explanation__body--focus .subjap-explanation__chunk:not(.subjap-explanation__chunk--active) > * {
        opacity: 0.4;
      }
      #${PANEL_ID} .subjap-explanation__chunk--active > .subjap-explanation__ja {
        text-decoration: underline;
        text-decoration-thickness: 2px;
        text-underline-offset: 0.3em;
      }
      #${PANEL_ID} .subjap-explanation__chunk:first-child > * {
        border-top: 0;
        padding-top: 0;
      }
      #${PANEL_ID} .subjap-explanation__ja {
        max-width: 18em;
        font-size: 18px;
        font-weight: 600;
        line-height: 1.4;
        color: #ffffff;
      }
      #${PANEL_ID} .subjap-explanation__gloss {
        display: flex;
        flex-direction: column;
        gap: 2px;
        align-self: stretch;
        justify-content: center;
      }
      #${PANEL_ID} .subjap-explanation__role {
        font-size: 12.5px;
        line-height: 1.45;
        color: #b2b6bf;
      }
      #${PANEL_ID} .subjap-explanation__translation {
        margin: 6px 0 0;
        padding-top: 10px;
        border-top: 1px solid #343842;
        font-size: 15px;
      }
      #${PANEL_ID} .subjap-explanation__chunks + .subjap-explanation__translation {
        border-top-color: #4a4f5a;
      }
      #${PANEL_ID} .subjap-explanation__remark {
        margin: 6px 0 0;
        font-size: 12.5px;
        color: #b2b6bf;
      }
      #${PANEL_ID} .subjap-explanation__status {
        margin: 0 0 8px;
        color: #b2b6bf;
        animation: subjap-explanation-wait 1.4s ease-in-out infinite alternate;
      }
      @keyframes subjap-explanation-wait { from { opacity: 1; } to { opacity: 0.55; } }
      #${PANEL_ID} .subjap-explanation__error { margin: 0 0 10px; color: #ff8490; }
      #${PANEL_ID} .subjap-explanation__retry {
        margin-bottom: 8px;
        padding: 5px 12px;
        border: 1px solid #343842;
        border-radius: 6px;
        background: #1b1e24;
        color: #f4f1ea;
        font-family: inherit; font-size: 12px; font-weight: 500; line-height: 1.35;
        cursor: pointer;
      }
      #${PANEL_ID} .subjap-explanation__retry:hover { background: #252932; }
      #${PANEL_ID} .subjap-explanation__foot {
        flex: none;
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 6px 16px 9px;
        font-size: 11px;
        line-height: 1.35;
        color: #b2b6bf;
      }
      #${PANEL_ID} .subjap-explanation__hint { margin-left: auto; }
      #${PANEL_ID} .subjap-explanation__back {
        margin: -4px 0 -4px -8px;
        padding: 4px 8px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: #b2b6bf;
        font-family: inherit;
        font-size: 12px;
        font-weight: 500;
        line-height: 1.35;
        cursor: pointer;
      }
      #${PANEL_ID} .subjap-explanation__back:hover { background: #1b1e24; color: #f4f1ea; }
      #${PANEL_ID} .subjap-explanation__back[hidden] { display: none; }
      #${PANEL_ID} kbd {
        display: inline-block;
        min-width: 1.4em;
        padding: 0 4px;
        border: 1px solid #343842;
        border-radius: 4px;
        background: #1b1e24;
        color: #f4f1ea;
        font-family: inherit; font-size: 10px; font-weight: 600; line-height: 1.5;
        text-align: center;
      }
      @media (max-width: 480px) {
        #${PANEL_ID} .subjap-explanation__chunks { grid-template-columns: minmax(0, 1fr); }
        #${PANEL_ID} .subjap-explanation__gloss { border-top: 0; padding-top: 0; }
      }
      @media (prefers-reduced-motion: reduce) {
        #${PANEL_ID}, #${PANEL_ID} .subjap-explanation__status { animation: none; }
      }
    `;
    document.head.appendChild(style);
  }
}
