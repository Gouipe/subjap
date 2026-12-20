// ---------------------------------------------------------------------------
// SubJap — Types partagés (source unique de la spec §7.4, §8, §9)
// ---------------------------------------------------------------------------

import stateSpellings from "./state-spellings.json";
import type { JimakuChoice, JimakuInstallResult } from "@/subtitles/jimaku";
import type {
  OpenSubtitlesChoice,
  OpenSubtitlesInstallResult,
  TranslationLanguage,
} from "@/subtitles/opensubtitles";


// ── Plateformes ───────────────────────────────────────────────────────────

export type PlatformId =
  "netflix" | "youtube" | "crunchyroll" | "primevideo" | "disneyplus" | "generic-html5";

export interface SubtitleCue {
  id: string;
  start: number; // secondes
  end: number; // secondes
  /** False while a DOM-only platform has not observed the cue disappear yet. */
  endConfirmed?: boolean;
  text: string; // texte brut (kana/kanji)
  language?: string;
  translationLanguage?: "en" | "fr";
  /** Origin is retained by rendering, navigation and frozen mining snapshots. */
  source?: Readonly<{
    kind: "track" | "dom" | "text-track";
    sessionId: string;
    trackId?: string;
    resourceId?: string;
    segmentId?: string;
    startPrecision: "exact" | "estimated";
  }>;
}

export interface SubtitleTranslation {
  text: string;
  language: string;
  /** Stable source identity for translations rendered without a Japanese cue. */
  cueKey?: string;
}

export type SecondarySubtitleLanguage = "fr" | "en" | "none";

export interface EpisodeContext {
  platform: PlatformId;
  title: string;
  season?: string;
  episode?: string;
  language: string; // "ja" attendu
  url: string;
}

/**
 * Isolates a media replay from the live subtitle timeline. A replay session
 * may observe Netflix's DOM to resolve a provisional end, but must never emit
 * those seek-induced DOM states as new learner cues.
 */
export interface CueReplaySession {
  startObserving(): void;
  waitForEnd(): Promise<number>;
  close(): void;
}

/** Whether the current video has Japanese subtitles, from the player or a local file. */
export type JapaneseSubtitleAvailability = "available" | "missing" | "unknown";

export interface JapaneseSubtitleStatus {
  availability: JapaneseSubtitleAvailability;
  /** Player whose track list was read; "other" players expose none. */
  player: "artplayer" | "vidstack" | "netflix" | "youtube" | "other";
  /** Key of this video's local subtitle imports. */
  videoId: string | null;
  /** Original audio language, when the player says it (Netflix). */
  originalLanguage?: string | null;
}

/** Whether the player offers a French or English translation of the video. */
export interface TranslationSubtitleStatus {
  /** "missing": neither French nor English, and no local translation file. */
  availability: JapaneseSubtitleAvailability;
  videoId: string | null;
  originalLanguage: string | null;
  /** Translations the player offers, French or English. */
  offered: ("fr" | "en")[];
  /** A local translation file replaces the player's. */
  localFile: boolean;
}

export interface PlatformAdapter {
  id: PlatformId;
  isActive(doc: Document, url: string): boolean;
  getVideoElement(): HTMLVideoElement | null;
  subscribeCues(cb: (cues: SubtitleCue[]) => void): () => void;
  getCurrentTime(): number;
  isPaused(): boolean;
  getPlaybackRate(): number;
  /**
   * Share of the picture height, from its bottom, kept clear for the player's
   * own subtitles while it shows them over SubJap's; 0 when none.
   */
  getPlayerSubtitleRoom?(): number;
  /** Complete timed cues available for navigation, without rendering them all. */
  getNavigationCues?(): SubtitleCue[];
  /** Translation that would be shown next if it starts after `after`, up to `until` included. */
  getTranslationCueStartingIn?(after: number, until: number): SubtitleCue | null;
  /** Translation cues of one language overlapping `start`–`end`, in time order. */
  getTranslationCuesIn?(start: number, end: number): SubtitleCue[];
  /** Stable identity of the playback whose navigation cues are being exposed. */
  getNavigationSessionId?(): string;
  /** Freeze live cue publication while one cue is replayed for media capture. */
  beginCueReplay?(cue: SubtitleCue): CueReplaySession | null;
  /** Prefer this translation language, with the other supported language as fallback; "none" disables it. */
  setSecondarySubtitleLanguage?(language: SecondarySubtitleLanguage): void;
  /** Japanese subtitles of the current video, once the player listed its tracks. */
  getJapaneseSubtitleStatus?(): JapaneseSubtitleStatus;
  /** Players that list their tracks (Netflix): is a translation missing? */
  getTranslationSubtitleStatus?(): TranslationSubtitleStatus;
  seekTo(timeSeconds: number, resume: boolean): Promise<boolean>;
  setNativeSubtitlesVisible(v: boolean): void;
  getEpisodeContext(): EpisodeContext | null;
  destroy(): void;
}

