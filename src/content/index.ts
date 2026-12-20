// ---------------------------------------------------------------------------
// SubJap — Content script: full learning pipeline
//
//   adapter → cues → tokenizer → dictionary → word states → overlay + popover
//
// Pipeline stages:
//   1. Register platform adapters (Netflix first, others as they land).
//   2. Subscribe to subtitle cues from the active adapter.
//   3. Tokenise each cue with Lindera + UniDic.
//   4. Cross-reference tokens with word states (via the service worker) and
//      dictionary glosses (in-memory, when the dictionary is loaded).
//   5. Render the annotated cue through the overlay; wire popover interactions
//      (click → definitions, mark known/unknown, mine to Anki).
// ---------------------------------------------------------------------------

import { NetflixAdapter } from "@/adapters/netflix";
import { YouTubeAdapter } from "@/adapters/youtube";
import { forgetVideoSurface, mountVideoSurface } from "@/overlay/mount";
import { adapterRegistry, GENERIC_HTML5_ADAPTER } from "@/core/adapters/registry";
import { onMessage, sendMessage } from "@/core/messaging";
import { getOptions, DEFAULT_OPTIONS } from "@/core/options";
import { ENABLED_STORAGE_KEY, isEnabledValue, isSubJapEnabled } from "@/core/enabled";
import { lookupCandidates } from "@/dictionary";
import { dictionaryCompoundLookupTerms, mergeDictionaryCompounds } from "@/dictionary/compound";
import { dictionaryExpressionLookupTerms, mergeDictionaryExpressions } from "@/dictionary/expression";
import { DICTIONARY_REVISION_STORAGE_KEY } from "@/dictionary/revision";
import { WORD_STATES_REVISION_STORAGE_KEY } from "@/core/cloud-sync";
import { dictionaryReadingForToken } from "@/dictionary/match";
import { eligibleNoun, resolveEnglishReading } from "@/dictionary/english-reading";
import { CueReadings } from "@/dictionary/cue-readings";
import { lookupTokenReadings, type ReadingChoice } from "@/dictionary/token-lookup";
import { CONVERSATION_STATUS_KEY, effectiveWordState, isFunctionWordToken, isNonLexicalToken } from "@/core/frequency";
import { politeFormula } from "@/core/polite-formulas";
import { honorificBaseReading, tokenHonorificBase } from "@/core/honorifics";
import { frequencyTerm } from "@/core/frequency-term";
import { MiningModal, VideoAudioCapture } from "@/mining";
import { captureCleanFrame } from "@/mining/capture";
import { PlaybackClock } from "@/mining/playback-clock";
import {
  OverlayRenderer,
  getPopover,
  showPopover,
  hidePopover,
  setPopoverMiningUnready,
  visiblePopoverToken,
  explainPopoverWord,
} from "@/overlay";
import { ExplanationPanel } from "@/overlay/explanation-panel";
import { AI_CONFIGURED } from "@/core/ai-settings";
import { toHiragana } from "@/core/kana";
import {
  comparable as comparableExplanationText,
  explanationBlocks,
  explainSentence,
  type SentenceExplanation,
  type SentenceExplanationInput,
} from "@/mining/sentence-explanation";
import { explainWord, type WordExplanationInput } from "@/mining/word-explanation";
import {
  markParentheticalTokens,
  normalizeCueText,
  getLocalSubtitle,
  parseSubtitleFile,
  removeLocalSubtitle,
  saveLocalSubtitle,
} from "@/subtitles";
import {
  declineJimaku,
  getJimakuApiKey,
  isJimakuDeclined,
  JIMAKU_API_KEY_STORAGE_KEY,
  undeclineJimaku,
  type JimakuInstallResult,
} from "@/subtitles/jimaku";
import {
  declineOpenSubtitles,
  getOpenSubtitlesApiKey,
  isOpenSubtitlesDeclined,
  OPENSUBTITLES_API_KEY_STORAGE_KEY,
  translationLanguageName,
  undeclineOpenSubtitles,
  type OpenSubtitlesInstallResult,
  type TranslationLanguage,
} from "@/subtitles/opensubtitles";
import { VideoNotice, type VideoNoticeAction } from "@/overlay/video-notice";
import { onLocalSubtitleAutoSync, type AutoSyncEvent } from "@/subtitles/auto-sync";
import { cancelPlayerJapaneseSync } from "@/subtitles/video-offset";
import type { LocalSubtitleRole, SyncSegment } from "@/subtitles/local-storage";
import { compactSubtitleText, primarySubtitleCue, subtitleCueKey } from "@/subtitles/timeline";
import { createTokenizer } from "@/tokenizer";
import { VocabularyIndex } from "@/tokenizer/vocabulary";
import { LRUCache } from "@/tokenizer/lru-cache";
import { japaneseDialogueCue, japaneseDialogueCues } from "@/subtitles/japanese-cleanup";
import { installFullscreenReporter } from "@/core/fullscreen-report";
import { tokenizeCue } from "@/tokenizer/cue";
import { registerPlexLatinFont } from "@/ui/plex-latin";
import {
  CueNavigator,
  installPlaybackShortcuts,
  installSecondarySubtitleRevealShortcut,
  installSentenceExplanationShortcut,
  installWordExplanationShortcut,
  installSubtitleCopyShortcut,
  subtitleTextForClipboard,
} from "./shortcuts";
import {
  HiddenSentenceAutoPause,
  meaningfulWordCount,
} from "./auto-pause";
import {
  tokenVocabularyKey,
  tokenDictionaryForm,
  tokenDictionaryReading,
  tokenStateLookupTerms,
} from "@/core/types";
import type {
  DictionaryEntry,
  EpisodeContext,
  FrequencyRanks,
  OverlayOptions,
  PlatformAdapter,
  RenderedCue,
  SpanToken,
  SubtitleCue,
  SubtitleTranslation,
  Token,
  Tokenizer,
  WallInterval,
  WordState,
  WordStatus,
} from "@/core/types";

// ---------------------------------------------------------------------------
// 1. Platform adapters
// ---------------------------------------------------------------------------

// Keep platform bridges scoped to their site. Other sites and embedded frames
// use the generic HTML5 adapter, which renders imported local subtitle tracks
// and the tracks offered by Artplayer and Vidstack.
const isTopFrame = window.top === window;
if (isTopFrame && /(^|\.)youtube\.com$/i.test(location.hostname)) {
  adapterRegistry.register(new YouTubeAdapter());
} else if (isTopFrame && /(^|\.)netflix\.com$/i.test(location.hostname)) {
  adapterRegistry.register(new NetflixAdapter());
} else {
  adapterRegistry.register(GENERIC_HTML5_ADAPTER);
}

const adapter: PlatformAdapter = withJapaneseDialogueOnly(
  adapterRegistry.findActive(document, window.location.href),
);

/**
 * Every source of Japanese reaches SubJap through the adapter: removing the
 * hearing-impaired annotations here keeps them out of the overlay, the C copy,
 * Q/S/D navigation and the mined sentence alike.
 */
function withJapaneseDialogueOnly(target: PlatformAdapter): PlatformAdapter {
  return new Proxy(target, {
    get(object, property) {
      if (property === "subscribeCues") {
        return (callback: (cues: SubtitleCue[]) => void) =>
          object.subscribeCues((cues) =>
            callback(cues.flatMap((cue) =>
              isJapaneseTrack(cue.language) ? japaneseDialogueCue(cue) ?? [] : [cue])),
          );
      }
      if (property === "getNavigationCues") {
        return object.getNavigationCues
          ? () => japaneseDialogueCues(object.getNavigationCues?.() ?? [])
          : undefined;
      }
      const value: unknown = Reflect.get(object, property, object);
      return typeof value === "function"
        ? (value as (...args: unknown[]) => unknown).bind(object)
        : value;
    },
  });
}

const cueNavigator = new CueNavigator();
let cueNavigationSessionId: string | null = null;

console.log(`[SubJap] Platform: ${adapter.id}`);

// ---------------------------------------------------------------------------
// 2. State
// ---------------------------------------------------------------------------

let tokenizer: Tokenizer | null = null;
let tokenizerPromise: Promise<Tokenizer | null> | null = null;
let overlay: OverlayRenderer | null = null;
let currentVideo: HTMLVideoElement | null = null;
let audioCapture: VideoAudioCapture | null = null;
/** Maps video time to the wall clock of the offscreen tab-audio buffer. */
let playbackClock: PlaybackClock | null = null;
const hiddenSentenceAutoPause = new HiddenSentenceAutoPause(hiddenSentencePauseEnd);
let nativeSubtitlesHidden = false;
let nativeSubtitleReplacementReady = false;
let runtimeUnavailable = false;
/** Global on/off switch: while off, SubJap leaves the page untouched. */
let enabled = false;

function isExtensionContextInvalidated(error: unknown): boolean {
  return /extension context invalidated/i.test(
    error instanceof Error ? error.message : String(error),
  );
}

/** A reloaded extension cannot reconnect an already injected content script. */
function handleRuntimeError(error: unknown): void {
  if (!isExtensionContextInvalidated(error) || runtimeUnavailable) return;
  runtimeUnavailable = true;
  clearHoverTimer();
  clearHideTimer();
  hoveredToken = null;
  popoverPinned = false;
  hidePopover();
  overlay?.setRuntimeUnavailable(true);
}

// The action popup prepares tab capture after the user invokes the extension.
// Keeping the listener in the content script lets tab capture start from the
// extension action without requiring the mining modal to be open first.
// The popup asks every frame whether it shows a video. Only such a frame
// answers, so the first answer is the right one.
chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  if ((message as { type?: unknown } | null)?.type !== "video:probe") return;
  const visible = Array.from(document.querySelectorAll("video")).some((video) => {
    const rect = video.getBoundingClientRect();
    const style = getComputedStyle(video);
    return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
  });
  if (visible) sendResponse({ hasVideo: true });
});

// The popup asks which frame plays a video without Japanese subtitles or
// without a translation. Only that frame answers, so the popup never mixes up
// an ad frame's answer.
chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  if ((message as { type?: unknown } | null)?.type !== "subtitles:status" || !enabled) return;
  const status = adapter.getJapaneseSubtitleStatus?.();
  const translation = adapter.getTranslationSubtitleStatus?.();
  const missing = status?.availability === "missing";
  // French preferred, the player has English only: a French file may exist.
  const frenchMissing = translation?.availability === "available" && !translation.localFile &&
    overlayOptions.secondarySubtitleLanguage === "fr" &&
    translation.offered.length > 0 && !translation.offered.includes("fr");
  const translationState = translation?.availability === "missing"
    ? "missing"
    : frenchMissing ? "french-missing" : null;
  if (missing || translationState) {
    sendResponse({ missing, player: status?.player ?? adapter.id, translation: translationState });
  }
});

onMessage("tabCapture:changed", ({ active }) => {
  applyMiningCaptureState(active);
  if (active) resumePendingMining();
  return {};
});

onMessage("tabCapture:stream", async ({ streamId }) => {
  if (!enabled) return {};
  ensureOverlay();
  await audioCapture?.startTabCapture(streamId);
  return {};
});

// tabCapture mutes the source tab. The AudioContext that restores the sound
// may be created asynchronously after the popup closes, so Chrome can leave
// it suspended. Any real interaction in the Netflix tab is a valid media
// activation and lets us resume it without another SubJap button.
const resumeTabAudio = (): void => {
  audioCapture?.resume();
};
document.addEventListener("pointerdown", resumeTabAudio, true);
document.addEventListener("keydown", resumeTabAudio, true);

// While the tab is captured, Chrome keeps HTML5 fullscreen inside the tab.
// The service worker then fullscreens the browser window too.
if (isTopFrame) installFullscreenReporter();

/** Effective overlay options (loaded from storage, live-updated). */
let overlayOptions: OverlayOptions = DEFAULT_OPTIONS;

/**
 * Hide the platform's native subtitle tracks while the overlay replaces them,
 * restore them otherwise. Idempotent.
 */
function applyNativeSubtitleVisibility(): void {
  if (!nativeSubtitleReplacementReady) {
    if (nativeSubtitlesHidden) {
      try {
        adapter.setNativeSubtitlesVisible(true);
      } catch (err) {
        console.warn("[SubJap] Failed to restore native subtitles:", err);
      }
      nativeSubtitlesHidden = false;
    }
    return;
  }
  if (nativeSubtitlesHidden) return;
  try {
    adapter.setNativeSubtitlesVisible(false);
  } catch (err) {
    console.warn("[SubJap] Failed to hide native subtitles:", err);
  }
  nativeSubtitlesHidden = true;
}

/** Signature of the latest accepted cue set — skips identical cuechange spam. */
let lastSignature = "";
/** Monotonic revision: only the newest cue pipeline may update the overlay. */
let cueRevision = 0;
let lastCues: SubtitleCue[] = [];
/**
 * Last translation shown with Japanese cues, and those cues by key with the
 * playback time they were last shown at.
 */
let pairedTranslation: {
  cue: SubtitleCue;
  japaneseCues: Map<string, { cue: SubtitleCue; lastSeen: number }>;
} | null = null;
/** Key of the translation shown alone in the silence between two of its Japanese lines. */
let translationKeptThroughSilence: string | null = null;
/** Share of a translation covered by its Japanese cues that makes it their counterpart. */
const TRANSLATION_COUNTERPART_COVERAGE = 0.5;
/** How long after its Japanese line a translation may start and still appear with it. */
const TRANSLATION_ANTICIPATION_SECONDS = 1;
/** Wait before showing a translation alone when only DOM history is known. */
const TRANSLATION_ALONE_DOM_DELAY_MS = 300;
/** Longest wait for vocabulary metadata before a neutral (white) first paint. */
const FIRST_PAINT_WAIT_MS = 150;
/** Upcoming Japanese lines whose vocabulary is loaded before they are shown. */
const PREFETCH_CUE_COUNT = 5;

/** Last tokenized cues — used by interactions and the mining modal. */
let lastRenderedCues: RenderedCue[] = [];

/** Mining modal singleton (created on demand, destroyed on video swap). */
let miningModal: MiningModal | null = null;

const chosenReadings = new CueReadings();

/** Global token index → { cue, token } for the currently rendered cues. */
const spanRegistry = new Map<number, { cue: SubtitleCue; token: Token }>();

/** Exact spellings for reviewed formulas only, never merged with lemma aliases. */
const formulaStates = new Map<string, WordState | null>();

/** Full word state used by the fast synchronous subtitle render. */
const wordStateByLemma = new LRUCache<string, WordState | null>(1_000);

/** lemma → number of matching notes from the latest successful Anki sync. */
const ankiNoteCountByLemma = new LRUCache<string, number>(1_000);

/** lemma → set aside with « Plus tard », card not created yet. */
const minedLaterByLemma = new LRUCache<string, boolean>(1_000);

/** lemma → aliases already resolved into the caches above. */
const queriedAliasesByLemma = new LRUCache<string, Set<string>>(1_000);

/** Includes misses. A change to the installed sources invalidates both. */
const frequencyRanksByTerm = new LRUCache<string, FrequencyRanks | null>(2_000);

/** Exact dictionary matches are reused when subtitle cues repeat. */
const dictionaryBySpelling = new LRUCache<string, DictionaryEntry[]>(1_000);
const DICTIONARY_LOOKUP_BATCH_SIZE = 512;
/** Bundled expression matches (and misses) for noun + particle + verb candidates. */
const dictionaryExpressionByTerm = new LRUCache<string, DictionaryEntry[]>(2_000);

/** Cached learner vocabulary size used by the frequency colour bands. */
let knownWordCount = 0;
let knownWordCountPromise: Promise<number> | null = null;

// ---------------------------------------------------------------------------
// Hover interaction state (popover shown on hover, pinned on click)
// ---------------------------------------------------------------------------

/** Delay before the popover opens on hover (lets the pointer settle). */
const HOVER_OPEN_DELAY_MS = 350;
/** Grace period to move from a token onto the open popover. */
const HOVER_CLOSE_DELAY_MS = 200;

let hoverTimer: ReturnType<typeof setTimeout> | null = null;
let hideTimer: ReturnType<typeof setTimeout> | null = null;
let hoveredToken: { span: HTMLElement; token: Token } | null = null;
/** When true the popover was opened by a click and must stay until dismissed. */
let popoverPinned = false;