// ── Tokeniseur ────────────────────────────────────────────────────────────

export interface GrammarAnnotation {
  surface: string;
  kind: "plural-suffix" | "inflection" | "other";
  /** Learner-facing explanation; never inferred as a separate word state. */
  label?: string;
}

export interface Token {
  surface: string; // forme à l'écran (ex. 食べて)
  /** Natural dictionary form in the orthography used by the subtitle. */
  dictionaryForm?: string;
  /** Stable internal identity shared by orthographic variants. */
  canonicalKey?: string;
  /** Ordered dictionary terms, from the natural form to fallbacks. */
  lookupTerms?: string[];
  /** @deprecated Use dictionaryForm/canonicalKey. Kept for old serialized data. */
  lemma: string;
  reading: string; // lecture en kana
  /** Reading of the dictionary form, separate from the inflected surface. */
  dictionaryReading?: string;
  /** A learner-selected reading overrides automatic POS and frequency guesses. */
  manualReading?: true;
  /** UTF-16 offsets in the normalized cue (including its original separators). */
  startOffset?: number;
  endOffset?: number;
  partOfSpeech: string[];
  /** Morphological POS details such as 自立, 非自立 or 接尾. */
  partOfSpeechDetails?: string[];
  /** Conjugation metadata, when the token is inflected. */
  conjugationType?: string;
  conjugationForm?: string;
  /** Morphological tokens represented by one pedagogical display unit. */
  components?: Token[];
  /** Words before expression merging, preserving inflected units for subtitle colour. */
  expressionWords?: Token[];
  /** Learner-facing blocks shown instead of the raw components (話さ + なければいけない). */
  segments?: string[];
  /** True when adjacent UniDic fragments match one exact JMdict spelling. */
  dictionaryCompound?: boolean;
  /** Exact JMdict analysis chosen in context, even without an installed pack. */
  lexicalEntry?: DictionaryEntry;
  /** Explanations attached to a pedagogical unit, not separate click targets. */
  grammar?: GrammarAnnotation[];
  /** True for grammar expressions without a lexical head (じゃないです, なんだ). */
  grammarOnly?: boolean;
}

/** Read the tokenizer-independent lexical fields with legacy-token fallback. */
export function tokenDictionaryForm(token: Token): string {
  return token.dictionaryForm ?? token.lemma;
}

/** Use the surface reading only when the word is already in dictionary form. */
export function tokenDictionaryReading(token: Token, form = tokenDictionaryForm(token)): string {
  return token.dictionaryReading || (token.surface === form ? token.reading : "");
}

export function tokenCanonicalKey(token: Token): string {
  return token.canonicalKey ?? token.lemma;
}

export function tokenLookupTerms(token: Token): string[] {
  return token.lookupTerms ?? [tokenDictionaryForm(token), token.surface, token.reading];
}

/**
 * UniDic groups several かかる verbs under 掛かる. Keep the explicit spellings
 * of JMdict 1193110, 1249300 and 1609500 separate. Even within 1207590,
 * 懸かる does not establish knowledge of the duration sense of 掛かる.
 */
export function tokenVocabularyKey(token: Token): string {
  if (isReformulation(token)) return reformulationKeys[0];
  const lemma = tokenCanonicalKey(token);
  const form = tokenDictionaryForm(token);
  if (lemma === "掛かる" && /^(?:架かる|係る|罹る|懸かる|懸る)$/u.test(form)) return form;
  return lemma;
}

// JMdict 2122590 explicitly refers to 2206220 with the same single sense.
// Share only their reviewed spellings, keeping the local head for cards and ranks.
const reformulationKeys = ["と言うか", "というか", "って言うか", "っていうか"] as const;
function isReformulation(token: Token): boolean {
  const head = token.lexicalEntry?.headword;
  return head === "と言うか" || head === "って言うか";
}

const spellingsByLexeme: Record<string, string[]> = stateSpellings;

/** Lexical identities allowed to share a persisted known/unknown state. */
export function tokenStateLookupTerms(token: Token): string[] {
  if (isReformulation(token)) return [...reformulationKeys];
  const key = tokenVocabularyKey(token);
  const terms = new Set([key, tokenDictionaryForm(token)].filter(Boolean));
  const entry = token.lexicalEntry;
  if (!entry && !token.grammarOnly && !token.dictionaryCompound) {
    const id = [key, tokenDictionaryReading(token), token.partOfSpeech[0]].join("/");
    for (const spelling of spellingsByLexeme[id] ?? []) terms.add(spelling);
  }
  if (entry?.stateAliases && entry.headword === key && !token.grammarOnly) {
    // Only the attested spelling on screen, never a component or a phonetic guess.
    const displayed = token.surface.replaceAll("\n", "");
    const surface = token.components?.some(t => t.surface === " ")
      ? displayed.replaceAll(" ", "")
      : displayed;
    if (entry.stateAliases.includes(surface)) terms.add(surface);
  }
  return [...terms];
}

export interface Tokenizer {
  tokenize(sentence: string): Token[];
}

// ── Dictionnaire ──────────────────────────────────────────────────────────

export interface DictionaryEntry {
  headword: string;
  reading: string;
  /** Separate written forms from readings; optional for previously installed packs. */
  spellings?: string[];
  readings?: string[];
  /** JMdict restrictions for entries with multiple written forms or readings. */
  readingSpellings?: Record<string, string[]>;
  /** Unambiguous forms of an arbitrated entry, verified against full JMdict. */
  stateAliases?: string[];
  /** Alternative JMdict spellings indexed for exact lookup. */
  aliases?: string[];
  partOfSpeech: string[];
  senses: {
    glosses: string[];
    tags?: string[];
    appliesToKana?: string[];
    appliesToKanji?: string[];
  }[];
  frequencyRank?: number;
  common: boolean;
}

export interface PitchAccent {
  pattern: string; // "0" | "1" | "2" | …
  moraCount: number;
  downstepIndex?: number; // 0 = 平板
}

// ── Modèle de données (IndexedDB) ─────────────────────────────────────────

export type WordStatus = "known" | "unknown" | "learning" | "ignored";

export interface WordState {
  key: string; // canonical lexeme identity
  status: WordStatus;
  /** Observed reading of a known or ignored noun eligible for お / ご inheritance. */
  knownBaseReading?: string;
  knownAt?: number;
  /** Last manual change, used to settle a conflict between two PCs. */
  updatedAt?: number;
  /** "default" is derived at render time and never persisted. */
  source: "manual" | "frequency-list" | "import" | "default";
  /** Known through a studied Anki card that is not mature yet (interval under 21 days). */
  young?: boolean;
}

export interface KnownTriageItem {
  key: string;
  rank: number;
  /** Other spellings of the same word and rank (居る for いる), marked known with it. */
  alsoKeys?: string[];
  /** Kana reading, only for words written with kanji. */
  reading?: string;
  /** Short English meaning from JMdict, when the dictionary is installed. */
  meaning?: string;
}