function clearHoverTimer(): void {
  if (hoverTimer !== null) {
    clearTimeout(hoverTimer);
    hoverTimer = null;
  }
}

function clearHideTimer(): void {
  if (hideTimer !== null) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
}

function schedulePopoverHide(): void {
  clearHideTimer();
  hideTimer = setTimeout(() => {
    hideTimer = null;
    hoveredToken = null;
    if (!popoverPinned) hidePopover();
  }, HOVER_CLOSE_DELAY_MS);
}

// ---------------------------------------------------------------------------
// 3. Subtitle metadata lookups (batched and cached)
// ---------------------------------------------------------------------------

async function getWordStates(
  lookups: Array<{ key: string; aliases: string[] }>,
  formulaKeys: Set<string>,
  revision: number,
): Promise<void> {
  // Every spelling of a lexeme (すごい, 凄い, スゴイ) shares the lemma's state,
  // so resolve the union of their aliases rather than whichever came last.
  const aliasesByLemma = new Map<string, Set<string>>();
  for (const { key, aliases } of lookups) {
    const queried = queriedAliasesByLemma.get(key);
    if (wordStateByLemma.has(key) && aliases.every((alias) => queried?.has(alias))) continue;
    const union = aliasesByLemma.get(key) ?? new Set(queried);
    for (const alias of aliases) union.add(alias);
    aliasesByLemma.set(key, union);
  }
  const missing = [...aliasesByLemma].map(([key, aliases]) => ({ key, aliases: [...aliases] }));
  const exact = [...formulaKeys].filter(key => !formulaStates.has(key)).map(key => ({ key }));
  if (!missing.length && !exact.length) return;

  try {
    // The worker returns one item per request, in order. A base may also be
    // present as an ordinary token whose aliases hide a contradictory state.
    const result = await sendMessage("word:getBatch", { items: [...missing, ...exact] });
    if (revision !== cueRevision) return;
    for (const [index, item] of result.items.entries()) {
      if (index >= missing.length) {
        formulaStates.set(item.key, item.state);
        continue;
      }
      wordStateByLemma.set(item.key, item.state);
      ankiNoteCountByLemma.set(item.key, item.ankiNoteCount);
      minedLaterByLemma.set(item.key, item.minedLater === true);
      const aliases = aliasesByLemma.get(item.key);
      if (aliases) queriedAliasesByLemma.set(item.key, aliases);
    }
  } catch (err: unknown) {
    console.warn("[SubJap] word:getBatch failed:", err);
    handleRuntimeError(err);
    if (revision !== cueRevision) return;
    for (const { key } of missing) {
      wordStateByLemma.set(key, null);
      ankiNoteCountByLemma.set(key, 0);
    }
  }
}

function getKnownWordCount(): Promise<number> {
  if (knownWordCountPromise) return knownWordCountPromise;

  knownWordCountPromise = sendMessage("stats:get", {})
    .then((result) => {
      knownWordCount = Math.max(0, result.knownWords);
      return knownWordCount;
    })
    .catch((err: unknown) => {
      console.warn("[SubJap] stats:get failed:", err);
      handleRuntimeError(err);
      return knownWordCount;
    });

  return knownWordCountPromise;
}

/** Word states changed outside this tab (Anki, another PC): read them again. */
function reloadWordStates(): void {
  vocabularyIndex = undefined;
  wordStateByLemma.clear();
  formulaStates.clear();
  ankiNoteCountByLemma.clear();
  minedLaterByLemma.clear();
  queriedAliasesByLemma.clear();
  knownWordCountPromise = null;
  lastSignature = "";
  if (lastCues.length > 0) enqueueCues(lastCues);
}

let lastAnkiSyncAt = 0;
let ankiSyncPromise: Promise<void> | null = null;

async function syncKnownWordsFromAnki(force = false): Promise<void> {
  if (!force && Date.now() - lastAnkiSyncAt < 30_000) return;
  if (ankiSyncPromise) return ankiSyncPromise;
  ankiSyncPromise = (async () => {
    lastAnkiSyncAt = Date.now();
    try {
      // The worker invalidates all open tabs, including syncs run from Options.
      await sendMessage("anki:syncKnown", {});
    } catch (err: unknown) {
      // Anki is optional; a missing AnkiConnect must not affect subtitle use.
      console.info("[SubJap] Anki known-word sync unavailable:", err);
      handleRuntimeError(err);
    }
  })().finally(() => {
    ankiSyncPromise = null;
  });
  return ankiSyncPromise;
}

async function getFrequencyRanks(
  tokens: Token[],
  revision: number,
): Promise<Map<Token, FrequencyRanks>> {
  const terms = new Map<Token, string>();
  const missing = new Set<string>();
  for (const token of tokens) {
    const term = frequencyTerm(token);
    if (!term) continue;
    terms.set(token, term);
    if (!frequencyRanksByTerm.has(term)) missing.add(term);
  }
  if (missing.size > 0) {
    try {
      const { ranks } = await sendMessage("frequency:batch", { terms: [...missing] });
      // A late anime-only reply must not overwrite data obtained after installation.
      if (revision !== cueRevision) return new Map();
      for (const term of missing) frequencyRanksByTerm.set(term, ranks[term] ?? null);
    } catch (err: unknown) {
      console.warn("[SubJap] frequency:batch failed:", err);
      handleRuntimeError(err);
    }
  }

  const result = new Map<Token, FrequencyRanks>();
  for (const [token, term] of terms) {
    const ranks = frequencyRanksByTerm.get(term);
    if (ranks) result.set(token, ranks);
  }
  return result;
}

/** Nominal compounds (日本語学校), then expressions built on them (空気を読む). */
async function resolveDictionaryCompounds(
  cues: Array<{ cue: SubtitleCue; tokens: Token[] }>,
  includeNouns = false,
): Promise<Array<{ cue: SubtitleCue; tokens: Token[] }>> {
  return resolveDictionaryExpressions(await resolveNominalCompounds(cues, includeNouns));
}

async function resolveDictionaryExpressions(
  cues: Array<{ cue: SubtitleCue; tokens: Token[] }>,
): Promise<Array<{ cue: SubtitleCue; tokens: Token[] }>> {
  const candidateTerms = [
    ...new Set(cues.flatMap(({ tokens }) => dictionaryExpressionLookupTerms(tokens))),
  ];
  if (candidateTerms.length === 0) return cues;
  const uncachedTerms = candidateTerms.filter((term) => !dictionaryExpressionByTerm.has(term));
  if (uncachedTerms.length > 0) {
    try {
      for (
        let offset = 0;
        offset < uncachedTerms.length;
        offset += DICTIONARY_LOOKUP_BATCH_SIZE
      ) {
        const terms = uncachedTerms.slice(offset, offset + DICTIONARY_LOOKUP_BATCH_SIZE);
        const response = await sendMessage("dict:expressionBatch", { terms });
        // The list is bundled: misses are final, unlike an installable pack.
        for (const term of terms) dictionaryExpressionByTerm.set(term, response.entriesByTerm[term] ?? []);
      }
    } catch (err: unknown) {
      console.warn("[SubJap] dict:expressionBatch failed:", err);
      handleRuntimeError(err);
      return cues;
    }
  }

  return cues.map(({ cue, tokens }) => {
    const entriesByTerm: Record<string, DictionaryEntry[]> = {};
    for (const term of dictionaryExpressionLookupTerms(tokens)) {
      const entries = dictionaryExpressionByTerm.get(term);
      if (entries?.length) entriesByTerm[term] = entries;
    }
    return { cue, tokens: mergeDictionaryExpressions(tokens, entriesByTerm) };
  });
}

async function resolveNominalCompounds(
  cues: Array<{ cue: SubtitleCue; tokens: Token[] }>,
  includeNouns: boolean,
): Promise<Array<{ cue: SubtitleCue; tokens: Token[] }>> {
  const candidateTerms = [
    ...new Set(cues.flatMap(({ tokens }) => [
      ...dictionaryCompoundLookupTerms(tokens),
      ...(includeNouns ? tokens.filter(eligibleNoun).map(t => t.surface) : []),
    ])),
  ];
  if (candidateTerms.length === 0) return cues;

  const uncachedTerms = candidateTerms.filter((term) => !dictionaryBySpelling.has(term));
  if (uncachedTerms.length > 0) {
    try {
      for (
        let offset = 0;
        offset < uncachedTerms.length;
        offset += DICTIONARY_LOOKUP_BATCH_SIZE
      ) {
        const terms = uncachedTerms.slice(offset, offset + DICTIONARY_LOOKUP_BATCH_SIZE);
        const response = await sendMessage("dict:lookupBatch", { terms });
        for (const term of terms) {
          const entries = response.entriesByTerm[term] ?? [];
          if (entries.length > 0) dictionaryBySpelling.set(term, entries);
        }
      }
    } catch (err: unknown) {
      console.warn("[SubJap] dict:lookupBatch for compounds failed:", err);
      handleRuntimeError(err);
      return cues;
    }
  }

  return cues.map(({ cue, tokens }) => {
    const entriesByTerm: Record<string, DictionaryEntry[]> = {};
    for (const term of dictionaryCompoundLookupTerms(tokens)) {
      const entries = dictionaryBySpelling.get(term);
      if (entries) entriesByTerm[term] = entries;
    }
    return { cue, tokens: mergeDictionaryCompounds(tokens, entriesByTerm) };
  });
}

// ---------------------------------------------------------------------------
// 4. Overlay lifecycle
// ---------------------------------------------------------------------------

function ensureOverlay(): OverlayRenderer | null {
  const video = adapter.getVideoElement();
  if (!video) return null;

  // The video element can be swapped on SPA navigation (e.g. Netflix): tear
  // down the overlay mounted in the old player's parent and rebuild.
  if (overlay && currentVideo !== video) destroyOverlay();

  if (!overlay) {
    registerPlexLatinFont();
    overlay = new OverlayRenderer(video, overlayOptions);
    overlay.setRuntimeUnavailable(runtimeUnavailable);
    overlay.setPlayerSubtitleRoom(() => adapter.getPlayerSubtitleRoom?.() ?? 0);
    overlay.setPauseMarker(() => hiddenSentencePauseEnd() !== null);
    audioCapture = new VideoAudioCapture(
      video,
      (timeSeconds, resume) => adapter.seekTo(timeSeconds, resume),
      adapter.beginCueReplay
        ? (cue) => adapter.beginCueReplay?.(cue) ?? null
        : null,
      adapter.id === "youtube" ? () => adapter.getNavigationSessionId?.() : null,
    );
    playbackClock = new PlaybackClock(video);
    hiddenSentenceAutoPause.attach(video);
    currentVideo = video;
  }

  return overlay;
}

/** Remove everything mounted on the player and give native subtitles back. */
function destroyOverlay(): void {
  overlay?.destroy();
  overlay = null;
  audioCapture?.destroy();
  audioCapture = null;
  playbackClock?.destroy();
  playbackClock = null;
  hiddenSentenceAutoPause.detach();
  mineLaterReview = null;
  currentVideo = null;
  cueNavigator.reset();
  miningModal?.destroy();
  miningModal = null;
  nativeSubtitleReplacementReady = false;
  applyNativeSubtitleVisibility();
  // Force the next cue set through the pipeline after a player swap.
  lastSignature = "";
}

/**
 * Media time to pause at: the end of the displayed sentence while « Pause à
 * la fin » applies to it. Lines whose end is unknown (DOM only) play through.
 */
function hiddenSentencePauseEnd(): number | null {
  if (!enabled || !overlayOptions.pauseAfterHiddenSentence) return null;
  if (overlayOptions.knownSentenceSubtitles === "show") return null;
  // A replay that records the line's audio must play through.
  if (audioCapture?.isCapturingPhrase()) return null;
  if (!overlay?.hasHiddenSentenceLayer() || lastRenderedCues.length === 0) return null;
  const cues = lastRenderedCues.map((rendered) => rendered.cue);
  if (cues.some((cue) => cue.endConfirmed === false || !(cue.end > cue.start))) return null;
  const words = meaningfulWordCount(lastRenderedCues.flatMap((rendered) => rendered.spans));
  if (words < overlayOptions.pauseMinMeaningfulWords) return null;
  return Math.min(...cues.map((cue) => cue.end));
}

async function ensureTokenizerReady(): Promise<Tokenizer | null> {
  if (tokenizer) return tokenizer;
  if (!tokenizerPromise) {
    tokenizerPromise = createTokenizer()
      .then((readyTokenizer) => {
        tokenizer = readyTokenizer;
        void getVocabularyIndex(readyTokenizer);
        return readyTokenizer;
      })
      .catch((err: unknown) => {
        console.error("[SubJap] Tokenizer failed to initialise:", err);
        return null;
      })
      .finally(() => {
        tokenizerPromise = null;
      });
  }
  return tokenizerPromise;
}

function cueSignature(cues: SubtitleCue[]): string {
  const sessionId = adapter.getNavigationSessionId?.() ?? "";
  return `${sessionId}\u0002${cues
    .map(
      (cue) =>
        `${cue.language ?? ""}\u0000${cue.id}\u0000${cue.start}\u0000${cue.end}\u0000${cue.endConfirmed ?? ""}\u0000${cue.text}`,
    )
    .join("\u0001")}`;
}

/** Start the newest cue immediately; older async work may finish but cannot commit. */
function enqueueCues(cues: SubtitleCue[]): void {
  if (!enabled) return;
  cues = pairTranslationWithJapaneseCues(cues);
  // The official track can arrive without changing the visible cue payload.
  // Seed navigation before signature deduplication.
  const navigationChanged = rememberNavigationCues();
  if (navigationChanged && adapter.id === "youtube") {
    miningModal?.destroy();
    miningModal = null;
    nativeSubtitleReplacementReady = false;
    applyNativeSubtitleVisibility();
  }

  const signature = cueSignature(cues);
  if (signature === lastSignature) return;
  lastSignature = signature;
  const revision = ++cueRevision;
  void handleCues(cues, revision).catch((err: unknown) => {
    if (revision === cueRevision) {
      console.error("[SubJap] Cue processing failed:", err);
    }
  });
}

// ---------------------------------------------------------------------------
// 5. Core pipeline: cues → rendered cues
// ---------------------------------------------------------------------------

async function handleCues(cues: SubtitleCue[], revision: number): Promise<void> {
  lastCues = cues;

  const overlayInstance = ensureOverlay();
  if (!overlayInstance) {
    if (revision === cueRevision) {
      lastSignature = "";
      overlay?.hide();
      hidePopover();
      spanRegistry.clear();
      lastRenderedCues = [];
    }
    console.log("[SubJap] render: skipped (no video yet)");
    return;
  }

  // ensureOverlay() can reset navigation after Netflix replaces <video>.
  // Re-seed the authoritative track immediately, including while paused when
  // no subsequent timeupdate would otherwise repair Q's history.
  rememberNavigationCues();

  const japaneseCues = cues.filter((cue) => isJapaneseTrack(cue.language));
  // The explanation describes the subtitle it was asked for: another one closes it.
  if (explainedInput && subtitleTextForClipboard(japaneseCues) !== explainedInput.sentence) {
    closeSentenceExplanation(false);
  }
  const translationCue = selectTranslationCue(cues);
  const translation: SubtitleTranslation | null = translationCue
    ? {
        text: normalizeCueText(translationCue.text),
        language: translationCue.language ?? "",
        cueKey: subtitleCueKey(translationCue),
      }
    : null;

  // A new cue set is being committed: the previous spans are replaced, so any
  // popover anchored to them is stale. Close it (hover mode) or unpin it.
  popoverPinned = false;
  hidePopover();
  clearHoverTimer();
  hoveredToken = null;

  if (japaneseCues.length === 0) {
    // Other players show a translation alone only between two of its Japanese lines.
    if (translation && (adapter.id === "netflix" || translation.cueKey === translationKeptThroughSilence)) {
      spanRegistry.clear();
      lastRenderedCues = [];
      cueNavigator.observe([]);
      // DOM history only knows subtitles already seen: give the Japanese line
      // a translation may precede the chance to appear before trusting it alone.
      const timeline = adapter.getNavigationCues?.() ?? [];
      if (!timeline.some((cue) => cue.source?.kind !== "dom")) {
        overlayInstance.updateContent([], null, knownWordCount);
        overlayInstance.hide();
        await new Promise((resolve) => setTimeout(resolve, TRANSLATION_ALONE_DOM_DELAY_MS));
        if (revision !== cueRevision) return;
      }
      overlayInstance.updateContent([], translation, knownWordCount);
      overlayInstance.show();
      return;
    }
    overlayInstance.updateContent([], null, knownWordCount);
    overlayInstance.hide();
    spanRegistry.clear();
    lastRenderedCues = [];
    cueNavigator.observe([]);
    return;
  }

  spanRegistry.clear();
  lastRenderedCues = [];
  cueNavigator.observe(japaneseCues);

  let tokenizedCues: Array<{ cue: SubtitleCue; tokens: Token[] }> | null = null;

  const buildRenderedCues = (
    cues: Array<{ cue: SubtitleCue; tokens: Token[] }>,
    pending: boolean,
    frequencyRanks?: ReadonlyMap<Token, FrequencyRanks>,
  ): {
    rendered: RenderedCue[];
    registry: Map<number, { cue: SubtitleCue; token: Token }>;
  } => {
    const registry = new Map<number, { cue: SubtitleCue; token: Token }>();
    const rendered: RenderedCue[] = [];
    let globalIndex = 0;

    for (const { cue, tokens } of cues) {
      const cueText = normalizeCueText(cue.text);
      const parentheticalFlags = markParentheticalTokens(tokens);
      const spans: SpanToken[] = tokens.map((token, tokenIndex) => {
        const index = globalIndex++;
        registry.set(index, { cue, token });
        const lexicalKey = tokenVocabularyKey(token);
        const words = pending ? [] : expressionWords(token);
        const ankiNoteCount = ankiNoteCountByLemma.get(lexicalKey) ?? 0;
        const minedLater = minedLaterByLemma.get(lexicalKey) === true;
        return {
          index,
          token,
          // Metadata is not loaded yet while pending: wait before defaulting.
          wordState: pending
            ? wordStateByLemma.get(lexicalKey) ?? null
            : subtitleWordState(token, cueText),
          expressionWordsKnown: words.length > 0 && words.every(word => {
            const status = subtitleWordState(word, cueText)?.status;
            return status === "known" || status === "ignored";
          }),
          isPending: pending,
          isParenthetical: parentheticalFlags[tokenIndex],
          ankiNoteCount,
          minedLater,
          frequencyRanks: frequencyRanks?.get(token),
        };
      });
      rendered.push({ cue, spans });
    }

    return { rendered, registry };
  };

  const commitRenderedCues = (
    rendered: RenderedCue[],
    registry: Map<number, { cue: SubtitleCue; token: Token }>,
    resolvedKnownWordCount: number,
  ): void => {
    spanRegistry.clear();
    for (const [index, entry] of registry) spanRegistry.set(index, entry);
    lastRenderedCues = rendered;
    overlayInstance.updateContent(rendered, translation, resolvedKnownWordCount);
    overlayInstance.show();
    if (shownExplanation || shownConstruction) markExplanationGroups();
  };

  // Final colours are painted directly whenever vocabulary metadata answers
  // quickly, which is always the case once cached: a word painted white, then
  // grey a moment later, reads as a flicker. Only a slow lookup (cold cache,
  // UniDic still loading) gets a neutral first paint after a short wait.
  let painted = false;
  const markPainted = (): void => {
    painted = true;
    nativeSubtitleReplacementReady = true;
    applyNativeSubtitleVisibility();
  };
  const paintProvisional = (): void => {
    if (!tokenizedCues) return;
    // UniDic is synchronous once warm: interactive white tokens replace the
    // plain text without waiting for vocabulary metadata.
    const provisional = buildRenderedCues(tokenizedCues, true);
    commitRenderedCues(provisional.rendered, provisional.registry, knownWordCount);
  };
  const firstPaintTimer = setTimeout(() => {
    if (painted || revision !== cueRevision) return;
    if (tokenizedCues) {
      paintProvisional();
    } else {
      overlayInstance.updatePendingContent(
        japaneseCues.map((cue) => normalizeCueText(cue.text)),
        translation,
        knownWordCount,
      );
      overlayInstance.show();
    }
    markPainted();
  }, FIRST_PAINT_WAIT_MS);

  const readyTokenizer = await ensureTokenizerReady();
  if (!readyTokenizer || revision !== cueRevision) return;

  tokenizedCues = japaneseCues.map((cue) => ({
    cue,
    tokens: tokenizeCue(normalizeCueText(cue.text), readyTokenizer),
  }));
  if (painted) paintProvisional();

  const english = alignedEnglish(japaneseCues, translationCue);
  tokenizedCues = await resolveDictionaryCompounds(tokenizedCues, !!english);
  if (revision !== cueRevision) return;
  for (const item of tokenizedCues) item.tokens = chosenReadings.restore(item.cue, item.tokens);
  const line = tokenizedCues[0];
  if (line && english && translationCue) {
    try {
      const updated = await Promise.all(line.tokens.map(token => {
        if (!eligibleNoun(token) || line.tokens.some(t => t !== token && t.surface === token.surface)) {
          return token;
        }
        const entries = dictionaryBySpelling.get(token.surface);
        if (!entries) return token;
        return resolveEnglishReading(token, entries, english, async (terms, jpdbForm) => {
          const result = await sendMessage("frequency:batch", { terms, jpdbForm });
          if (revision === cueRevision) {
            for (const term of terms) frequencyRanksByTerm.set(term, result.ranks[term] ?? null);
          }
          return result;
        });
      }));
      // A single translation must not supply evidence for multiple corrections.
      if (updated.filter((t, i) => t !== line.tokens[i]).length === 1 &&
          !sharedTranslation(translationCue, line.cue)) {
        line.tokens = updated;
      }
    } catch (error) {
      handleRuntimeError(error);
    }
    if (revision !== cueRevision) return;
  }
  const [frequencyRanks, resolvedKnownWordCount] = await loadVocabularyMetadata(
    tokenizedCues.flatMap(({ tokens }) => tokens),
    revision,
  );

  // Skip stale renders: a newer emission (e.g. an empty cue set that hid the
  // overlay) may have superseded this one while metadata was loading.
  if (revision !== cueRevision) return;

  clearTimeout(firstPaintTimer);
  const enriched = buildRenderedCues(tokenizedCues, false, frequencyRanks);
  commitRenderedCues(enriched.rendered, enriched.registry, resolvedKnownWordCount);
  markPainted();
  console.log(`[SubJap] render: shown ${enriched.rendered.length} cue(s)`);
  prefetchUpcomingCues(japaneseCues, readyTokenizer, revision);
}

function expressionWords(token: Token): Token[] {
  const words = token.expressionWords?.filter(
    word => !isNonLexicalToken(word) && !isFunctionWordToken(word) && !word.grammarOnly,
  );
  return words && words.length >= 2 ? words : [];
}

function subtitleWordState(token: Token, cueText: string): WordState | null {
  const key = tokenVocabularyKey(token);
  return effectiveWordState(
    token, wordStateByLemma.get(key) ?? null,
    (ankiNoteCountByLemma.get(key) ?? 0) + (minedLaterByLemma.get(key) ? 1 : 0),
    politeFormula(token) ? formulaStates : wordStateByLemma,
    queriedAliasesByLemma.has(key) ? cueText : undefined,
  );
}

let vocabularyIndex: Promise<VocabularyIndex | undefined> | undefined;

function getVocabularyIndex(engine: Tokenizer): Promise<VocabularyIndex | undefined> {
  if (vocabularyIndex) return vocabularyIndex;
  const pending = indexStoredWords(engine).catch((err: unknown) => {
    if (vocabularyIndex === pending) vocabularyIndex = undefined;
    console.warn("[SubJap] Vocabulary index unavailable:", err);
    return undefined;
  });
  vocabularyIndex = pending;
  return pending;
}

async function indexStoredWords(engine: Tokenizer): Promise<VocabularyIndex> {
  const { keys } = await sendMessage("word:spellings", {});
  const index = new VocabularyIndex(engine);
  let start = performance.now();
  for (const key of keys) {
    index.add(key);
    if (performance.now() - start > 10) {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      start = performance.now();
    }
  }
  return index;
}

/** Fill the frequency, known-count and word-state caches for these tokens. */
async function loadVocabularyMetadata(
  tokens: Token[],
  revision: number,
): Promise<[Map<Token, FrequencyRanks>, number]> {
  const index = tokenizer && await getVocabularyIndex(tokenizer);
  const wordLookups = [];
  const formulaKeys = new Set<string>();
  for (const token of tokens.flatMap(t => [t, ...expressionWords(t)])) {
    wordLookups.push({
      key: tokenVocabularyKey(token),
      aliases: index?.terms(token) ?? tokenStateLookupTerms(token),
    });
    // Never use the base as an alias: its cards and edits stay independent.
    const base = tokenHonorificBase(token);
    if (base) wordLookups.push({ key: base, aliases: [base] });
    const formula = politeFormula(token);
    if (formula) {
      for (const key of [formula.base, ...formula.variants]) {
        formulaKeys.add(key);
      }
    }
  }
  const [frequencyRanks, resolvedKnownWordCount] = await Promise.all([
    getFrequencyRanks(tokens, revision),
    getKnownWordCount(),
    getWordStates(wordLookups, formulaKeys, revision),
  ]);
  return [frequencyRanks, resolvedKnownWordCount];
}

/**
 * Warm the caches with the next lines of a known track (Netflix timed text),
 * so they are painted in their final colours as soon as they appear.
 */
function prefetchUpcomingCues(
  current: SubtitleCue[],
  readyTokenizer: Tokenizer,
  revision: number,
): void {
  const after = Math.max(...current.map((cue) => cue.start));
  const upcoming = (adapter.getNavigationCues?.() ?? [])
    .filter((cue) => cue.start > after)
    .sort((a, b) => a.start - b.start)
    .slice(0, PREFETCH_CUE_COUNT);
  if (upcoming.length === 0) return;

  void (async () => {
    const tokenized = await resolveDictionaryCompounds(
      upcoming.map((cue) => ({
        cue,
        tokens: tokenizeCue(normalizeCueText(cue.text), readyTokenizer),
      })),
    );
    if (revision !== cueRevision) return;
    await loadVocabularyMetadata(
      tokenized.flatMap(({ tokens }) => tokens),
      revision,
    );
  })().catch((err: unknown) => {
    console.warn("[SubJap] Upcoming cue prefetch failed:", err);
  });
}

function rememberNavigationCues(): boolean {
  const sessionId = adapter.getNavigationSessionId?.() ?? null;
  const changed =
    sessionId !== null &&
    cueNavigationSessionId !== null &&
    sessionId !== cueNavigationSessionId;
  if (changed) cueNavigator.reset();
  chosenReadings.setSession(sessionId ?? location.href);
  if (sessionId !== null) cueNavigationSessionId = sessionId;
  cueNavigator.remember(adapter.getNavigationCues?.() ?? []);
  return changed;
}

function isJapaneseTrack(language: string | undefined): boolean {
  return /^ja(?:[-_]|$)/i.test(language ?? "");
}

/**
 * Tracks time their lines independently, so a translation rarely starts and
 * ends exactly with the Japanese line it accompanies. Each Japanese line is
 * shown with its own translation, the one overlapping it the most:
 * - a translation starting near the end of an earlier Japanese line still
 *   shown (less than half of it), but belonging to a line still to come,
 *   waits for that line; the earlier translation stays meanwhile;
 * - when the translation ends first, keep it while one of those Japanese cues
 *   is still shown, until another translation replaces it, so the Japanese
 *   line does not drop into its place and jump back up with the next pair;
 * - when the Japanese line ends first, or starts after its translation, that
 *   part of the translation is not shown alone: it would flash, in
 *   particular when hidden because every word is known; a translation
 *   already shown that also covers the next line stays through the silence
 *   between them;
 * - a translation starting at most 1 s after its Japanese line, or lasting
 *   through at least half of it, appears from the start of that line, in
 *   place of the previous translation, so the pair appears together.
 * A translation only briefly overlapping Japanese cues (a burned-in sign) is
 * not their counterpart and is still shown alone outside them.
 */
function pairTranslationWithJapaneseCues(cues: SubtitleCue[]): SubtitleCue[] {
  const japaneseCues = cues.filter((cue) => isJapaneseTrack(cue.language));
  const active = selectTranslationCue(cues);
  const paired = pairedTranslation;
  const japaneseShownWithActive =
    paired && active && subtitleCueKey(paired.cue) === subtitleCueKey(active)
      ? paired.japaneseCues
      : null;

  translationKeptThroughSilence = null;
  if (japaneseCues.length === 0) {
    // Already shown with a Japanese line, a translation that also covers the
    // next one stays through the silence between them.
    if (active && japaneseShownWithActive && continuesIntoLaterJapaneseLine(active)) {
      translationKeptThroughSilence = subtitleCueKey(active);
      return cues;
    }
    if (active && isCounterpartOf(active, japaneseShownWithActive)) {
      return cues.filter((cue) => cue !== active);
    }
    pairedTranslation = null;
    return cues;
  }

  const now = adapter.getCurrentTime();
  const withoutActive = active ? cues.filter((cue) => cue !== active) : cues;
  let shown: SubtitleCue | null = null;
  /** Kept from earlier Japanese lines, it stays paired with them only. */
  let held = false;
  if (active && !belongsToLaterJapaneseLine(active, japaneseCues, now)) {
    shown = active;
  } else if (
    paired &&
    (!active || subtitleCueKey(paired.cue) !== subtitleCueKey(active)) &&
    japaneseCues.some((cue) => paired.japaneseCues.has(subtitleCueKey(cue))) &&
    selectTranslationCue([paired.cue])
  ) {
    shown = paired.cue;
    held = true;
  }

  const latest = primarySubtitleCue(japaneseCues);
  if (latest && (!shown || !isOwnedBy(shown, latest, japaneseCues))) {
    const own = ownTranslationStartingSoon(latest, japaneseCues, now);
    if (own) {
      shown = own;
      held = false;
    }
  }

  if (!shown) {
    pairedTranslation = null;
    return withoutActive;
  }
  if (held) return [...withoutActive, shown];
  const pairedJapanese = paired && subtitleCueKey(paired.cue) === subtitleCueKey(shown)
    ? paired.japaneseCues
    : new Map<string, { cue: SubtitleCue; lastSeen: number }>();
  for (const cue of japaneseCues) pairedJapanese.set(subtitleCueKey(cue), { cue, lastSeen: now });
  pairedTranslation = { cue: shown, japaneseCues: pairedJapanese };
  return shown === active ? cues : [...withoutActive, shown];
}

/** Japanese timeline cues whose bounds are known, shown or not. */
function knownJapaneseCues(): SubtitleCue[] {
  return (adapter.getNavigationCues?.() ?? [])
    .filter((cue) => cue.endConfirmed !== false && normalizeCueText(cue.text).length > 0);
}

/**
 * The Japanese line a translation overlaps the most, among those shown and
 * the timeline's. A provisional DOM end only means the line is still shown:
 * it may well last through the translation.
 */
function owningJapaneseCue(translation: SubtitleCue, shown: SubtitleCue[]): SubtitleCue | null {
  const { start, end } = translation;
  let owner: SubtitleCue | null = null;
  let longest = 0;
  for (const cue of [...shown, ...knownJapaneseCues()]) {
    const cueEnd = cue.endConfirmed === false ? Math.max(cue.end, end) : cue.end;
    const overlap = Math.min(cueEnd, end) - Math.max(cue.start, start);
    if (overlap > longest) {
      owner = cue;
      longest = overlap;
    }
  }
  return owner;
}

function isOwnedBy(translation: SubtitleCue, japanese: SubtitleCue, shown: SubtitleCue[]): boolean {
  const owner = owningJapaneseCue(translation, shown);
  return !!owner && subtitleCueKey(owner) === subtitleCueKey(japanese);
}

/**
 * True when a translation belongs to a Japanese line that has not started
 * yet, and only overlaps the end of those shown: covering at least half of
 * one of them, it translates that line too and is shown with it.
 */