export interface KnownTriageBatch {
  items: KnownTriageItem[];
  /** Rank already triaged before this batch. */
  fromRank: number;
  /** Rank the next batch resumes after once this one is committed. */
  throughRank: number;
  /** Highest rank of the frequency list. */
  totalRanks: number;
}

export interface AnkiWordPresence {
  key: string; // normalized lexical identity from the Anki `Mot` field
  noteCount: number;
}

export interface MineCard {
  id: string; // uuid
  createdAt: number;
  sentence: string;
  sentenceReading?: string;
  targetWord: string; // lemme cible
  targetSurface?: string;
  targetReading?: string;
  definitions: string[];
  /** Personal notes followed by the optional, editable local-AI enrichment. */
  notes?: string;
  pitchAccent?: PitchAccent;
  audio?: Blob;
  screenshot?: Blob;
  source: EpisodeContext;
  cueStart: number;
  cueEnd: number;
  srs: SrsState;
  ankiNoteId?: number;
  tags: string[];
}

/** "frequent" marks a common word the learner has not marked, used to fill a sparse shortlist. */
export type AiWordFamiliarity = "known" | "learning" | "anki" | "frequent";

export interface AiWordCandidate {
  word: string;
  reading: string;
  definitions: string[];
  familiarity: AiWordFamiliarity;
  frequencyRank?: number;
}

export interface AiKanjiCandidates {
  character: string;
  words: AiWordCandidate[];
}

export interface SrsState {
  state: "new" | "learning" | "review" | "relearning" | "suspended";
  intervalDays: number;
  ease: number; // 1.3 – 2.5, défaut 2.5
  due: number; // epoch ms
  reps: number;
  lapses: number;
  lastReview?: number;
}

/**
 * Payload for `mine:create`. Blobs cannot cross the extension messaging bus,
 * so audio/screenshot travel as base64 data URLs and are converted back to
 * Blobs by the service worker before IndexedDB storage.
 */
export interface CreateMineCardPayload extends Omit<
  MineCard,
  "id" | "createdAt" | "screenshot" | "audio"
> {
  screenshotDataUrl?: string;
  audioDataUrl?: string;
}

/**
 * A word set aside with « Plus tard »: everything the mining dialog needs to
 * build the card later, captured without interrupting the video.
 */
export interface PendingMine {
  id: string; // uuid
  createdAt: number;
  /** Canonical lexical key: the word stays grey while it waits. */
  key: string;
  cue: RenderedCue;
  /** Position of the mined word in `cue.spans`. */
  targetIndex: number;
  lemmaReading: string;
  translation: string;
  /** Dictionary senses, each with its English translations. */
  senses: string[][];
  episodeContext: EpisodeContext;
  /** Identifies the playing video: its line is replayed only on that video. */
  videoKey: string;
  screenshot?: Blob;
  audio?: Blob;
  /** The phrase audio is cut once its line has finished playing. */
  audioStatus: "pending" | "ready" | "unavailable";
}

/** `PendingMine` as it crosses the messaging bus: media as data URLs. */
export interface PendingMineData extends Omit<PendingMine, "screenshot" | "audio"> {
  screenshotDataUrl?: string;
  audioDataUrl?: string;
}

/** Wall-clock span (ms since epoch) of tab audio to cut. */
export interface WallInterval {
  fromMs: number;
  toMs: number;
}

// ── Messaging (MV3) ───────────────────────────────────────────────────────

export type MessageHandler<T = unknown, R = unknown> = (
  payload: T,
  sender: chrome.runtime.MessageSender,
) => R | Promise<R>;

export interface MessageMap {
  // Dict lookups
  "dict:lookup": {
    lemma: string;
    mode?: "orthography" | "reading";
  };
  "dict:lookupResult": { entry: DictionaryEntry | null; entries?: DictionaryEntry[] };
  "dict:lookupBatch": { terms: string[] };
  "dict:lookupBatchResult": { entriesByTerm: Record<string, DictionaryEntry[]> };
  /** Bundled expressions (空気を読む) by reading (くうきをよむ) or spelling. */
  "dict:expressionBatch": { terms: string[] };
  "dict:expressionBatchResult": { entriesByTerm: Record<string, DictionaryEntry[]> };
  "dict:status": Record<string, never>;
  "dict:statusResult": { count: number; installed: boolean };
  "dict:download": { url?: string };
  "dict:downloadResult": { count: number };