function belongsToLaterJapaneseLine(
  translation: SubtitleCue,
  shown: SubtitleCue[],
  now: number,
): boolean {
  const owner = owningJapaneseCue(translation, shown);
  if (!owner || owner.start <= now) return false;
  const ownerKey = subtitleCueKey(owner);
  if (shown.some((cue) => subtitleCueKey(cue) === ownerKey)) return false;
  // A provisional DOM end is unknown: the line may well last through it.
  return shown.every((cue) => cue.endConfirmed !== false && !coversHalfOf(translation, cue));
}

/** True when a Japanese line still to come starts before this translation ends. */
function continuesIntoLaterJapaneseLine(translation: SubtitleCue): boolean {
  const now = adapter.getCurrentTime();
  return knownJapaneseCues().some((cue) => cue.start > now && cue.start < translation.end);
}

/** True when a translation lasts through at least half of a Japanese line of known end. */
function coversHalfOf(translation: SubtitleCue, japanese: SubtitleCue): boolean {
  if (japanese.endConfirmed === false) return false;
  const duration = japanese.end - japanese.start;
  const covered = Math.min(japanese.end, translation.end) - Math.max(japanese.start, translation.start);
  return duration > 0 && covered >= duration * TRANSLATION_COUNTERPART_COVERAGE;
}

/**
 * The translation to show from the start of this Japanese line: its own,
 * starting at most 1 s after it, or one lasting through at least half of it,
 * which also translates it. A later translation never jumps over an earlier
 * one still to come, so the translations keep their order.
 */
function ownTranslationStartingSoon(
  latest: SubtitleCue,
  japaneseCues: SubtitleCue[],
  now: number,
): SubtitleCue | null {
  const soon = latest.start + TRANSLATION_ANTICIPATION_SECONDS;
  const until = latest.endConfirmed === false ? soon : Math.max(soon, latest.end);
  if (until <= now) return null;
  const candidates = adapter.getTranslationCuesIn?.(now, until) ??
    [adapter.getTranslationCueStartingIn?.(now, until)].filter((cue): cue is SubtitleCue => !!cue);
  for (const candidate of [...candidates].sort((a, b) => a.start - b.start)) {
    if (candidate.end <= now || candidate.start >= until || !selectTranslationCue([candidate])) continue;
    const translatesLatest =
      (candidate.start <= soon && isOwnedBy(candidate, latest, japaneseCues)) ||
      coversHalfOf(candidate, latest);
    const coverage = new Map(japaneseCues.map((cue) => [
      subtitleCueKey(cue),
      { cue, lastSeen: cue.endConfirmed === false ? candidate.end : now },
    ]));
    if (translatesLatest && isCounterpartOf(candidate, coverage)) return candidate;
    // Already shown translations of earlier lines are passed over, not upcoming ones.
    if (candidate.start > now) return null;
  }
  return null;
}

/**
 * True when Japanese cues cover most of a translation: those shown with it,
 * and the timeline's, which also knows the Japanese line about to start.
 */
function isCounterpartOf(
  translation: SubtitleCue,
  shownWith: ReadonlyMap<string, { cue: SubtitleCue; lastSeen: number }> | null,
): boolean {
  const duration = translation.end - translation.start;
  if (duration <= 0) return shownWith !== null;
  const japaneseIntervals: Array<[number, number]> = [
    // A provisional DOM end is not known yet: the cue lasted until it was last shown.
    ...[...(shownWith?.values() ?? [])].map(({ cue, lastSeen }): [number, number] =>
      [cue.start, cue.endConfirmed === false ? lastSeen : cue.end]),
    ...knownJapaneseCues().map((cue): [number, number] => [cue.start, cue.end]),
  ];
  const intervals = japaneseIntervals
    .map(([start, end]): [number, number] =>
      [Math.max(translation.start, start), Math.min(translation.end, end)])
    .filter(([start, end]) => start < end)
    .sort((a, b) => a[0] - b[0]);

  let covered = 0;
  let coveredUntil = translation.start;
  for (const [start, end] of intervals) {
    if (end <= coveredUntil) continue;
    covered += end - Math.max(start, coveredUntil);
    coveredUntil = end;
  }
  return covered >= duration * TRANSLATION_COUNTERPART_COVERAGE;
}

/** Require a single, well aligned pair. A translation may span several speakers. */
function alignedEnglish(japanese: SubtitleCue[], translation: SubtitleCue | null): string | null {
  const cue = japanese[0];
  if (!cue || japanese.length !== 1 || !translation) return null;
  const language = translation.translationLanguage ?? translation.language ?? "";
  if (!/^en(?:[-_]|$)/iu.test(language) ||
      !coversHalfOf(translation, cue) || !coversHalfOf(cue, translation)) return null;
  return normalizeCueText(translation.text);
}

// Only scan the rest of the track when there is a correction to confirm.
function sharedTranslation(translation: SubtitleCue, cue: SubtitleCue): boolean {
  const key = subtitleCueKey(cue);
  return knownJapaneseCues().some(other =>
    coversHalfOf(translation, other) && subtitleCueKey(other) !== key);
}

function selectTranslationCue(cues: SubtitleCue[]): SubtitleCue | null {
  const preferredLanguage = overlayOptions.secondarySubtitleLanguage;
  if (preferredLanguage === "none") return null;
  const fallbackLanguage = preferredLanguage === "fr" ? "en" : "fr";
  return (
    cues.find((cue) => cue.language === "local") ??
    cues.find((cue) =>
      new RegExp(`^${preferredLanguage}(?:[-_]|$)`, "i").test(cue.language ?? ""),
    ) ??
    cues.find((cue) =>
      new RegExp(`^${fallbackLanguage}(?:[-_]|$)`, "i").test(cue.language ?? ""),
    ) ??
    null
  );
}

// ---------------------------------------------------------------------------
// 6. Interactions: popover (click), mining, known/unknown toggling
// ---------------------------------------------------------------------------

function onOverlayClick(event: Event): void {
  const target = event.target as HTMLElement | null;
  const span = target?.closest(".subjap-token") as HTMLElement | null;
  if (!span) return;
  if (span.dataset.parenthetical === "true") return;

  const indexStr = span.dataset.index;
  if (indexStr == null) return;

  const entry = spanRegistry.get(Number(indexStr));
  if (!entry) return;

  // The word card replaces the sentence explanation: never two panels at once.
  // « Expliquer la phrase » in that card brings the explanation back from cache.
  closeSentenceExplanation(false);
  // A click pins the popover open (hover hides it automatically otherwise).
  popoverPinned = true;
  void showPopoverForToken(span, entry.token);
}

function onOverlayKeyDown(event: KeyboardEvent): void {
  if (event.key !== "Enter" && event.key !== " ") return;
  const target = event.target as HTMLElement | null;
  if (!target?.closest(".subjap-token")) return;
  event.preventDefault();
  onOverlayClick(event);
}

/**
 * Hover handler: open the popover after a short delay so a quick pass over the
 * text does not spam lookups. Re-showing for the same token is a no-op.
 */
function onOverlayMouseOver(event: MouseEvent): void {
  const target = event.target as HTMLElement | null;
  const span = target?.closest(".subjap-token") as HTMLElement | null;

  // Entering the popover itself cancels any pending hide.
  if (!span) {
    if (target?.closest("#subjap-popover")) clearHideTimer();
    return;
  }
  if (span.dataset.parenthetical === "true") return;
  // Reading the explanation: passing over the subtitle must not cover it; a click opens the word.
  // It lights the word's block in the panel instead.
  if (explainedInput) {
    const group = span.dataset.explanationGroup;
    highlightExplanationGroups(group === undefined ? null : [Number(group)]);
    return;
  }

  clearHoverTimer();
  clearHideTimer();
  hoveredToken = null;

  const indexStr = span.dataset.index;
  if (indexStr == null) return;

  const entry = spanRegistry.get(Number(indexStr));
  if (!entry) return;

  console.log("[SubJap] hover: enter token", indexStr);
  hoveredToken = { span, token: entry.token };
  hoverTimer = setTimeout(() => {
    hoverTimer = null;
    if (!hoveredToken) return;
    // Hover shows the popover in ephemeral (non-pinned) mode.
    popoverPinned = false;
    console.log("[SubJap] hover: opening popover for", hoveredToken.token.surface);
    void showPopoverForToken(hoveredToken.span, hoveredToken.token);
  }, HOVER_OPEN_DELAY_MS);
}

/**
 * Mouse-out handler: hide the popover when the pointer leaves a token (or the
 * popover) without landing on another token or on the popover itself.
 */
function onOverlayMouseOut(event: MouseEvent): void {
  const target = event.target as HTMLElement | null;
  const related = event.relatedTarget as Node | null;

  const leavingToken = target?.closest?.(".subjap-token");
  const leavingPopover = target?.closest?.("#subjap-popover");
  if (!leavingToken && !leavingPopover) return;
  if (leavingToken && explainedInput && !(related instanceof Element && related.closest(".subjap-token"))) {
    highlightExplanationGroups(null);
  }

  // Pointer moved onto another token or onto the popover: keep it open.
  if (related instanceof Element) {
    if (related.closest(".subjap-token")) return;
    if (related.closest("#subjap-popover")) return;
  }

  clearHoverTimer();
  schedulePopoverHide();
}

/**
 * Show the popover for a clicked token. Prefers the in-memory dictionary
 * (when loaded); otherwise falls back to a dict:lookup round-trip through
 * the service worker.
 */
async function showPopoverForToken(anchor: HTMLElement, token: Token): Promise<void> {
  let dictEntry: DictionaryEntry | null = null;
  let choices: ReadingChoice[] = [];
  let ranks = new Map<Token, FrequencyRanks>();
  try {
    const result = await lookupTokenReadings(
      token,
      lookupCandidates,
      async (term, options) => {
        const response = await sendMessage("dict:lookup", { lemma: term, mode: options?.mode });
        return response.entries ?? response.entry;
      },
    );
    dictEntry = result.entry;
    choices = result.choices;
    if (choices.length) ranks = await getFrequencyRanks(choices.map(c => c.token), cueRevision);
  } catch (err: unknown) {
    console.warn(`[SubJap] dict:lookup failed for "${tokenDictionaryForm(token)}":`, err);
    handleRuntimeError(err);
  }

  // The lookup is async: the cue may have been re-rendered (anchor gone) or
  // the pointer may have moved to another token while we awaited. Don't show
  // a popover anchored to a stale span.
  if (!anchor.isConnected) return;
  if (hoveredToken && hoveredToken.token !== token) return;

  const index = Number(anchor.dataset.index);
  const registered = spanRegistry.get(index);
  const span = lastRenderedCues.flatMap(cue => cue.spans).find(st => st.index === index);
  if (!registered || !span || span.token !== token) return;
  const wordState = span.wordState;
  const options = choices.map(choice => ({ ...choice, ranks: ranks.get(choice.token) }));
  const present = (element: HTMLElement, entry: DictionaryEntry | null) => {
    showPopover({
      anchor: element,
      token: span.token,
      entry,
      wordStatus: wordState?.status ?? null,
      inheritedFrom: wordState?.source === "default" ? politeFormula(span.token)?.base : undefined,
      frequencyRanks: span.frequencyRanks,
      ankiNoteCount: span.ankiNoteCount ?? 0,
      ankiYoung: wordState?.young === true,
      minedLater: minedLaterByLemma.get(tokenVocabularyKey(span.token)) === true,
      readings: span.isPending ? [] : options,
      onSelectReading: choice => {
        if (!element.isConnected || spanRegistry.get(index) !== registered) return;
        popoverPinned = true;
        chosenReadings.remember(registered.cue, choice.token);
        registered.token = choice.token;
        span.token = choice.token;
        span.frequencyRanks = choice.ranks;
        overlay?.updateCues(lastRenderedCues);
        const next = document.querySelector<HTMLElement>(
          '#subjap-overlay-container .subjap-token[data-index="' + index + '"]',
        );
        if (!next) return hidePopover();
        if (hoveredToken?.span === element) hoveredToken = { span: next, token: choice.token };
        present(next, choice.entry);
      },
    });
  };
  present(anchor, dictEntry);
  // The capture may have stopped since: correct « Miner » while it shows.
  void isMiningCaptureActive();
}

/** Key that starts the tab audio from the video, "" when none is set. */
let miningCaptureShortcut = "";
/**
 * The word whose « Miner » or « Plus tard » met a disabled capture: the
 * action resumes once the capture starts.
 */
let pendingMining: { token: Token; entry: DictionaryEntry | null; later: boolean } | null = null;

const MINING_CAPTURE_WARNING_ID = "subjap-mining-capture-warning";
/** Same as the manifest's `activate-tab-audio` suggested key. */
const SUGGESTED_TAB_AUDIO_SHORTCUT = "Alt+Shift+A";

/** Chrome writes "Alt+Shift+A"; French keyboards say « Maj ». */
function shortcutLabel(shortcut: string): string {
  return shortcut.replace(/\bShift\b/g, "Maj");
}

/** Tooltip on « Miner » while the tab audio is not captured. */
function applyMiningCaptureState(active: boolean): void {
  const shortcut = shortcutLabel(miningCaptureShortcut);
  setPopoverMiningUnready(active
    ? null
    : shortcut
      ? `Audio de l’onglet désactivé : appuie sur ${shortcut} pour pouvoir miner`
      : "Audio de l’onglet désactivé : active-le via l’icône SubJap pour pouvoir miner");
}

async function isMiningCaptureActive(): Promise<boolean> {
  try {
    const status = await sendMessage("tabCapture:status", {});
    miningCaptureShortcut = status.shortcut;
    applyMiningCaptureState(status.active);
    return status.active;
  } catch (err: unknown) {
    handleRuntimeError(err);
    return false;
  }
}

function closeMiningCaptureWarning(): void {
  const warning = document.getElementById(MINING_CAPTURE_WARNING_ID);
  if (!warning) return;
  forgetVideoSurface(warning);
  warning.remove();
}

const KEYCAP_STYLE = [
  "display:inline-block",
  "min-width:44px",
  "padding:10px 14px",
  "border:1px solid #ff624d",
  "border-bottom-width:4px",
  "border-radius:8px",
  "background:#1b1e24",
  "color:#f4f1ea",
  "font:600 24px/1 IBM Plex Sans JP,Yu Gothic UI,sans-serif",
  "text-align:center",
  "box-sizing:border-box",
].join(";");

/** The shortcut as large keycaps: the one thing to do from the warning. */
function shortcutKeycaps(shortcut: string): HTMLElement {
  const row = document.createElement("div");
  row.style.cssText = "display:flex;align-items:center;justify-content:center;gap:10px;margin:20px 0";
  shortcut.split("+").forEach((key, index) => {
    if (index > 0) {
      const plus = document.createElement("span");
      plus.style.cssText = "color:#b2b6bf;font-size:20px";
      plus.textContent = "+";
      row.append(plus);
    }
    const cap = document.createElement("kbd");
    cap.style.cssText = KEYCAP_STYLE;
    cap.textContent = key;
    row.append(cap);
  });
  return row;
}

function showMiningCaptureWarning(): void {
  closeMiningCaptureWarning();
  const shortcut = shortcutLabel(miningCaptureShortcut);
  const warning = document.createElement("div");
  warning.id = MINING_CAPTURE_WARNING_ID;
  warning.style.cssText = [
    "position:fixed",
    "inset:0",
    "z-index:2147483647",
    "display:flex",
    "align-items:center",
    "justify-content:center",
    "padding:16px",
    "box-sizing:border-box",
    "background:rgba(12,13,16,.78)",
    "font-family:IBM Plex Sans JP,Yu Gothic UI,Hiragino Kaku Gothic ProN,Meiryo,sans-serif",
  ].join(";");
  warning.innerHTML = `
    <div style="max-width:420px;padding:24px;border-radius:12px;background:#14161b;color:#f4f1ea;box-shadow:0 8px 8px rgba(0,0,0,.42)">
      <div style="font-size:17px;font-weight:600;margin-bottom:12px">Enregistrement audio désactivé</div>
      <div data-role="body" style="line-height:1.5;color:#b2b6bf"></div>
      <div style="display:flex;justify-content:flex-end;margin-top:20px">
        <button data-action="close" style="padding:9px 14px;border:1px solid #343842;border-radius:6px;background:transparent;color:#b2b6bf;font-weight:600;cursor:pointer">Fermer</button>
      </div>
    </div>
  `;
  const body = warning.querySelector<HTMLElement>('[data-role="body"]');
  if (body && shortcut) {
    const lead = document.createElement("div");
    lead.style.cssText = "color:#f4f1ea;text-align:center";
    lead.textContent = "Appuie sur";
    const after = document.createElement("div");
    after.style.cssText = "text-align:center";
    after.textContent = "pour activer « Audio de l’onglet » : le minage s’ouvrira aussitôt.";
    const fallback = document.createElement("div");
    fallback.style.cssText = "margin-top:12px;font-size:13px;text-align:center";
    fallback.textContent = "Ou via l’icône SubJap.";
    body.append(lead, shortcutKeycaps(shortcut), after, fallback);
  } else if (body) {
    const intro = document.createElement("div");
    intro.style.cssText = "text-align:center";
    intro.textContent = "Paramètre un raccourci clavier pour activer « Audio de l’onglet » depuis la vidéo : clique sur le crayon à côté de SubJap, puis appuie sur";
    const choose = document.createElement("button");
    choose.dataset.action = "shortcuts";
    choose.style.cssText = "display:block;margin:0 auto 16px;padding:9px 14px;border:0;border-radius:6px;background:#ff624d;color:#0c0d10;font-weight:600;cursor:pointer";
    choose.textContent = "Paramétrer le raccourci";
    choose.addEventListener("click", () => {
      void sendMessage("tabCapture:openShortcuts", {}).catch(handleRuntimeError);
    });
    const fallback = document.createElement("div");
    fallback.style.cssText = "font-size:13px;text-align:center";
    fallback.textContent = "Ou active-le via l’icône SubJap.";
    // The key the manifest suggests: the one the warning shows once chosen.
    body.append(intro, shortcutKeycaps(shortcutLabel(SUGGESTED_TAB_AUDIO_SHORTCUT)), choose, fallback);
  }
  warning.querySelector<HTMLButtonElement>('[data-action="close"]')?.addEventListener("click", () => {
    pendingMining = null;
    closeMiningCaptureWarning();
  });
  mountVideoSurface(warning);
}

// Back from Chrome's shortcuts page: show the key just chosen.
document.addEventListener("visibilitychange", () => {
  if (document.hidden || !document.getElementById(MINING_CAPTURE_WARNING_ID)) return;
  const before = miningCaptureShortcut;
  void isMiningCaptureActive().then((active) => {
    if (active) resumePendingMining();
    else if (miningCaptureShortcut !== before) showMiningCaptureWarning();
  });
});

/** The capture just started: finish the « Miner » click that asked for it. */
function resumePendingMining(): void {
  const pending = pendingMining;
  pendingMining = null;
  if (!pending || !document.getElementById(MINING_CAPTURE_WARNING_ID)) return;
  closeMiningCaptureWarning();
  if (pending.later) void mineLater(pending.token, pending.entry);
  else void openMiningModal(pending.token, pending.entry);
}

async function ensureMiningCaptureReady(
  token: Token,
  entry: DictionaryEntry | null,
  later = false,
): Promise<boolean> {
  if (await isMiningCaptureActive()) return true;
  pendingMining = { token, entry, later };
  // Keep the line on screen: the action resumes on it once the audio is on.
  adapter.getVideoElement()?.pause();
  showMiningCaptureWarning();
  return false;
}

/**
 * Open the mining modal for a token: shows the sentence, reading, definitions,
 * and lets the user generate audio/screenshot before pushing the card.
 */
async function openMiningModal(token: Token, entry: DictionaryEntry | null): Promise<void> {
  const video = adapter.getVideoElement();
  if (!video) return;

  // Locate the rendered cue that introduced this token (last match wins).
  const rendered = lastRenderedCues.find((rc) => rc.spans.some((st) => st.token === token));
  const targetSpan = rendered?.spans.find((st) => st.token === token);
  if (!rendered || !targetSpan) return;

  // Do not start mining without an active tab capture. The warning explains
  // how to enable it and is dismissed explicitly by the user.
  if (!(await ensureMiningCaptureReady(token, entry))) return;

  // Opening the mining flow is a user gesture. Start capture only when it is
  // actually needed, then use the gesture to unlock the audio context.
  audioCapture?.start();
  audioCapture?.resume();

  const source: EpisodeContext = adapter.getEpisodeContext() ?? {
    platform: adapter.id,
    title: document.title || "Unknown",
    language: "ja",
    url: window.location.href,
  };

  closeSentenceExplanation(false);
  miningModal?.destroy();
  miningModal = new MiningModal(video, audioCapture);
  miningModal.open({
    cue: rendered,
    targetToken: targetSpan,
    lemmaReading: dictionaryReadingForToken(targetSpan.token, entry),
    translation: miningTranslationText(rendered.cue),
    episodeContext: source,
    senses: entry?.senses.map((sense) => sense.glosses).filter((glosses) => glosses.length > 0) ?? [],
    onCreated: () => {
      // Grey at once, as for a word set aside, then confirm with Anki.
      const key = tokenVocabularyKey(targetSpan.token);
      ankiNoteCountByLemma.set(key, (ankiNoteCountByLemma.get(key) ?? 0) + 1);
      refreshWordStates();
      void syncKnownWordsFromAnki(true);
    },
  });
}

// ---------------------------------------------------------------------------
// « Plus tard »: set words aside, create their cards at the end of the episode
// ---------------------------------------------------------------------------

/** Margin kept around the line, as for a card mined at once. */
const MINE_LATER_AUDIO_MARGIN_SECONDS = 0.3;
/**
 * The offscreen buffer stamps samples when it receives them, a little after
 * they played: the tail gets more margin so the line's end is never cut.
 */
const MINE_LATER_AUDIO_TAIL_SECONDS = 0.45;
/** Time left to the offscreen document to receive the line's last samples. */
const MINE_LATER_AUDIO_SETTLE_MS = 500;
/** Gives up when the end of the line is never heard (seek away, long pause). */
const MINE_LATER_AUDIO_TIMEOUT_MS = 5 * 60_000;
/**
 * Once the whole line has been heard, how long its margins may still be
 * awaited (paused right at its end) before cutting without them.
 */
const MINE_LATER_AUDIO_MARGIN_WAIT_MS = 3_000;
/** How long a cut refused by the buffer is retried (samples still arriving). */
const MINE_LATER_AUDIO_CUT_RETRY_MS = 10_000;
/** Hole accepted before the line's start, as a cut does. */
const MINE_LATER_BUFFER_TOLERANCE_MS = 200;
const MINE_LATER_FEEDBACK_MS = 1_800;
const MINE_LATER_REMINDER_MS = 6_000;
/** Lets the video start before reminding: the Jimaku notice comes first. */
const MINE_LATER_REMINDER_DELAY_SECONDS = 3;

function currentEpisodeContext(): EpisodeContext {
  return adapter.getEpisodeContext() ?? {
    platform: adapter.id,
    title: document.title || "Unknown",
    language: "ja",
    url: window.location.href,
  };
}

/** Same video, same load: a set-aside line can then be replayed from it. */
function videoKey(video: HTMLVideoElement): string {
  return `${video.currentSrc || window.location.href}|${Math.round(video.duration || 0)}`;
}

function setMinedLater(lemma: string, minedLater: boolean): void {
  minedLaterByLemma.set(lemma, minedLater);
  refreshWordStates();
}

let mineLaterFeedback: HTMLDivElement | null = null;
let mineLaterFeedbackTimer: ReturnType<typeof setTimeout> | null = null;

/** Short confirmation under the subtitles, like the copy feedback. */
function showMineLaterFeedback(message: string, failed = false): void {
  if (!mineLaterFeedback) {
    const element = document.createElement("div");
    element.setAttribute("role", "status");
    element.setAttribute("aria-live", "polite");
    Object.assign(element.style, {
      position: "fixed",
      left: "50%",
      bottom: "28px",
      transform: "translateX(-50%)",
      zIndex: "2147483647",
      padding: "8px 14px",
      borderRadius: "999px",
      color: "#f4f1ea",
      font: "600 14px/1.2 'IBM Plex Sans JP', 'Yu Gothic UI', Meiryo, sans-serif",
      boxShadow: "0 6px 8px rgba(0, 0, 0, 0.35)",
      pointerEvents: "none",
    });
    mineLaterFeedback = element;
  }
  const element = mineLaterFeedback;
  element.textContent = message;
  element.style.background = failed ? "rgba(92, 35, 42, 0.96)" : "rgba(27, 30, 36, 0.96)";
  mountVideoSurface(element);
  if (mineLaterFeedbackTimer !== null) clearTimeout(mineLaterFeedbackTimer);
  mineLaterFeedbackTimer = setTimeout(() => {
    forgetVideoSurface(element);
    element.remove();
    mineLaterFeedbackTimer = null;
  }, MINE_LATER_FEEDBACK_MS);
}

function wordsSetAside(count: number): string {
  return `${count} mot${count > 1 ? "s" : ""} mis de côté`;
}

/**
 * Set a word aside without touching the video: the scene is captured now and
 * the line's audio is cut from the tab buffer once it has been heard.
 */
async function mineLater(token: Token, entry: DictionaryEntry | null): Promise<void> {
  const video = adapter.getVideoElement();
  if (!video) return;
  const rendered = lastRenderedCues.find((rc) => rc.spans.some((st) => st.token === token));
  const targetIndex = rendered?.spans.findIndex((st) => st.token === token) ?? -1;
  if (!rendered || targetIndex < 0) return;
  if (!(await ensureMiningCaptureReady(token, entry, true))) return;

  const lemma = tokenVocabularyKey(token);
  // Grey at once: the word cannot be set aside twice.
  setMinedLater(lemma, true);
  const cue = { ...rendered.cue };
  let screenshotDataUrl: string | undefined;
  try {
    screenshotDataUrl = await captureCleanFrame(video, await audioCapture?.getTabVideo());
  } catch (err: unknown) {
    console.warn("[SubJap] Scene capture failed for a word set aside:", err);
  }

  try {
    const { id, count } = await sendMessage("mineLater:add", {
      key: lemma,
      cue: {
        cue,
        spans: rendered.spans.map(span =>
          span.wordState?.source === "default" ? { ...span, wordState: null } : span,
        ),
      },
      targetIndex,
      lemmaReading: dictionaryReadingForToken(token, entry),
      translation: miningTranslationText(cue),
      senses: entry?.senses.map((sense) => sense.glosses).filter((glosses) => glosses.length > 0) ?? [],
      episodeContext: currentEpisodeContext(),
      videoKey: videoKey(video),
      screenshotDataUrl,
    });
    showMineLaterFeedback(`Mis de côté · ${count}`);
    void recordMineLaterAudio(id, cue, video);
  } catch (err: unknown) {
    console.warn("[SubJap] Setting a word aside failed:", err);
    handleRuntimeError(err);
    setMinedLater(lemma, false);
    showMineLaterFeedback("Impossible de mettre ce mot de côté", true);
  }
}

/**
 * The tab audio buffer only starts when the capture is activated: a line
 * already under way then (typically the first word set aside, right after
 * activating it) can never be cut from it.
 */
async function mineLaterLineStartMissed(cue: SubtitleCue, video: HTMLVideoElement): Promise<boolean> {
  const clock = playbackClock;
  if (!clock) return false;
  const heardUntil = Math.min(cue.end, video.currentTime);
  // Only just started: it is being recorded right now.
  if (heardUntil <= cue.start + 0.1) return false;
  const intervals = clock.wallIntervalsFor(cue.start, heardUntil);
  if (!intervals) return true;
  const { fromMs } = await sendMessage("tabCapture:bufferStart", {});
  return fromMs === null || fromMs > intervals[0]!.fromMs + MINE_LATER_BUFFER_TOLERANCE_MS;
}

/**
 * Store the line's audio: cut from the buffer once heard, or replayed at
 * once when the buffer started after the line did.
 */
async function recordMineLaterAudio(id: string, cue: SubtitleCue, video: HTMLVideoElement): Promise<void> {
  let missed = false;
  try {
    missed = await mineLaterLineStartMissed(cue, video);
  } catch (err: unknown) {
    console.warn("[SubJap] Tab audio buffer unavailable for a word set aside:", err);
  }
  if (missed && audioCapture) {
    console.info("[SubJap] Line started before the tab capture: replaying it for a word set aside");
    const audioDataUrl = await audioCapture.captureCue(cue, MINE_LATER_AUDIO_MARGIN_SECONDS);
    if (audioDataUrl) {
      await sendMessage("mineLater:setAudio", { id, audioDataUrl }).catch(handleRuntimeError);
      return;
    }
  }
  // The replay, even unrecorded, is now the line's latest playback in the buffer.
  await cutMineLaterAudio(id, cue);
}

/** End of a DOM-only line once it has left the screen, otherwise null. */
function observedCueEnd(cue: SubtitleCue, lastSeen: { time: number | null }): number | null {
  const key = subtitleCueKey(cue);
  const displayed = lastCues.some((candidate) => subtitleCueKey(candidate) === key);
  const time = currentVideo?.currentTime ?? 0;
  if (displayed || lastSeen.time === null) {
    if (time >= cue.start) lastSeen.time = time;
    return null;
  }
  return lastSeen.time;
}

/** Wall intervals of a video span once all of it has played and reached the buffer. */
function settledIntervals(clock: PlaybackClock, start: number, end: number): WallInterval[] | null {
  const intervals = clock.wallIntervalsFor(start, end);
  const last = intervals?.[intervals.length - 1];
  return last && last.toMs <= Date.now() - MINE_LATER_AUDIO_SETTLE_MS ? intervals : null;
}

/**
 * Cut the line from the offscreen buffer as soon as all of it has been heard.
 * The margins around it are only a comfort: a line reached with S/D/Q starts
 * exactly on its first word, so it is cut without them rather than lost.
 */