  // Netflix official timed-text retrieval. The service worker performs the
  // request outside the page context so page-level blockers cannot replace it.
  "netflix:timedTextFetch": { url: string; language: string };
  "netflix:timedTextFetchResult": { url: string; language: string; body: string };

  // Word state
  "word:get": { key: string; aliases?: string[] };
  "word:getResult": { state: WordState | null; ankiNoteCount: number };
  "word:getBatch": { items: Array<{ key: string; aliases?: string[] }> };
  "word:getBatchResult": {
    items: Array<{
      key: string;
      state: WordState | null;
      ankiNoteCount: number;
      /** Set aside with « Plus tard », card not created yet. */
      minedLater: boolean;
    }>;
  };
  "word:set": WordState;
  /** Withdraw a manual Known/Ignore decision so Anki and defaults apply again. */
  "word:unset": {
    key: string;
    aliases?: string[];
    /** Status being withdrawn. */
    status: WordStatus;
    /** Status the token gets without any stored state (default-ignored units). */
    defaultStatus?: WordStatus;
  };
  "word:unsetResult": { state: WordState | null };
  "word:batch": WordState[];

  // Known-word triage: frequent words without any state, in batches
  "knownTriage:batch": Record<string, never>;
  "knownTriage:batchResult": KnownTriageBatch;
  /** Mark `keys` known and resume the next batch after `throughRank`. */
  "knownTriage:commit": { keys: string[]; throughRank: number; readings?: Record<string, string> };
  "knownTriage:commitResult": void;

  // Frequency ranks
  "frequency:batch": { terms: string[]; jpdbForm?: string };
  "frequency:batchResult": { ranks: Record<string, FrequencyRanks>; jpdb?: Record<string, number> };
  "frequency:install": Record<string, never>;
  "frequency:installResult": { ready: boolean };

  // Mining
  "mine:create": CreateMineCardPayload;
  "mine:createResult": { id: string };
  "mine:updateNotes": { id: string; notes: string };
  "mine:updateNotesResult": void;
  /** Set a word aside; its audio follows with `mineLater:setAudio`. */
  "mineLater:add": Omit<PendingMineData, "id" | "createdAt" | "audioDataUrl" | "audioStatus">;
  "mineLater:addResult": { id: string; count: number };
  "mineLater:setAudio": { id: string; audioDataUrl: string | null };
  "mineLater:setAudioResult": void;
  /** Ids of the words set aside, oldest first. */
  "mineLater:list": Record<string, never>;
  "mineLater:listResult": { ids: string[] };
  "mineLater:get": { id: string };
  "mineLater:getResult": { item: PendingMineData | null };
  "mineLater:remove": { id: string };
  "mineLater:removeResult": { count: number };
  "ai:prepareEnrichment": { targetWord: string };
  "ai:prepareEnrichmentResult": { kanji: AiKanjiCandidates[] };
  "ai:generateEnrichment": {
    prompt: string;
    responseSchema: Record<string, unknown>;
    /** Worker task selector; defaults to card enrichment. */
    model?: string;
  };
  "ai:generateEnrichmentResult": { text: string; model: string };
  /** URL of the sender's tab, for players embedded in a frame. */
  "tab:url": Record<string, never>;
  "tab:urlResult": { url: string | null };
  /** Install the episode's Japanese subtitles from Jimaku as the video's local primary track. */
  /** `tabId` when the popup asks: it is not the video's tab itself. */
  "jimaku:install": { videoId: string; choice?: JimakuChoice; tabId?: number };
  "jimaku:installResult": JimakuInstallResult;
  /**
   * The automatically installed Jimaku file is not in time with the player's
   * translation: install another file of the episode that is, if any.
   * `currentAligns` when the installed file only needs shifting.
   */
  "jimaku:pickSynced": { videoId: string; referenceStarts: number[]; currentAligns: boolean };
  "jimaku:pickSyncedResult": { switched: boolean };
  "jimaku:check": { key: string };
  "jimaku:checkResult": { valid: boolean };
  /**
   * Install the episode's translation from OpenSubtitles as the video's local
   * translation. `languages` narrows the search; `tabId` when the popup asks.
   */
  "opensubtitles:install": {
    videoId: string;
    choice?: OpenSubtitlesChoice;
    languages?: TranslationLanguage[];
    tabId?: number;
  };
  "opensubtitles:installResult": OpenSubtitlesInstallResult;
  "opensubtitles:check": { key: string };
  "opensubtitles:checkResult": { valid: boolean };
  /** Open the options page, scrolled to one of its sections. */
  "options:open": { section?: string };
  "options:openResult": Record<string, never>;
  /** Open Jimaku for the anime of the sender's tab (or of `tabId`), next to it. */
  "jimaku:search": { tabId?: number };
  "jimaku:searchResult": Record<string, never>;
  "screenshot:capture": Record<string, never>;
  "screenshot:captureResult": { dataUrl: string };