async function cutMineLaterAudio(id: string, cue: SubtitleCue): Promise<void> {
  const clock = playbackClock;
  const deadline = Date.now() + MINE_LATER_AUDIO_TIMEOUT_MS;
  const lastSeen = { time: null as number | null };
  let end: number | null = cue.endConfirmed === false ? null : cue.end;
  let heardAt: number | null = null;
  let audioDataUrl: string | null = null;
  while (clock && !audioDataUrl) {
    // Another video, or too late: one last try with what was heard.
    const live = playbackClock === clock && Date.now() < deadline;
    if (live) end ??= observedCueEnd(cue, lastSeen);
    if (end !== null && settledIntervals(clock, cue.start, end)) {
      heardAt ??= Date.now();
      const from = Math.max(0, cue.start - MINE_LATER_AUDIO_MARGIN_SECONDS);
      const to = end + MINE_LATER_AUDIO_TAIL_SECONDS;
      const spans: Array<[number, number]> = live && Date.now() - heardAt < MINE_LATER_AUDIO_MARGIN_WAIT_MS
        ? [[from, to]]
        : [[from, to], [cue.start, to], [from, end], [cue.start, end]];
      for (const [start, stop] of spans) {
        const intervals = settledIntervals(clock, start, stop);
        if (!intervals) continue;
        try {
          audioDataUrl = (await sendMessage("tabCapture:cut", { intervals })).dataUrl;
        } catch (err: unknown) {
          console.warn("[SubJap] Phrase audio cut failed for a word set aside:", err);
        }
        // Refused by the buffer: its latest samples may still be on their way.
        if (audioDataUrl) break;
      }
      if (Date.now() - heardAt > MINE_LATER_AUDIO_CUT_RETRY_MS) break;
    }
    if (!live) break;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (!audioDataUrl) console.info("[SubJap] No phrase audio for a word set aside");
  await sendMessage("mineLater:setAudio", { id, audioDataUrl }).catch(handleRuntimeError);
}

interface MineLaterReview {
  ids: string[];
  index: number;
  created: number;
  video: HTMLVideoElement;
}

let mineLaterReview: MineLaterReview | null = null;

/** Create the cards of the words set aside, one after the other. */
async function startMineLaterReview(): Promise<boolean> {
  const video = adapter.getVideoElement();
  if (!video || !ensureOverlay() || mineLaterReview) return false;
  const { ids } = await sendMessage("mineLater:list", {});
  if (ids.length === 0) return false;
  mineLaterReminder?.close();
  video.pause();
  mineLaterReview = { ids, index: 0, created: 0, video };
  await showMineLaterItem(mineLaterReview);
  return true;
}

async function showMineLaterItem(review: MineLaterReview): Promise<void> {
  while (mineLaterReview === review && review.index < review.ids.length) {
    const id = review.ids[review.index]!;
    const { item } = await sendMessage("mineLater:get", { id });
    if (mineLaterReview !== review) return;
    const targetToken = item?.cue.spans[item.targetIndex];
    if (!item || !targetToken) {
      review.index += 1;
      continue;
    }
    if (!miningModal) miningModal = new MiningModal(review.video, audioCapture);
    const sameVideo = item.videoKey === videoKey(review.video);
    miningModal.open({
      cue: item.cue,
      targetToken,
      lemmaReading: item.lemmaReading,
      translation: item.translation,
      episodeContext: item.episodeContext,
      senses: item.senses,
      media: {
        screenshotDataUrl: item.screenshotDataUrl,
        phraseAudioDataUrl: item.audioDataUrl,
        canRecapture: sameVideo,
      },
      batch: {
        position: review.index + 1,
        total: review.ids.length,
        onCreated: () => {
          review.created += 1;
          // The word stays grey: it is in Anki now.
          void sendMessage("mineLater:remove", { id }).catch(handleRuntimeError);
          advanceMineLaterReview(review);
        },
        onSkip: () => advanceMineLaterReview(review),
        onDelete: () => {
          void sendMessage("mineLater:remove", { id }).catch(handleRuntimeError);
          setMinedLater(item.key, false);
          advanceMineLaterReview(review);
        },
        onClose: () => endMineLaterReview(review),
      },
    });
    return;
  }
  endMineLaterReview(review);
}

function advanceMineLaterReview(review: MineLaterReview): void {
  if (mineLaterReview !== review) return;
  review.index += 1;
  void showMineLaterItem(review).catch((err: unknown) => {
    console.warn("[SubJap] Words set aside unavailable:", err);
    handleRuntimeError(err);
    endMineLaterReview(review);
  });
}

function endMineLaterReview(review: MineLaterReview): void {
  if (mineLaterReview !== review) return;
  mineLaterReview = null;
  miningModal?.close();
  if (review.created > 0) {
    showMineLaterFeedback(`${review.created} carte${review.created > 1 ? "s" : ""} créée${review.created > 1 ? "s" : ""}`);
    // Anki now holds these words: refresh their colour from it.
    void syncKnownWordsFromAnki(true);
  }
}

let mineLaterReminderTimer: number | null = null;
let mineLaterReminder: VideoNotice | null = null;
/** Videos already reminded of, so the reminder appears once per video. */
const mineLaterReminded = new Set<string>();

/** Once per video, shortly after it starts: offer the cards still waiting. */
function checkMineLaterReminder(): void {
  const video = adapter.getVideoElement();
  if (!video || !overlay || video.paused || video.currentTime < MINE_LATER_REMINDER_DELAY_SECONDS) return;
  if (mineLaterReview || document.getElementById("subjap-mining-modal")?.style.display === "flex") return;
  const key = videoKey(video);
  if (mineLaterReminded.has(key)) return;
  // Another notice (Jimaku) speaks first; remind once it is gone.
  if (document.getElementById("subjap-video-notice")) return;
  mineLaterReminded.add(key);
  void sendMessage("mineLater:list", {}).then(({ ids }) => {
    if (ids.length === 0 || !enabled || adapter.getVideoElement() !== video) return;
    if (document.getElementById("subjap-video-notice")) return;
    const notice = new VideoNotice(video, {
      text: wordsSetAside(ids.length),
      autoHideMs: MINE_LATER_REMINDER_MS,
      singleLine: true,
      actions: [{
        label: "Créer les cartes",
        primary: true,
        onClick: () => {
          notice.close();
          void startMineLaterReview().catch(handleRuntimeError);
        },
      }],
      onClose: () => {
        if (mineLaterReminder === notice) mineLaterReminder = null;
      },
    });
    mineLaterReminder = notice;
    notice.show();
  }, handleRuntimeError);
}

// The popup's button: only the frame playing the SubJap video answers.
chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  if ((message as { type?: unknown } | null)?.type !== "mineLater:review" || !enabled || !overlay) return;
  void startMineLaterReview().then(
    (started) => sendResponse({ started }),
    (err: unknown) => {
      handleRuntimeError(err);
      sendResponse({ started: false });
    },
  );
  return true;
});

/**
 * Translation of a mined Japanese line. Tracks split lines independently, so
 * one Japanese cue may carry several translation cues: keep those lying mostly
 * within it, plus the one on screen, joined in time order.
 */
function miningTranslationText(japanese: SubtitleCue): string {
  const shown = selectTranslationCue(lastCues);
  // A provisional DOM end does not delimit the line yet.
  const within = japanese.endConfirmed === false
    ? []
    : (adapter.getTranslationCuesIn?.(japanese.start, japanese.end) ?? []).filter((cue) => {
        const duration = cue.end - cue.start;
        const overlap = Math.min(cue.end, japanese.end) - Math.max(cue.start, japanese.start);
        return duration > 0 && overlap >= duration * TRANSLATION_COUNTERPART_COVERAGE;
      });
  // The shown cue may come from another source (DOM) than the timeline.
  const shownKey = shown ? subtitleCueKey(shown) : null;
  const shownText = shown ? compactSubtitleText(shown.text) : "";
  const parts = shown && !within.some((cue) =>
      subtitleCueKey(cue) === shownKey || compactSubtitleText(cue.text) === shownText)
    ? [...within, shown].sort((a, b) => a.start - b.start)
    : within;
  return parts.map((cue) => normalizeCueText(cue.text)).filter(Boolean).join(" ");
}

function onToggleKnown(lemma: string, currentStatus: WordStatus | null, token: Token): void {
  if (currentStatus === "known") {
    unsetWordState(lemma, "known", token);
    return;
  }
  const knownBaseReading = honorificBaseReading(lemma, tokenDictionaryReading(token));
  setWordState({
    key: lemma,
    status: "known",
    source: "manual",
    knownAt: Date.now(),
    ...(knownBaseReading ? { knownBaseReading } : {}),
  });
}

function onToggleIgnored(lemma: string, currentStatus: WordStatus | null, token: Token): void {
  if (currentStatus === "ignored") {
    unsetWordState(lemma, "ignored", token);
    return;
  }
  setWordState({
    key: lemma, status: "ignored", source: "manual",
    knownBaseReading: honorificBaseReading(lemma, tokenDictionaryReading(token)),
  });
}

/** Re-render immediately; the known count is refreshed once the write settles. */
function refreshWordStates(): void {
  lastSignature = "";
  enqueueCues(lastCues);
}

function setWordState(next: WordState): void {
  void sendMessage("word:set", next)
    .catch((err) => {
      console.warn(`[SubJap] word:set failed for "${next.key}":`, err);
      handleRuntimeError(err);
    })
    .finally(() => {
      knownWordCountPromise = null;
      refreshWordStates();
    });

  if (formulaStates.has(next.key)) formulaStates.set(next.key, next);
  wordStateByLemma.set(next.key, next);
  refreshWordStates();
}

/**
 * Withdraw a manual Known/Ignore decision: the word then follows Anki and the
 * default-ignored rule again, so learning it later in Anki still counts.
 */
function unsetWordState(lemma: string, status: WordStatus, token: Token): void {
  const rendered = lastRenderedCues.flatMap(cue => cue.spans).find(span => span.token === token);
  if (rendered?.wordState?.source === "default" && politeFormula(token)) {
    setWordState({ key: lemma, status: "unknown", source: "manual" });
    return;
  }
  const defaultStatus = effectiveWordState(
    token,
    null,
    (ankiNoteCountByLemma.get(lemma) ?? 0) + (minedLaterByLemma.get(lemma) ? 1 : 0),
    wordStateByLemma,
  )?.status;

  void sendMessage("word:unset", {
    key: lemma,
    aliases: [...(queriedAliasesByLemma.get(lemma) ?? [])],
    status,
    defaultStatus,
  })
    .then(({ state }) => {
      formulaStates.clear();
      wordStateByLemma.set(lemma, state);
    })
    .catch((err) => {
      console.warn(`[SubJap] word:unset failed for "${lemma}":`, err);
      handleRuntimeError(err);
    })
    .finally(() => {
      knownWordCountPromise = null;
      refreshWordStates();
    });

  // Shown as unknown until the worker resolves what Anki says about the word.
  formulaStates.clear();
  wordStateByLemma.set(lemma, { key: lemma, status: "unknown", source: "manual" });
  refreshWordStates();
}

// ---------------------------------------------------------------------------
// « Expliquer la phrase »
// ---------------------------------------------------------------------------

let explanationPanel: ExplanationPanel | null = null;
/** Subtitle the open panel explains; null once it is closed. */
let explainedInput: SentenceExplanationInput | null = null;
/** Answer on screen: its blocks are underlined in the subtitle. */
let shownExplanation: SentenceExplanation | null = null;
/** Word whose card opened the panel, for « ← Retour au mot »; null when opened with T. */
let explanationOrigin: Token | null = null;
/** « Expliquer le mot » in the panel: the word asked about; null for the sentence. */
let explainedWord: { input: WordExplanationInput; token: Token } | null = null;
/** Characters of the subtitle the shown word explanation is about, underlined. */
let shownConstruction: string | null = null;
/** Invalidates an answer arriving after the panel was closed or reopened. */
let explanationRequest = 0;
/** Video SubJap paused for the explanation: closing the panel resumes it. */
let explanationPausedVideo: HTMLVideoElement | null = null;
let explanationWatchedVideo: HTMLVideoElement | null = null;

const GROUP_CLASSES = ["subjap-token--grouped", "subjap-token--group-end", "subjap-token--group-active"];

/**
 * Underline each block of the shown explanation under its subtitle words. A
 * word belongs to the block where its first character falls; words the AI
 * left out (punctuation, a block it rephrased) stay plain.
 */
function markExplanationGroups(): void {
  const container = document.getElementById("subjap-overlay-container");
  if (!container) return;
  const spans = Array.from(container.querySelectorAll<HTMLElement>(".subjap-cue-line .subjap-token[data-index]"));
  container.classList.remove("subjap-overlay--group-focus");
  for (const span of spans) {
    span.classList.remove(...GROUP_CLASSES);
    delete span.dataset.explanationGroup;
  }
  const blockTexts = shownExplanation
    ? explanationBlocks(shownExplanation).map((chunk) => chunk.text)
    : shownConstruction
      ? [shownConstruction]
      : null;
  if (!blockTexts) return;

  // A word cut by a line break has several spans with one index: count it once.
  const words: Array<{ spans: HTMLElement[]; start: number; end: number }> = [];
  let text = "";
  for (const span of spans) {
    const last = words[words.length - 1];
    if (last && last.spans[0]?.dataset.index === span.dataset.index) {
      last.spans.push(span);
      continue;
    }
    const characters = comparableExplanationText(span.dataset.surface ?? "");
    words.push({ spans: [span], start: text.length, end: text.length + characters.length });
    text += characters;
  }

  const blocks: Array<{ group: number; start: number; end: number }> = [];
  let cursor = 0;
  blockTexts.forEach((blockText, group) => {
    const characters = comparableExplanationText(blockText);
    const at = characters ? text.indexOf(characters, cursor) : -1;
    if (at < 0) return;
    blocks.push({ group, start: at, end: at + characters.length });
    cursor = at + characters.length;
  });

  const grouped = words
    .filter((word) => word.end > word.start)
    .map((word) => ({
      word,
      group: blocks.find((block) => word.start >= block.start && word.start < block.end)?.group,
    }))
    .filter((entry): entry is { word: (typeof words)[number]; group: number } => entry.group !== undefined);
  grouped.forEach(({ word, group }, index) => {
    for (const span of word.spans) {
      span.classList.add("subjap-token--grouped");
      span.dataset.explanationGroup = String(group);
    }
    if (grouped[index + 1]?.group !== group) word.spans[word.spans.length - 1]?.classList.add("subjap-token--group-end");
  });
}

/** Light blocks (a whole clause, or one 文節) in the subtitle and in the panel; null clears both. */
function highlightExplanationGroups(groups: number[] | null): void {
  // The word explained stays lit: it is what the panel talks about.
  if (explainedWord && shownConstruction) groups = [0];
  const lit = new Set((groups ?? []).map(String));
  document
    .querySelectorAll<HTMLElement>("#subjap-overlay-container .subjap-token--grouped")
    .forEach((span) => {
      span.classList.toggle("subjap-token--group-active", lit.has(span.dataset.explanationGroup ?? ""));
    });
  // Dim the rest of the subtitle only when the hovered word belongs to a block.
  const focused =
    lit.size > 0 && document.querySelector("#subjap-overlay-container .subjap-token--group-active") !== null;
  document.getElementById("subjap-overlay-container")?.classList.toggle("subjap-overlay--group-focus", focused);
  explanationPanel?.highlightGroups(groups);
}

function onExplanationVideoPlay(): void {
  // Playback resumed by the learner: the panel stays while its subtitle is on
  // screen (handleCues closes it on the next one), and closing it must not
  // restart a video they may have paused again themselves.
  explanationPausedVideo = null;
}

function displayedJapaneseCues(): SubtitleCue[] {
  const rendered = lastRenderedCues.map((entry) => entry.cue);
  return rendered.length > 0 ? rendered : lastCues.filter((cue) => isJapaneseTrack(cue.language));
}

/** The displayed subtitle, with its neighbours as context for the AI. */
function sentenceExplanationInput(): SentenceExplanationInput | null {
  const cues = displayedJapaneseCues();
  const sentence = subtitleTextForClipboard(cues);
  if (!sentence) return null;
  const shown = new Set(cues.map(subtitleCueKey));
  const firstStart = Math.min(...cues.map((cue) => cue.start));
  const lastStart = Math.max(...cues.map((cue) => cue.start));
  let previous: SubtitleCue | null = null;
  let next: SubtitleCue | null = null;
  for (const cue of adapter.getNavigationCues?.() ?? []) {
    if (shown.has(subtitleCueKey(cue)) || !normalizeCueText(cue.text)) continue;
    if (cue.start < firstStart && (!previous || cue.start > previous.start)) previous = cue;
    if (cue.start > lastStart && (!next || cue.start < next.start)) next = cue;
  }
  // The word card's readings: the AI must not pick another reading of the same kanji.
  const readings = lastRenderedCues
    .flatMap((entry) => entry.spans)
    .filter(({ token }) => /\p{Script=Han}/u.test(token.surface) && token.reading)
    .map(({ token }) => `${token.surface}（${toHiragana(token.reading)}）`);
  return {
    sentence,
    previous: previous ? subtitleTextForClipboard([previous]) : "",
    next: next ? subtitleTextForClipboard([next]) : "",
    readings: [...new Set(readings)].join(" "),
    tokens: lastRenderedCues.flatMap((entry) =>
      entry.spans.map(({ token }) => ({
        surface: token.surface,
        partOfSpeech: token.partOfSpeech,
        partOfSpeechDetails: token.partOfSpeechDetails,
        lemma: token.lemma,
      })),
    ),
  };
}

async function runSentenceExplanation(input: SentenceExplanationInput, force = false): Promise<void> {
  const panel = explanationPanel;
  if (!panel) return;
  const request = ++explanationRequest;
  panel.showLoading();
  try {
    const explanation = await explainSentence(input, { force });
    if (request !== explanationRequest) return;
    panel.showExplanation(explanation);
    shownExplanation = explanation;
    markExplanationGroups();
  } catch (err) {
    if (request !== explanationRequest) return;
    console.warn("[SubJap] Sentence explanation failed:", err);
    handleRuntimeError(err);
    panel.showError(err instanceof Error ? err.message : String(err));
  }
}