  // Rendered tab media capture (used for DRM-backed video/audio).
  "tabCapture:streamId": Record<string, never>;
  "tabCapture:streamIdResult": { streamId: string };
  "tabCapture:prepare": { tabId: number };
  "tabCapture:prepareResult": { ready: boolean };
  "tabCapture:stream": { streamId: string };
  "tabCapture:streamResult": Record<string, never>;
  "tabCapture:offscreen": { streamId: string; tabId: number };
  "tabCapture:offscreenResult": { ready: boolean };
  "tabCapture:status": Record<string, never>;
  /** `shortcut`: the key that starts the capture, "" when none is set. */
  "tabCapture:statusResult": { active: boolean; shortcut: string };
  /** Sent to the tab when its audio capture starts or stops. */
  "tabCapture:changed": { active: boolean };
  "tabCapture:changedResult": Record<string, never>;
  /** Opens Chrome's page where the shortcut is chosen. */
  "tabCapture:openShortcuts": Record<string, never>;
  "tabCapture:openShortcutsResult": Record<string, never>;
  "tabCapture:offscreenStream": { streamId: string };
  "tabCapture:offscreenStreamResult": Record<string, never>;
  "tabCapture:phraseStart": Record<string, never>;
  "tabCapture:phraseStartResult": { ready: boolean };
  "tabCapture:phraseStop": Record<string, never>;
  "tabCapture:phraseStopResult": { dataUrl: string | null };
  "tabCapture:offscreenPhraseStart": Record<string, never>;
  "tabCapture:offscreenPhraseStartResult": { ready: boolean };
  "tabCapture:offscreenPhraseStop": Record<string, never>;
  "tabCapture:offscreenPhraseStopResult": { dataUrl: string | null };
  /** Cut already-played tab audio from the rolling buffer, without seeking. */
  "tabCapture:cut": { intervals: WallInterval[] };
  "tabCapture:cutResult": { dataUrl: string | null };
  "tabCapture:offscreenCut": { intervals: WallInterval[] };
  "tabCapture:offscreenCutResult": { dataUrl: string | null };
  /** Wall time (ms) of the oldest tab audio still buffered, null without any. */
  "tabCapture:bufferStart": Record<string, never>;
  "tabCapture:bufferStartResult": { fromMs: number | null };
  "tabCapture:offscreenBufferStart": Record<string, never>;
  "tabCapture:offscreenBufferStartResult": { fromMs: number | null };
  /** The page entered or left HTML5 fullscreen (reported by the top frame). */
  "fullscreen:page": { active: boolean };
  "fullscreen:pageResult": Record<string, never>;

  // Stats
  "stats:get": Record<string, never>;
  "stats:getResult": {
    knownWords: number;
    totalCards: number;
    cardsDue: number;
  };

  // Data management
  /** "device" wipes this PC then reloads the account copy; "everywhere" also wipes the account. */
  "data:reset": { scope: "device" | "everywhere" };
  "data:resetResult": void;