/** Close the panel and reopen, pinned, the word card it was opened from. */
function returnToExplainedWord(): void {
  const token = explanationOrigin;
  closeSentenceExplanation(false);
  if (!token) return;
  const index = [...spanRegistry].find(([, entry]) => entry.token === token)?.[0];
  const span =
    index === undefined
      ? null
      : document.querySelector<HTMLElement>(`#subjap-overlay-container .subjap-token[data-index="${index}"]`);
  if (!span) return;
  popoverPinned = true;
  hoveredToken = null;
  void showPopoverForToken(span, token);
}

function ensureExplanationPanel(): ExplanationPanel {
  explanationPanel ??= new ExplanationPanel({
    onClose: () => closeSentenceExplanation(true),
    onRetry: () => {
      if (explainedWord) void runWordExplanation(explainedWord.input, true);
      else if (explainedInput) void runSentenceExplanation(explainedInput, true);
    },
    onBack: returnToExplainedWord,
    onHoverGroups: highlightExplanationGroups,
  });
  return explanationPanel;
}

/** Keep the line on screen while the panel is read; closing it resumes the video. */
function pauseForExplanation(): void {
  const video = adapter.getVideoElement();
  if (!video) return;
  if (!video.paused) {
    explanationPausedVideo = video;
    video.pause();
  }
  if (explanationWatchedVideo === video) return;
  explanationWatchedVideo?.removeEventListener("play", onExplanationVideoPlay);
  explanationWatchedVideo = video;
  video.addEventListener("play", onExplanationVideoPlay);
}

function openSentenceExplanation(origin: Token | null = null): void {
  if (!AI_CONFIGURED) return;
  const input = sentenceExplanationInput();
  if (!input) return;
  popoverPinned = false;
  hidePopover();
  const panel = ensureExplanationPanel();
  explainedWord = null;
  shownConstruction = null;
  explainedInput = input;
  explanationOrigin = origin;
  panel.setBackVisible(origin !== null);
  panel.setHint("T", origin ? { key: "E", label: "Expliquer le mot" } : null);
  pauseForExplanation();
  void runSentenceExplanation(input);
}

/** Close the panel; `resume` restarts the video when the explanation paused it. */
function closeSentenceExplanation(resume: boolean): void {
  if (!explainedInput) return;
  explainedInput = null;
  explainedWord = null;
  shownConstruction = null;
  explanationOrigin = null;
  shownExplanation = null;
  highlightExplanationGroups(null);
  markExplanationGroups();
  explanationRequest++;
  explanationPanel?.hide();
  explanationWatchedVideo?.removeEventListener("play", onExplanationVideoPlay);
  explanationWatchedVideo = null;
  const paused = explanationPausedVideo;
  explanationPausedVideo = null;
  if (resume && paused?.isConnected && paused.paused) void paused.play().catch(() => undefined);
}

/** T: the sentence explanation, opened or closed; from a word's explanation, the sentence's. */
function toggleSentenceExplanation(): void {
  if (explainedWord) openSentenceExplanation(explanationOrigin);
  else if (explainedInput) closeSentenceExplanation(true);
  else openSentenceExplanation();
}

// ---------------------------------------------------------------------------
// « Expliquer le mot »
// ---------------------------------------------------------------------------

/** The word in its displayed subtitle, with the same context as « Expliquer la phrase ». */
function wordExplanationInput(token: Token): WordExplanationInput | null {
  const context = sentenceExplanationInput();
  if (!context) return null;
  const word = token.surface.replace(/\n/gu, "");
  const dictionaryForm = tokenDictionaryForm(token);
  return {
    word,
    dictionaryForm: dictionaryForm === word ? "" : dictionaryForm,
    sentence: context.sentence,
    previous: context.previous,
    next: context.next,
    readings: context.readings,
  };
}

/** The word's explanation in the panel above the subtitle, in place of its card. */
function openWordExplanation(token: Token): void {
  if (!AI_CONFIGURED) return;
  const context = sentenceExplanationInput();
  const input = wordExplanationInput(token);
  if (!context || !input) return;
  popoverPinned = false;
  hidePopover();
  const panel = ensureExplanationPanel();
  shownExplanation = null;
  shownConstruction = null;
  markExplanationGroups();
  explainedInput = context;
  explainedWord = { input, token };
  explanationOrigin = token;
  panel.setBackVisible(true);
  panel.setHint("E", { key: "T", label: "Expliquer la phrase" });
  pauseForExplanation();
  void runWordExplanation(input);
}

async function runWordExplanation(input: WordExplanationInput, force = false): Promise<void> {
  const panel = explanationPanel;
  if (!panel) return;
  const request = ++explanationRequest;
  panel.showLoading();
  try {
    const explanation = await explainWord(input, { force });
    if (request !== explanationRequest) return;
    panel.showWordExplanation(explanation);
    shownConstruction = explanation.construction;
    markExplanationGroups();
    highlightExplanationGroups([0]);
  } catch (err) {
    if (request !== explanationRequest) return;
    console.warn("[SubJap] Word explanation failed:", err);
    handleRuntimeError(err);
    panel.showError(err instanceof Error ? err.message : String(err));
  }
}

/** E: explain the word of the card on screen, or of the panel; again closes it. */
function onWordExplanationKey(): void {
  if (explainedWord) closeSentenceExplanation(true);
  else if (explainedInput && explanationOrigin) openWordExplanation(explanationOrigin);
  else explainPopoverWord();
}

// ---------------------------------------------------------------------------
// 7. Boot
// ---------------------------------------------------------------------------

let removeShortcuts: (() => void) | null = null;
let ankiSyncTimer: number | null = null;

function installShortcuts(): () => void {
  const removePlaybackShortcuts = installPlaybackShortcuts(
    document,
    adapter,
    cueNavigator,
    () => hiddenSentenceAutoPause.isHolding(),
  );
  const removeSubtitleCopyShortcut = installSubtitleCopyShortcut(document, {
    getText: () => {
      const renderedCues = lastRenderedCues.map((rendered) => rendered.cue);
      return subtitleTextForClipboard(
        renderedCues.length > 0
          ? renderedCues
          : lastCues.filter((cue) => isJapaneseTrack(cue.language)),
      );
    },
  });
  const removeSecondarySubtitleRevealShortcut = installSecondarySubtitleRevealShortcut(
    document,
    () => overlay?.revealHiddenSubtitle(),
    () => adapter.getVideoElement() !== null,
  );
  const removeSentenceExplanationShortcut = AI_CONFIGURED
    ? installSentenceExplanationShortcut(
        document,
        toggleSentenceExplanation,
        () => adapter.getVideoElement() !== null && !miningModal?.opened,
      )
    : () => undefined;
  const removeWordExplanationShortcut = AI_CONFIGURED
    ? installWordExplanationShortcut(
        document,
        onWordExplanationKey,
        () =>
          !miningModal?.opened &&
          (visiblePopoverToken() !== null || explainedWord !== null || (explainedInput !== null && explanationOrigin !== null)),
      )
    : () => undefined;
  const closeExplanationOnEscape = (event: KeyboardEvent): void => {
    if (event.key === "Escape" && explainedInput) closeSentenceExplanation(true);
  };
  document.addEventListener("keydown", closeExplanationOnEscape, true);
  return () => {
    removePlaybackShortcuts();
    removeSubtitleCopyShortcut();
    removeSecondarySubtitleRevealShortcut();
    removeSentenceExplanationShortcut();
    removeWordExplanationShortcut();
    document.removeEventListener("keydown", closeExplanationOnEscape, true);
  };
}

// ---------------------------------------------------------------------------
// Missing Japanese subtitles
// ---------------------------------------------------------------------------

const MISSING_JAPANESE_NOTICE_MS = 6_000;
let missingJapaneseTimer: number | null = null;
let missingJapaneseNotice: VideoNotice | null = null;
/** The notice reports missing subtitles: it goes away once some appear. */
let missingJapaneseNoticeReportsMissing = false;
/** The "installed from Jimaku" notice, kept when the file is then aligned. */
let jimakuInstalledActions: { videoId: string; actions: VideoNoticeAction[]; hint: string } | null = null;
/** Videos already handled, so the notice appears once per video. */
const missingJapaneseNotified = new Set<string>();

/**
 * Anime players, and Netflix titles whose original language is Japanese:
 * elsewhere a video without Japanese is usually not Japanese.
 */
function checkMissingJapanese(): void {
  const status = adapter.getJapaneseSubtitleStatus?.();
  const video = adapter.getVideoElement();
  const japaneseVideo = status?.player === "artplayer" || status?.player === "vidstack" ||
    (status?.player === "netflix" && status.originalLanguage === "ja");
  if (!status || !japaneseVideo || status.availability !== "missing" || !video) {
    if (status?.availability === "available" && missingJapaneseNoticeReportsMissing) {
      missingJapaneseNotice?.close();
    }
    return;
  }
  const key = status.videoId ?? video.currentSrc;
  if (!key || missingJapaneseNotified.has(key)) return;
  missingJapaneseNotified.add(key);
  void handleMissingJapanese(video, status.videoId);
}

/** Install from Jimaku when a key is set, unless the user removed its file before. */
async function handleMissingJapanese(video: HTMLVideoElement, videoId: string | null): Promise<void> {
  const [apiKey, declined] = videoId
    ? await Promise.all([getJimakuApiKey(), isJimakuDeclined(videoId)]).catch(() => ["", false] as const)
    : ["", true] as const;
  if (!enabled || adapter.getVideoElement() !== video) return;
  const notice = openMissingJapaneseNotice(video);
  if (!videoId || !apiKey || declined) {
    showMissingJapanese(notice, videoId, {
      offerSetup: !apiKey && !declined,
      offerInstall: !!apiKey && declined,
    });
    return;
  }
  void installFromJimaku(notice, videoId);
}

function openMissingJapaneseNotice(video: HTMLVideoElement): VideoNotice {
  missingJapaneseNotice?.close();
  jimakuInstalledActions = null;
  const notice = new VideoNotice(video, {
    text: "",
    actions: [],
    autoHideMs: null,
    onClose: () => {
      if (missingJapaneseNotice !== notice) return;
      missingJapaneseNotice = null;
      missingJapaneseNoticeReportsMissing = false;
      jimakuInstalledActions = null;
    },
  });
  missingJapaneseNotice = notice;
  notice.show();
  return notice;
}

function showMissingJapanese(
  notice: VideoNotice,
  videoId: string | null,
  {
    text = "Pas de sous-titres japonais pour cette vidéo.",
    offerSetup = false,
    /** The user removed this video's Jimaku file before: offer it again. */
    offerInstall = false,
  } = {},
): void {
  missingJapaneseNoticeReportsMissing = missingJapaneseNotice === notice;
  notice.update({
    text,
    autoHideMs: MISSING_JAPANESE_NOTICE_MS,
    actions: [
      ...(offerSetup ? [{ label: "Installer automatiquement", primary: true, onClick: openJimakuSettings }] : []),
      ...(offerInstall && videoId
        ? [{ label: "Installer depuis Jimaku", primary: true, onClick: () => reinstallFromJimaku(notice, videoId) }]
        : []),
      { label: "Chercher sur Jimaku", primary: !offerSetup && !offerInstall, onClick: () => searchJimaku(notice) },
      ...(videoId ? [{ label: "Importer", onClick: () => importSubtitleFile(videoId, notice, "primary") }] : []),
    ],
  });
}

function openJimakuSettings(): void {
  void sendMessage("options:open", { section: "jimaku" }).catch(handleRuntimeError);
}

async function installFromJimaku(notice: VideoNotice, videoId: string): Promise<void> {
  if (missingJapaneseNotice === notice) missingJapaneseNoticeReportsMissing = false;
  notice.update({
    text: "Recherche des sous-titres japonais sur Jimaku…",
    actions: [],
    autoHideMs: null,
  });
  let result: JimakuInstallResult;
  try {
    result = await sendMessage("jimaku:install", { videoId });
  } catch (err: unknown) {
    handleRuntimeError(err);
    result = { status: "error", message: "Jimaku injoignable." };
  }
  switch (result.status) {
    case "installed": {
      const actions = [{ label: "Désinstaller", onClick: () => void removeJimakuFile(notice, videoId) }];
      // Picking another file is left to the popup: by the time a file proves wrong, the notice is gone.
      const hint = result.choices.length > 1 ? "\nAutres fichiers au choix via l’icône SubJap." : "";
      jimakuInstalledActions = { videoId, actions, hint };
      notice.update({
        text: `Sous-titres japonais installés depuis Jimaku.${hint}`,
        autoHideMs: MISSING_JAPANESE_NOTICE_MS,
        actions,
      });
      return;
    }
    case "no-key":
      showMissingJapanese(notice, videoId, { offerSetup: true });
      return;
    case "bad-key":
      missingJapaneseNoticeReportsMissing = missingJapaneseNotice === notice;
      notice.update({
        text: "Clé Jimaku refusée.",
        autoHideMs: MISSING_JAPANESE_NOTICE_MS,
        actions: [
          { label: "Vérifier la clé", primary: true, onClick: openJimakuSettings },
          { label: "Chercher sur Jimaku", onClick: () => searchJimaku(notice) },
          { label: "Importer", onClick: () => importSubtitleFile(videoId, notice, "primary") },
        ],
      });
      return;
    case "not-found":
      showMissingJapanese(notice, videoId, { text: "Introuvable sur Jimaku pour cet épisode." });
      return;
    case "error":
      showMissingJapanese(notice, videoId, { text: result.message });
  }
}

function reinstallFromJimaku(notice: VideoNotice, videoId: string): void {
  void undeclineJimaku(videoId).then(() => installFromJimaku(notice, videoId), (err: unknown) => {
    handleRuntimeError(err);
    notice.setText("Installation impossible. Réessayez via l’icône SubJap.");
  });
}

/** Removed for good: the next visit of this video does not install it again. */
async function removeJimakuFile(notice: VideoNotice, videoId: string): Promise<void> {
  try {
    await Promise.all([removeLocalSubtitle(videoId, "primary"), declineJimaku(videoId)]);
    showMissingJapanese(notice, videoId, { text: "Sous-titres Jimaku désinstallés pour cette vidéo." });
  } catch (err: unknown) {
    handleRuntimeError(err);
    notice.setText("Désinstallation impossible. Supprimez la piste via l’icône SubJap.");
  }
}

// ---------------------------------------------------------------------------
// Missing translation (Netflix)
// ---------------------------------------------------------------------------

let missingTranslationNotice: VideoNotice | null = null;
/** The notice reports a missing translation: it goes away once one appears. */
let missingTranslationNoticeReportsMissing = false;
/** The "installed from OpenSubtitles" notice, kept when the file is then aligned. */
let translationInstalledActions: {
  videoId: string;
  actions: VideoNoticeAction[];
  hint: string;
  language: TranslationLanguage;
} | null = null;
/** Videos already handled, so the notice appears once per video. */
const missingTranslationNotified = new Set<string>();

/**
 * Japanese titles without a French or English translation: install one from
 * OpenSubtitles. Elsewhere a missing translation is none of SubJap's business.
 */
function checkMissingTranslation(): void {
  const status = adapter.getTranslationSubtitleStatus?.();
  const video = adapter.getVideoElement();
  if (!status || status.availability !== "missing" || status.originalLanguage !== "ja" ||
    !status.videoId || !video) {
    if (status?.availability === "available" && missingTranslationNoticeReportsMissing) {
      missingTranslationNotice?.close();
    }
    return;
  }
  if (missingTranslationNotified.has(status.videoId)) return;
  // One notice at a time: the Japanese subtitles speak first.
  if (document.getElementById("subjap-video-notice")) return;
  missingTranslationNotified.add(status.videoId);
  void handleMissingTranslation(video, status.videoId);
}

/** Install from OpenSubtitles when a key is set, unless the user removed its file before. */
async function handleMissingTranslation(video: HTMLVideoElement, videoId: string): Promise<void> {
  const [apiKey, declined] = await Promise.all([getOpenSubtitlesApiKey(), isOpenSubtitlesDeclined(videoId)])
    .catch(() => ["", false] as const);
  if (!enabled || adapter.getVideoElement() !== video) return;
  const notice = openMissingTranslationNotice(video);
  if (!apiKey || declined) {
    showMissingTranslation(notice, videoId, { offerSetup: !apiKey && !declined, offerInstall: !!apiKey && declined });
    return;
  }
  void installTranslation(notice, videoId);
}