  // Google account sync (chrome.storage.sync)
  "sync:status": Record<string, never>;
  "sync:statusResult": {
    /** Manual word decisions stored in the account. */
    words: number;
    bytesInUse: number;
    quotaBytes: number;
    /** Last failed send, already worded for the user. */
    error: string | null;
  };

  // TTS
  "tts:speak": { text: string };
  "tts:speakResult": void;

  // AnkiConnect
  "anki:status": Record<string, never>;
  "anki:statusResult": { connected: boolean; deckNames: string[] };
  "anki:syncKnown": Record<string, never>;
  "anki:syncKnownResult": {
    imported: number;
    removed: number;
    changed: number;
    presenceChanged: number;
  };
  "anki:addNote": {
    deckName: string;
    fields: Record<string, string>;
    audioPhraseDataUrl?: string;
    imageDataUrl?: string;
    tags?: string[];
  };
  "anki:addNoteResult": { noteId: number; modelName: string; deckName: string };
  "anki:setup": Record<string, never>;
  "anki:setupResult": { deckName: string; modelName: string };
  "anki:dueCount": Record<string, never>;
  "anki:dueCountResult": { count: number };
  /** Whether the local updater (native messaging host) answers. */
  "update:probe": Record<string, never>;
  "update:probeResult": { available: boolean };
  /** Starts git pull + build through the local updater; progress goes to storage. */
  "update:start": Record<string, never>;
}

export type MessageType = keyof MessageMap;
export type MessagePayload<T extends MessageType> = MessageMap[T];
export type MessageResult<T extends MessageType> = T extends keyof MessageMap
  ? T extends `${string}Result`
    ? never
    : `${T}Result` extends keyof MessageMap
      ? MessageMap[`${T}Result`]
      : void
  : void;

// ── UI ────────────────────────────────────────────────────────────────────

export type MiningSelectivity = "strict" | "balanced" | "relaxed";

/** Source ranks, independent of the learner's mining preferences. */
export interface FrequencyRanks {
  anime?: number;
  conversation?: number;
  /** Present only when Conversation uses the noun without お or ご. */
  conversationBase?: string;
}

export interface SpanToken {
  index: number;
  token: Token;
  wordState: WordState | null;
  /** True while frequency and vocabulary metadata are still loading. */
  isPending?: boolean;
  expressionWordsKnown?: boolean;
  /** True when the token belongs to a complete parenthetical expression. */
  isParenthetical?: boolean;
  /** Number of existing Anki notes whose normalized `Mot` matches the lemma. */
  ankiNoteCount?: number;
  frequencyRanks?: FrequencyRanks;
  /** Set aside with « Plus tard »: grey like a mined word until its card exists. */
  minedLater?: boolean;
}

export interface RenderedCue {
  cue: SubtitleCue;
  spans: SpanToken[];
}

export interface OverlayOptions {
  miningSelectivity: MiningSelectivity;
  /** Subtitle size in percent; 100 % makes Japanese 4.2 % of the player height. */
  subtitleScale: number;
  showFurigana: boolean;
  /** Preferred translation language; the other supported language is the fallback, or "none" to disable it. */
  secondarySubtitleLanguage: SecondarySubtitleLanguage;
  /** What to hide when every lexical word of the displayed sentence is known/ignored. */
  knownSentenceSubtitles: KnownSentenceSubtitles;
  /** Pause at the end of a sentence still hidden by `knownSentenceSubtitles`. */
  pauseAfterHiddenSentence: boolean;
  /** Hidden sentences with fewer meaningful words than this play through. */
  pauseMinMeaningfulWords: number;
  /** Dot-underline known words whose Anki card is studied but not mature yet. */
  markYoungWords: boolean;
}

/**
 * Subtitles of a sentence whose words are all known/ignored: shown, translation
 * hidden, or Japanese and translation hidden (listen first).
 */
export type KnownSentenceSubtitles = "show" | "hide-translation" | "hide-all";