function openMissingTranslationNotice(video: HTMLVideoElement): VideoNotice {
  missingTranslationNotice?.close();
  translationInstalledActions = null;
  const notice = new VideoNotice(video, {
    text: "",
    actions: [],
    autoHideMs: null,
    onClose: () => {
      if (missingTranslationNotice !== notice) return;
      missingTranslationNotice = null;
      missingTranslationNoticeReportsMissing = false;
      translationInstalledActions = null;
    },
  });
  missingTranslationNotice = notice;
  notice.show();
  return notice;
}

function showMissingTranslation(
  notice: VideoNotice,
  videoId: string,
  {
    text = "Pas de traduction française ni anglaise pour cette vidéo.",
    offerSetup = false,
    /** The user removed this video's OpenSubtitles file before: offer it again. */
    offerInstall = false,
  } = {},
): void {
  missingTranslationNoticeReportsMissing = missingTranslationNotice === notice;
  notice.update({
    text,
    autoHideMs: MISSING_JAPANESE_NOTICE_MS,
    actions: [
      ...(offerSetup
        ? [{ label: "Installer automatiquement", primary: true, onClick: openOpenSubtitlesSettings }]
        : []),
      ...(offerInstall
        ? [{ label: "Installer depuis OpenSubtitles", primary: true, onClick: () => reinstallTranslation(notice, videoId) }]
        : []),
      {
        label: "Importer",
        primary: !offerSetup && !offerInstall,
        onClick: () => importSubtitleFile(videoId, notice, "secondary"),
      },
    ],
  });
}

function openOpenSubtitlesSettings(): void {
  void sendMessage("options:open", { section: "opensubtitles" }).catch(handleRuntimeError);
}

async function installTranslation(notice: VideoNotice, videoId: string): Promise<void> {
  if (missingTranslationNotice === notice) missingTranslationNoticeReportsMissing = false;
  notice.update({
    text: "Recherche d’une traduction sur OpenSubtitles…",
    actions: [],
    autoHideMs: null,
  });
  let result: OpenSubtitlesInstallResult;
  try {
    result = await sendMessage("opensubtitles:install", { videoId });
  } catch (err: unknown) {
    handleRuntimeError(err);
    result = { status: "error", message: "OpenSubtitles injoignable." };
  }
  switch (result.status) {
    case "installed": {
      const actions = [{ label: "Désinstaller", onClick: () => void removeTranslationFile(notice, videoId) }];
      // Picking another file is left to the popup: each one is a download.
      const hint = result.choices.length > 1 ? "\nAutres fichiers au choix via l’icône SubJap." : "";
      translationInstalledActions = { videoId, actions, hint, language: result.language };
      notice.update({
        text: `Traduction ${translationLanguageName(result.language)} installée depuis OpenSubtitles.${hint}`,
        autoHideMs: MISSING_JAPANESE_NOTICE_MS,
        actions,
      });
      return;
    }
    case "no-key":
      showMissingTranslation(notice, videoId, { offerSetup: true });
      return;
    case "bad-key":
      missingTranslationNoticeReportsMissing = missingTranslationNotice === notice;
      notice.update({
        text: "Clé OpenSubtitles refusée.",
        autoHideMs: MISSING_JAPANESE_NOTICE_MS,
        actions: [
          { label: "Vérifier la clé", primary: true, onClick: openOpenSubtitlesSettings },
          { label: "Importer", onClick: () => importSubtitleFile(videoId, notice, "secondary") },
        ],
      });
      return;
    case "not-found":
      showMissingTranslation(notice, videoId, { text: "Introuvable sur OpenSubtitles pour cet épisode." });
      return;
    case "quota":
    case "error":
      showMissingTranslation(notice, videoId, { text: result.message });
  }
}

function reinstallTranslation(notice: VideoNotice, videoId: string): void {
  void undeclineOpenSubtitles(videoId).then(() => installTranslation(notice, videoId), (err: unknown) => {
    handleRuntimeError(err);
    notice.setText("Installation impossible. Réessayez via l’icône SubJap.");
  });
}

/** Removed for good: the next visit of this video does not install it again. */
async function removeTranslationFile(notice: VideoNotice, videoId: string): Promise<void> {
  try {
    await Promise.all([removeLocalSubtitle(videoId, "secondary"), declineOpenSubtitles(videoId)]);
    showMissingTranslation(notice, videoId, { text: "Traduction OpenSubtitles désinstallée pour cette vidéo." });
  } catch (err: unknown) {
    handleRuntimeError(err);
    notice.setText("Désinstallation impossible. Supprimez la piste via l’icône SubJap.");
  }
}

/** The OpenSubtitles file was aligned on the Japanese: say it with the install, with a way back. */
function showTranslationSyncNotice(video: HTMLVideoElement, videoId: string, segments: SyncSegment[]): void {
  const installed = translationInstalledActions?.videoId === videoId && missingTranslationNotice
    ? translationInstalledActions
    : null;
  const notice = installed && missingTranslationNotice ? missingTranslationNotice : openMissingTranslationNotice(video);
  const undo = (): void => {
    void (async () => {
      const record = await getLocalSubtitle(videoId, "secondary");
      if (record) {
        await saveLocalSubtitle(videoId, { ...record, syncSegments: undefined, syncChecked: true }, "secondary");
      }
      notice.update({
        text: "Synchronisation annulée. Le décalage reste réglable via l’icône SubJap.",
        autoHideMs: MISSING_JAPANESE_NOTICE_MS,
        actions: [],
      });
    })().catch(handleRuntimeError);
  };
  missingTranslationNoticeReportsMissing = false;
  notice.update({
    text: installed
      ? `Traduction ${translationLanguageName(installed.language)} installée depuis OpenSubtitles et synchronisée ${describeSync(segments)}.${installed.hint}`
      : `Traduction synchronisée sur les sous-titres japonais ${describeSync(segments)}.`,
    autoHideMs: MISSING_JAPANESE_NOTICE_MS,
    actions: [...(installed?.actions ?? []), { label: "Annuler la synchro", onClick: undo }],
  });
}

// ---------------------------------------------------------------------------
// Automatic alignment of a local Japanese file
// ---------------------------------------------------------------------------

function formatOffset(seconds: number): string {
  return `${seconds > 0 ? "+" : "−"}${Math.abs(seconds).toFixed(1).replace(".", ",")}\u00a0s`;
}

/** Say it once, with a way back: the file keeps the offset it had, flagged as chosen. */
/** "(−19,0 s)" for one offset, "par parties (de −20,0 s à −19,0 s)" for several. */
function describeSync(segments: SyncSegment[]): string {
  const offsets = segments.map((segment) => segment.offset);
  if (offsets.length === 1) return `(${formatOffset(offsets[0] ?? 0)})`;
  const low = Math.min(...offsets);
  const high = Math.max(...offsets);
  return `par parties (de ${formatOffset(low)} à ${formatOffset(high)})`;
}

function showAutoSyncNotice({ videoId, segments, track, role }: AutoSyncEvent): void {
  const video = adapter.getVideoElement();
  if (!enabled || !video) return;
  if (role === "secondary") {
    showTranslationSyncNotice(video, videoId, segments);
    return;
  }
  const installed = track === "file" && jimakuInstalledActions?.videoId === videoId && missingJapaneseNotice
    ? jimakuInstalledActions
    : null;
  const notice = installed && missingJapaneseNotice ? missingJapaneseNotice : openMissingJapaneseNotice(video);
  const undo = (): void => {
    void (async () => {
      if (track === "player") {
        await cancelPlayerJapaneseSync(videoId);
      } else {
        const record = await getLocalSubtitle(videoId, "primary");
        if (record) await saveLocalSubtitle(videoId, { ...record, syncSegments: undefined, syncChecked: true }, "primary");
      }
      notice.update({
        text: "Synchronisation annulée. Le décalage reste réglable via l’icône SubJap.",
        autoHideMs: MISSING_JAPANESE_NOTICE_MS,
        actions: [],
      });
    })().catch(handleRuntimeError);
  };
  missingJapaneseNoticeReportsMissing = false;
  notice.update({
    text: installed
      ? `Sous-titres Jimaku installés et synchronisés ${describeSync(segments)}.${installed.hint}`
      : `Sous-titres japonais synchronisés sur la traduction ${describeSync(segments)}.`,
    autoHideMs: MISSING_JAPANESE_NOTICE_MS,
    actions: [...(installed?.actions ?? []), { label: "Annuler la synchro", onClick: undo }],
  });
}

onLocalSubtitleAutoSync(showAutoSyncNotice);

/** The extension opens the tab: sandboxed player frames cannot open one. */
function searchJimaku(notice: VideoNotice): void {
  void sendMessage("jimaku:search", {}).then(() => notice.close(), (err: unknown) => {
    handleRuntimeError(err);
    notice.setText("Impossible d’ouvrir Jimaku. Réessayez via l’icône SubJap.");
  });
}

/** Same storage as the popup import: the adapter picks the file up by itself. */
function importSubtitleFile(videoId: string, notice: VideoNotice, role: LocalSubtitleRole): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".srt,.vtt,.webvtt,.ass,.ssa";
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    if (!file) return;
    void (async () => {
      try {
        const content = await file.text();
        if (parseSubtitleFile(file.name, content).length === 0) {
          notice.setText("Fichier SRT, VTT ou ASS invalide ou vide.");
          return;
        }
        await saveLocalSubtitle(videoId, {
          fileName: file.name,
          content,
          offsetSeconds: 0,
          updatedAt: Date.now(),
        }, role);
        notice.close();
      } catch (err: unknown) {
        handleRuntimeError(err);
        notice.setText("Import impossible. Réessayez via l’icône SubJap.");
      }
    })();
  }, { once: true });
  input.click();
}

/**
 * Frames start SubJap only once they contain a video, so ads, widgets and
 * comment frames stay untouched.
 */
let frameHasVideo = isTopFrame;
let enableRequested = false;

function waitForFrameVideo(): void {
  if (frameHasVideo) return;
  const observer = new MutationObserver(() => {
    check();
  });
  const check = (): boolean => {
    if (!document.querySelector("video")) return false;
    observer.disconnect();
    frameHasVideo = true;
    if (enableRequested) enable();
    return true;
  };
  if (!check()) observer.observe(document.documentElement, { childList: true, subtree: true });
}

function enable(): void {
  enableRequested = true;
  if (enabled || !frameHasVideo) return;
  enabled = true;
  console.log("[SubJap] enabled");
  // Warm UniDic while the player is mounting so ordinary cues can become
  // interactive synchronously after their immediate plain-text first paint.
  void ensureTokenizerReady();
  void syncKnownWordsFromAnki(true);
  ankiSyncTimer = window.setInterval(() => void syncKnownWordsFromAnki(), 120_000);
  // Create the popover singleton (mounted on document.body).
  getPopover({
    onToggleKnown,
    onToggleIgnored,
    onMine: (token, entry) => {
      void openMiningModal(token, entry);
    },
    onExplainSentence: (token) => openSentenceExplanation(token),
    onExplainWord: (token) => openWordExplanation(token),
  });
  void isMiningCaptureActive();
  removeShortcuts = installShortcuts();
  adapter.setSecondarySubtitleLanguage?.(overlayOptions.secondarySubtitleLanguage);
  adapter.subscribeCues((cues) => {
    enqueueCues(cues);
  });
  missingJapaneseTimer = window.setInterval(() => {
    checkMissingJapanese();
    checkMissingTranslation();
  }, 1_000);
  mineLaterReminderTimer = window.setInterval(checkMineLaterReminder, 1_000);
}

/** Leave the page as if SubJap were not installed, without reloading it. */
function disable(): void {
  enableRequested = false;
  if (!enabled) return;
  enabled = false;
  console.log("[SubJap] disabled");
  removeShortcuts?.();
  removeShortcuts = null;
  closeSentenceExplanation(false);
  explanationPanel?.destroy();
  explanationPanel = null;
  if (ankiSyncTimer !== null) window.clearInterval(ankiSyncTimer);
  ankiSyncTimer = null;
  if (missingJapaneseTimer !== null) window.clearInterval(missingJapaneseTimer);
  missingJapaneseTimer = null;
  missingJapaneseNotice?.close();
  missingTranslationNotice?.close();
  if (mineLaterReminderTimer !== null) window.clearInterval(mineLaterReminderTimer);
  mineLaterReminderTimer = null;
  mineLaterReminder?.close();
  // Invalidate cue renders still in flight.
  cueRevision++;
  lastCues = [];
  pairedTranslation = null;
  translationKeptThroughSilence = null;
  spanRegistry.clear();
  lastRenderedCues = [];
  cueNavigationSessionId = null;
  chosenReadings.setSession(null);
  clearHoverTimer();
  clearHideTimer();
  hoveredToken = null;
  popoverPinned = false;
  hidePopover();
  const captureWarning = document.getElementById("subjap-mining-capture-warning");
  if (captureWarning) {
    forgetVideoSurface(captureWarning);
    captureWarning.remove();
  }
  destroyOverlay();
  adapter.destroy();
}

// Load the effective overlay options and keep them in sync when the user
// changes settings from the options page.
void Promise.all([getOptions(), isSubJapEnabled()]).then(([opts, on]) => {
  overlayOptions = opts;
  console.log("[SubJap] options:", opts);
  if (on) enable();
});
waitForFrameVideo();

document.addEventListener("visibilitychange", () => {
  if (enabled && document.visibilityState === "visible") void syncKnownWordsFromAnki();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") return;
  const enabledChange = changes[ENABLED_STORAGE_KEY];
  if (enabledChange) {
    if (isEnabledValue(enabledChange.newValue)) enable();
    else disable();
  }

  // A key just saved from the options: try the video that was missing subtitles.
  if (changes[JIMAKU_API_KEY_STORAGE_KEY]?.newValue) missingJapaneseNotified.clear();
  if (changes[OPENSUBTITLES_API_KEY_STORAGE_KEY]?.newValue) missingTranslationNotified.clear();

  // Refresh paused subtitles too. Resetting local data removes the ready status.
  const conversation = changes[CONVERSATION_STATUS_KEY];
  if (conversation && (conversation.newValue === "ready" || conversation.oldValue === "ready")) {
    frequencyRanksByTerm.clear();
    lastSignature = "";
    if (lastCues.length > 0) enqueueCues(lastCues);
  }

  // Anki, triage or decisions made on another PC changed local vocabulary.
  if (changes[WORD_STATES_REVISION_STORAGE_KEY]) reloadWordStates();

  if (changes[DICTIONARY_REVISION_STORAGE_KEY]) {
    dictionaryBySpelling.clear();
    lastSignature = "";
    enqueueCues(lastCues);
  }

  const change = changes["subjap_options"];
  if (!change) return;

  void getOptions().then((opts) => {
    overlayOptions = opts;
    if (!enabled) return;
    adapter.setSecondarySubtitleLanguage?.(opts.secondarySubtitleLanguage);
    overlay?.setOptions(opts);
    applyNativeSubtitleVisibility();
    lastSignature = "";
    enqueueCues(lastCues);
  });
});

window.addEventListener(
  "pagehide",
  () => {
    removeShortcuts?.();
    removeShortcuts = null;
    document.removeEventListener("pointerdown", resumeTabAudio, true);
    document.removeEventListener("keydown", resumeTabAudio, true);
    audioCapture?.destroy();
    audioCapture = null;
    adapter.destroy();
  },
  { once: true },
);

// Click delegation (capture phase — the overlay container may be rebuilt).
document.addEventListener("click", onOverlayClick, true);
document.addEventListener("keydown", onOverlayKeyDown, true);

// Hover delegation: show the popover while the pointer rests on a token.
document.addEventListener("mouseover", onOverlayMouseOver, true);
document.addEventListener("mouseout", onOverlayMouseOut, true);

// A mousedown anywhere outside a token and the popover unpins the popover
// (the popover's own outside-click handler closes it).
document.addEventListener(
  "mousedown",
  (e) => {
    const t = e.target as Node | null;
    if (t instanceof Element) {
      if (t.closest(".subjap-token")) return;
      if (t.closest("#subjap-popover")) return;
    }
    popoverPinned = false;
  },
  true,
);
