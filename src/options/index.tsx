// ---------------------------------------------------------------------------
// SubJap — Options page (React)
//
// Two modes:
//   • Onboarding wizard (4 setup steps, 5 explanation slides) when the user hasn't completed setup yet —
//     the service worker opens this page on first install.
//   • Full settings panel once onboarding is complete: dictionary, Anki,
//     overlay display options and data management.
// ---------------------------------------------------------------------------

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "@/ui/theme.css";
import { triageSelection } from "@/core/known-count";
import { TARGETS } from "@/core/immersion-report";
import { useImmersionReport } from "@/ui/immersion-report";
import { sendMessage } from "@/core/messaging";
import {
  getOptions,
  saveOptions,
  DEFAULT_OPTIONS,
  YOUNG_INTERVALS,
  ADAPTIVE_DOTS_KEY,
  ADAPTIVE_DOTS,
  adaptiveDotsEnabled,
  PAUSE_MIN_MEANINGFUL_WORDS_MAX,
  PAUSE_MIN_MEANINGFUL_WORDS_MIN,
  SUBTITLE_HEIGHT_RATIO,
  SUBTITLE_SCALE_MAX,
  SUBTITLE_SCALE_MIN,
  SLOW_REPLAY_SPEED,
} from "@/core/options";
import {
  DEFAULT_ENRICHMENT_PROMPT,
  DEFAULT_SENTENCE_PROMPT,
  getAiSettings,
  saveAiSettings,
  type AiSettings,
} from "@/core/ai-settings";
import { JMDICT_PACKS } from "@/dictionary/jmdict";
import type { JmdictPack } from "@/dictionary/jmdict";
import {
  getOnboardingState,
  saveOnboardingState,
  completeDictionaryStep,
  completeAnkiStep,
  skipAnkiStep,
  completeOptionsStep,
  completeKnownWordsStep,
  resetOnboarding,
} from "@/onboarding";
import type { OnboardingState } from "@/onboarding";
import type { KnownTriageBatch, MessageResult, OverlayOptions } from "@/core/types";
import { SYNC_ERROR_STORAGE_KEY, SYNC_QUOTA_WARNING_RATIO } from "@/core/cloud-sync";
import { getJimakuApiKey, saveJimakuApiKey } from "@/subtitles/jimaku";
import { getOpenSubtitlesApiKey, saveOpenSubtitlesApiKey } from "@/subtitles/opensubtitles";
import {
  KNOWN_SENTENCE_CHOICES,
  PAUSE_AFTER_HIDDEN_SENTENCE_LABEL,
  PAUSE_MIN_WORDS_HINT,
  PAUSE_MIN_WORDS_LABEL,
  SECONDARY_LANGUAGE_CHOICES,
  wordCountLabel,
} from "@/ui/labels";

interface DictStatus {
  count: number;
  installed: boolean;
}

interface AnkiStatus {
  connected: boolean;
  deckNames: string[];
}

// ---------------------------------------------------------------------------
// Small presentational helpers
// ---------------------------------------------------------------------------

/** Theme tokens of src/ui/theme.css. Green and blue only ever describe a word to mine. */
const C = {
  bg: "var(--sj-canvas)",
  panel: "var(--sj-surface)",
  panelRaised: "var(--sj-surface-raised)",
  panelBorder: "var(--sj-hairline)",
  hairlineSoft: "var(--sj-hairline-soft)",
  input: "var(--sj-input)",
  text: "var(--sj-text)",
  muted: "var(--sj-muted)",
  accent: "var(--sj-accent)",
  green: "var(--sj-priority-high)",
  red: "var(--sj-danger)",
  priorityBlue: "var(--sj-priority-mid)",
  unknownGrey: "var(--sj-unknown)",
};

/** Sections of the settings page, in the order of the page and its navigation. */
const SETTINGS_SECTIONS: ReadonlyArray<{ id: string; title: string }> = [
  { id: "affichage", title: "Affichage" },
  { id: "mots-connus", title: "Mots déjà connus" },
  { id: "anki", title: "Anki" },
  { id: "jimaku", title: "Sous-titres japonais" },
  { id: "opensubtitles", title: "Traductions" },
  { id: "dictionnaire", title: "Dictionnaire" },
  { id: "ia", title: "Intelligence artificielle" },
  { id: "donnees", title: "Données" },
];

const SETTINGS_SECTION_IDS = SETTINGS_SECTIONS.map((section) => section.id);

/** How long « Réglage enregistré » stays on screen. */
const SAVED_TOAST_MS = 2400;

/** Target word colour of the mining dialog (its accent hover tone). */
const MOCK_TARGET = "#ff7966";

/** Video-tab shortcuts shown at the end of onboarding (see README). */
const SHORTCUTS: ReadonlyArray<readonly [string, string]> = [
  ["Q", "revenir au sous-titre précédent"],
  ["S", "rejouer le sous-titre courant"],
  ["Shift + S", `rejouer à ${SLOW_REPLAY_SPEED}`],
  ["D", "aller au sous-titre suivant"],
  ["C", "copier le japonais"],
  ["X", "révéler la traduction masquée"],
];

/** Supported video sites offered at the end of onboarding, the first one highlighted. */
const VIDEO_SITES: ReadonlyArray<readonly [string, string]> = [
  ["Re:ANIME", "https://reanime.to/"],
  ["YouTube", "https://www.youtube.com/"],
  ["Netflix", "https://www.netflix.com/"],
];

/** Sample subtitle of the size preview: an unknown name, a word to mine. */
const PREVIEW_TOKENS: ReadonlyArray<{
  text: string;
  reading?: string;
  color?: string;
  underline?: boolean;
}> = [
  { text: "小雪", reading: "こゆき", color: C.unknownGrey },
  { text: "ちゃん" },
  { text: "、" },
  { text: "何", reading: "なに" },
  { text: "が" },
  { text: "怖い", reading: "こわい", color: C.green, underline: true },
  { text: "の" },
  { text: "？" },
];

/**
 * A miniature 16:9 player with one subtitle, sized like the overlay:
 * container query units keep the subtitle proportional to the frame.
 */
function SubtitlePreview(props: { scale: number; showFurigana: boolean }): JSX.Element {
  const fontSize = `${(SUBTITLE_HEIGHT_RATIO * props.scale).toFixed(2)}cqh`;
  return (
    <div style={s.preview} aria-label="Aperçu de la taille des sous-titres" role="img">
      <div style={{ ...s.previewSubtitles, fontSize }}>
        <div style={s.previewJapanese}>
          {PREVIEW_TOKENS.map((token, index) => (
            <span
              key={index}
              style={{
                ...s.previewToken,
                color: token.color ?? "#ffffff",
                borderBottomColor: token.underline ? "currentColor" : "transparent",
              }}
            >
              {props.showFurigana && token.reading && (
                <span style={s.previewFurigana}>{token.reading}</span>
              )}
              {token.text}
            </span>
          ))}
        </div>
        <div style={s.previewTranslation}>Koyuki, de quoi as-tu peur ?</div>
      </div>
    </div>
  );
}

/** A settings section: its title above one tonal panel holding its rows. */
function Section(props: { title: string; children: React.ReactNode; id?: string }): JSX.Element {
  return (
    <section style={s.section} id={props.id} className="sj-section">
      <h2 style={s.sectionTitle}>{props.title}</h2>
      <div style={s.sectionBody} className="sj-section-body">{props.children}</div>
    </section>
  );
}

/**
 * Id of the section under the top of the window, for the table of contents.
 * A section counts once its title has passed the upper fifth of the window.
 */
function useVisibleSection(ids: ReadonlyArray<string>, ready: boolean): string | null {
  const [visible, setVisible] = useState<string | null>(ids[0] ?? null);
  useEffect(() => {
    if (!ready) return;
    const update = (): void => {
      const line = window.innerHeight * 0.2;
      let current = ids[0] ?? null;
      for (const id of ids) {
        const element = document.getElementById(id);
        if (element && element.getBoundingClientRect().top <= line) current = id;
      }
      // The last sections are short: at the bottom of the page, the last one is read.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
        current = ids[ids.length - 1] ?? current;
      }
      setVisible(current);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [ids, ready]);
  return visible;
}

/**
 * API key of a subtitle site: lets SubJap install the files a video lacks.
 * Opened from the video notice at #<id>.
 */
function ApiKeySettings(props: {
  id: string;
  title: string;
  lead: React.ReactNode;
  label: string;
  load: () => Promise<string>;
  store: (key: string) => Promise<void>;
  check: (key: string) => Promise<boolean>;
  refused: string;
  enabledNote: string;
}): JSX.Element {
  const { id, load, store, check, refused, enabledNote } = props;
  const [key, setKey] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void load().then((value) => {
      setKey(value);
      setSaved(value);
      // Opened from the video notice: go straight to the field, once the
      // sections above have their final height.
      if (location.hash === `#${id}`) {
        setTimeout(() => {
          input.current?.scrollIntoView({ block: "center" });
          input.current?.focus({ preventScroll: true });
        }, 300);
      }
    });
  }, [id, load]);

  const save = useCallback(async () => {
    setBusy(true);
    setNote(null);
    try {
      const trimmed = key.trim();
      if (trimmed && !(await check(trimmed))) {
        setNote({ ok: false, text: refused });
        return;
      }
      await store(trimmed);
      setSaved(trimmed);
      setNote({
        ok: true,
        text: trimmed ? enabledNote : "Clé retirée : l’installation automatique est désactivée.",
      });
    } catch (err) {
      setNote({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }, [check, enabledNote, key, refused, store]);

  return (
    <Section title={props.title} id={id}>
      <p style={s.sectionLead}>{props.lead}</p>
      <Row label={props.label}>
        <input
          ref={input}
          type="password"
          value={key}
          placeholder="Collez la clé ici"
          autoComplete="off"
          spellCheck={false}
          style={s.input}
          onChange={(e) => setKey(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void save();
          }}
        />
        <Btn onClick={() => void save()} disabled={busy || key.trim() === saved}>
          {busy ? "Vérification…" : "Enregistrer"}
        </Btn>
      </Row>
      {note && <p style={note.ok ? s.rowNoteBlock : s.errorNote}>{note.ok ? "✓ " : ""}{note.text}</p>}
    </Section>
  );
}

const checkJimakuKey = async (key: string): Promise<boolean> =>
  (await sendMessage("jimaku:check", { key })).valid;
const checkOpenSubtitlesKey = async (key: string): Promise<boolean> =>
  (await sendMessage("opensubtitles:check", { key })).valid;

/** Jimaku: the Japanese subtitles of anime and Japanese titles that have none. */
function JimakuSettings(): JSX.Element {
  return (
    <ApiKeySettings
      id="jimaku"
      title="Sous-titres japonais (Jimaku)"
      label="Clé API Jimaku"
      load={getJimakuApiKey}
      store={saveJimakuApiKey}
      check={checkJimakuKey}
      refused="Clé refusée par Jimaku. Vérifiez-la sur votre page de compte."
      enabledNote="Clé enregistrée : les sous-titres japonais manquants seront installés automatiquement."
      lead={<>
        Quand une vidéo d’anime (Re:ANIME…) ou une vidéo japonaise de Netflix n’a pas de
        sous-titres japonais, SubJap peut les installer depuis Jimaku. Créez un compte gratuit sur{" "}
        <a href="https://jimaku.cc/login" target="_blank" rel="noreferrer" style={s.link}>jimaku.cc</a>,
        puis copiez la clé API depuis votre{" "}
        <a href="https://jimaku.cc/account" target="_blank" rel="noreferrer" style={s.link}>page de compte</a>.
      </>}
    />
  );
}

/** OpenSubtitles: the French or English translation of Japanese Netflix titles that have none. */
function OpenSubtitlesSettings(): JSX.Element {
  return (
    <ApiKeySettings
      id="opensubtitles"
      title="Traductions (OpenSubtitles)"
      label="Clé API OpenSubtitles"
      load={getOpenSubtitlesApiKey}
      store={saveOpenSubtitlesApiKey}
      check={checkOpenSubtitlesKey}
      refused="Clé refusée par OpenSubtitles. Vérifiez-la dans vos « API consumers »."
      enabledNote="Clé enregistrée : les traductions manquantes seront installées automatiquement."
      lead={<>
        Quand une vidéo japonaise de Netflix n’a ni traduction française ni anglaise, SubJap
        peut en installer une depuis OpenSubtitles (5 par jour). Créez un compte gratuit sur{" "}
        <a href="https://www.opensubtitles.com/" target="_blank" rel="noreferrer" style={s.link}>opensubtitles.com</a>,
        puis créez une clé dans vos{" "}
        <a href="https://www.opensubtitles.com/consumers" target="_blank" rel="noreferrer" style={s.link}>API consumers</a>.
      </>}
    />
  );
}

/**
 * One setting: its name and explanation on the left, its control on the right.
 * `note` reports the outcome of the row's action right under it.
 */
function Row(props: {
  label: string;
  children: React.ReactNode;
  hint?: string;
  note?: string;
}): JSX.Element {
  return (
    <div style={s.row} className="sj-row">
      <div style={s.rowLabel}>
        <span>{props.label}</span>
        {props.hint && <span style={s.rowHint}>{props.hint}</span>}
        {props.note && <span style={s.rowNote}>{props.note}</span>}
      </div>
      <div style={s.rowControl}>{props.children}</div>
    </div>
  );
}

function Toggle(props: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
}): JSX.Element {
  return (
    <label style={s.toggleWrap} className="sj-toggle">
      <input
        type="checkbox"
        role="switch"
        aria-label={props.label}
        style={s.toggle}
        checked={props.checked}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      <span
        style={{
          ...s.toggleTrack,
          backgroundColor: props.checked ? C.accent : C.panelBorder,
        }}
      >
        <span
          style={{
            ...s.toggleThumb,
            backgroundColor: props.checked ? C.bg : C.text,
            transform: props.checked ? "translateX(18px)" : "translateX(2px)",
          }}
        />
      </span>
    </label>
  );
}

function Btn(props: {
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  variant?: "primary" | "ghost" | "danger";
  style?: React.CSSProperties;
}): JSX.Element {
  const variant =
    props.variant === "danger"
      ? s.btnDanger
      : props.variant === "ghost"
        ? s.btnGhost
        : s.btnPrimary;
  return (
    <button
      style={{ ...s.btn, ...variant, ...(props.style ?? {}) }}
      onClick={props.onClick}
      disabled={props.disabled}
    >
      {props.children}
    </button>
  );
}

// ---------------------------------------------------------------------------
// App root: decide between onboarding wizard and settings panel
// ---------------------------------------------------------------------------

const App: React.FC = () => {
  const [onboarding, setOnboarding] = useState<OnboardingState | null>(null);
  const [forceOptions, setForceOptions] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const o = await getOnboardingState();
    setOnboarding(o);
  }, []);

  useEffect(() => {
    void refresh().catch((err: unknown) =>
      setError(err instanceof Error ? err.message : String(err)),
    );
  }, [refresh]);

  /** Reset onboarding state so the 3-step wizard shows again. */
  const startOnboarding = useCallback(async () => {
    setError(null);
    try {
      await resetOnboarding();
      await refresh();
      setForceOptions(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [refresh]);

  if (error) {
    return (
      <Page>
        <div style={{ color: C.red }}>Erreur : {error}</div>
      </Page>
    );
  }

  if (onboarding === null) {
    return (
      <Page>
        <div style={s.muted}>Chargement…</div>
      </Page>
    );
  }

  if (!onboarding.completed && !forceOptions) {
    return (
      <OnboardingWizard
        state={onboarding}
        setState={setOnboarding}
        onFinished={() => setForceOptions(true)}
      />
    );
  }

  return <SettingsPanel onStartOnboarding={() => void startOnboarding()} />;
};

function Page(props: { children: React.ReactNode; maxWidth?: number }): JSX.Element {
  return <div style={{ ...s.page, maxWidth: props.maxWidth ?? 720 }}>{props.children}</div>;
}

function Header(props: { children?: React.ReactNode }): JSX.Element {
  return (
    <header style={s.header}>
      <div style={s.brandLockup}>
        <span style={s.brandMark} aria-hidden="true">字</span>
        <div>
          <h1 style={s.logo}>SubJap</h1>
          <p style={s.tagline}>Du japonais vécu à l’écran au japonais retenu.</p>
        </div>
      </div>
      {props.children}
    </header>
  );
}

// ---------------------------------------------------------------------------
// Words already known: triage of the frequency list, batch after batch
// ---------------------------------------------------------------------------

/** Below this share of checked words, the learner is nearing their level. */
const KNOWN_TRIAGE_LEVEL_HINT_RATIO = 0.3;

function KnownWordsTriage(props: {
  /** Onboarding: ends the wizard, after saving the current batch or skipping. */
  onFinish?: () => void;
}): JSX.Element {
  const [batch, setBatch] = useState<KnownTriageBatch | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [focused, setFocused] = useState<string | null>(null);
  const [status, setStatus] = useState<"syncing" | "loading" | "ready" | "saving">("syncing");
  const [validated, setValidated] = useState(0);
  const [nearLevel, setNearLevel] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const container = useRef<HTMLDivElement>(null);

  const loadBatch = useCallback(async () => {
    setStatus("loading");
    const next = await sendMessage("knownTriage:batch", {});
    setBatch(next);
    setChecked(new Set(next.items.map((item) => item.key)));
    setFocused(null);
    setStatus("ready");
  }, []);

  useEffect(() => {
    void (async () => {
      // Words already acquired in Anki must not be offered.
      try {
        if ((await sendMessage("anki:status", {})).connected) {
          await sendMessage("anki:syncKnown", {});
        }
      } catch (err) {
        console.info("[SubJap] Anki sync before known-word triage unavailable:", err);
      }
      await loadBatch();
      // Opened from the popup link.
      if (location.hash === "#mots-connus") {
        setTimeout(() => container.current?.parentElement?.scrollIntoView({ block: "start" }), 300);
      }
    })().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : String(err));
      setStatus("ready");
    });
  }, [loadBatch]);

  const commit = useCallback(async () => {
    if (!batch) return;
    const { readings, count: selectedCount } = triageSelection(batch.items, checked);
    await sendMessage("knownTriage:commit", {
      keys: Object.keys(readings),
      readings,
      throughRank: batch.throughRank,
    });
    setValidated((count) => count + 1);
    setNearLevel(selectedCount < batch.items.length * KNOWN_TRIAGE_LEVEL_HINT_RATIO);
  }, [batch, checked]);

  const run = useCallback(async (action: () => Promise<void>) => {
    setStatus("saving");
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStatus("ready");
    }
  }, []);

  const toggle = (key: string): void => {
    setChecked((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const items = batch?.items ?? [];
  const allChecked = items.length > 0 && items.every((item) => checked.has(item.key));
  const busy = status !== "ready";

  return (
    <div ref={container}>
      {error && <div style={s.errorBox}>{error}</div>}
      {status === "syncing" ? (
        <p style={s.muted}>Synchronisation avec Anki…</p>
      ) : batch === null ? (
        <p style={s.muted}>Chargement…</p>
      ) : (
        <>
          {nearLevel && items.length > 0 && (
            <div style={s.noticeBox}>
              Vous approchez de votre niveau : la suite se fera en regardant.
            </div>
          )}
          {items.length === 0 ? (
            <p style={s.muted}>Toute la liste de fréquence JPDB a été triée.</p>
          ) : (
            <>
              <div style={s.triageHeader}>
                <span style={s.triageProgress}>
                  Liste de fréquence JPDB · {items.length} mot{items.length > 1 ? "s" : ""} à trier
                </span>
                <button
                  type="button"
                  style={s.textLink}
                  onClick={() =>
                    setChecked(allChecked ? new Set() : new Set(items.map((item) => item.key)))
                  }
                  disabled={busy}
                >
                  {allChecked ? "Tout décocher" : "Tout cocher"}
                </button>
              </div>
              <div style={s.triageList} onMouseLeave={() => setFocused(null)}>
                {items.map((item) => {
                  const known = checked.has(item.key);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="checkbox"
                      aria-checked={known}
                      style={{
                        ...s.triageRow,
                        ...(known ? s.triageRowKnown : s.triageRowUnknown),
                      }}
                      onClick={() => toggle(item.key)}
                      onMouseEnter={() => setFocused(item.key)}
                      onFocus={() => setFocused(item.key)}
                      onBlur={() => setFocused(null)}
                    >
                      <span
                        aria-hidden="true"
                        style={{ ...s.triageBox, ...(known ? s.triageBoxChecked : {}) }}
                      >
                        {known ? "✓" : ""}
                      </span>
                      <span style={s.triageWord}>{item.key}</span>
                      <span style={s.triageReading}>{item.reading ?? ""}</span>
                      <span style={s.triageMeaning}>
                        {focused === item.key ? item.meaning ?? "pas de définition" : ""}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
          <div style={s.btnRow}>
            {items.length > 0 && (
              <Btn
                onClick={() =>
                  void run(async () => {
                    await commit();
                    await loadBatch();
                  })
                }
                disabled={busy}
              >
                {status === "saving" ? "Enregistrement…" : "Valider et passer au lot suivant"}
              </Btn>
            )}
            {props.onFinish && (
              <Btn
                variant={items.length > 0 ? "ghost" : "primary"}
                onClick={() =>
                  void run(async () => {
                    if (items.length > 0) await commit();
                    props.onFinish?.();
                  })
                }
                disabled={busy}
              >
                {items.length > 0 ? "Valider et terminer ✓" : "Terminer ✓"}
              </Btn>
            )}
          </div>
          {props.onFinish && validated === 0 && items.length > 0 && (
            <button
              type="button"
              style={{ ...s.textLink, ...s.skipLink }}
              onClick={props.onFinish}
              disabled={busy}
            >
              Passer sans enregistrer
            </button>
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Onboarding wizard: stepper and mining-screen preview
// ---------------------------------------------------------------------------

const WIZARD_STEP_GROUPS: ReadonlyArray<{ label: string; steps: number[] }> = [
  { label: "Configuration", steps: [1, 2, 3, 4] },
  { label: "Découverte", steps: [5, 6, 7, 8, 9] },
];

/** Progress through the 4 setup steps, then the 5 explanation slides. */
function WizardStepper(props: { current: number }): JSX.Element {
  return (
    <div style={s.stepper} aria-label={`Étape ${props.current} sur 9`}>
      {WIZARD_STEP_GROUPS.map((group, groupIndex) => (
        <React.Fragment key={group.label}>
          {groupIndex > 0 && <div style={s.stepGroupSeparator} aria-hidden="true" />}
          <div style={{ ...s.stepGroup, flex: group.steps.length }}>
            <span style={s.stepGroupLabel}>{group.label}</span>
            <div style={s.stepGroupDots}>
              {group.steps.map((n, index) => (
                <React.Fragment key={n}>
                  <div
                    style={{
                      ...s.stepDot,
                      backgroundColor: props.current >= n ? C.accent : C.panelBorder,
                    }}
                    aria-current={props.current === n ? "step" : undefined}
                  >
                    {n}
                  </div>
                  {index < group.steps.length - 1 && <div style={s.stepLine} />}
                </React.Fragment>
              ))}
            </div>
          </div>
        </React.Fragment>
      ))}
    </div>
  );
}

const MINING_CALLOUTS: ReadonlyArray<readonly [string, React.ReactNode]> = [
  ["Corriger au clic", "le mot, la lecture, la phrase et la traduction se modifient directement"],
  ["Sens", "cochez celui qui correspond à la scène"],
  [
    "Scène",
    <>
      image et audio sont capturés automatiquement ; <MockKbd>Q</MockKbd> réécoute la phrase
    </>,
  ],
  [
    "IA (facultatif)",
    <>
      <MockKbd>I</MockKbd> ajoute la décomposition des kanjis, des synonymes et une association,
      si l’IA est configurée dans les réglages
    </>,
  ],
  [
    "Créer",
    <>
      <MockKbd>Ctrl+Entrée</MockKbd> envoie la carte dans Anki ; <MockKbd>Échap</MockKbd> ne
      ferme jamais la fenêtre, seule la croix ✕ la ferme
    </>,
  ],
];

const ANKI_CALLOUTS: ReadonlyArray<readonly [string, React.ReactNode]> = [
  ["Recto", "retrouvez le sens du mot, puis retournez la carte"],
  ["Verso", "le sens retenu au minage, puis la scène et vos notes"],
  [
    "Production orale (facultatif)",
    "crée une carte sœur avec l’anglais au recto et le japonais au verso",
  ],
  [
    "Raccourcis",
    <>
      <MockKbd>Q</MockKbd> rejoue la phrase (▶ au bout de la phrase), <MockKbd>W</MockKbd> (ou un clic) défloute la traduction
    </>,
  ],
  [
    "Notation au clavier",
    <>
      <MockKbd>&amp;</MockKbd> À revoir · <MockKbd>é</MockKbd> Difficile ·{" "}
      <MockKbd>&quot;</MockKbd> Correct · <MockKbd>&apos;</MockKbd> Facile
    </>,
  ],
];

function Callout(props: { n: number }): JSX.Element {
  return (
    <span style={s.callout} aria-hidden="true">
      {props.n}
    </span>
  );
}

/** Numbered explanations matching the callouts of a mock-up. */
function CalloutList(props: {
  items: ReadonlyArray<readonly [string, React.ReactNode]>;
}): JSX.Element {
  return (
    <ol style={s.calloutList}>
      {props.items.map(([title, text], index) => (
        <li key={title} style={s.calloutItem}>
          <Callout n={index + 1} />
          <div>
            <span style={s.lifecycleTitle}>{title}</span>
            <span style={s.legendText}> · {text}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Static, simplified replica of a comprehension card, front then back. */
function AnkiCardPreview(): JSX.Element {
  return (
    <div style={s.mock} role="img" aria-label="Aperçu d’une carte Anki, recto puis verso">
      <span style={s.mockLabel}>RECTO</span>
      <div style={{ ...s.mockSheet, ...s.mockFront }}>
        <span style={{ ...s.mockWord, color: C.text }}>大切</span>
        <span style={s.mockReading}>たいせつ</span>
        <span style={s.mockCornerCallout}>
          <Callout n={1} />
        </span>
      </div>

      <span style={s.mockLabel}>VERSO</span>
      <div style={s.mockSheet}>
        <div style={{ ...s.mockRow, justifyContent: "space-between" }}>
          <span style={s.mockWord}>大切</span>
          <span style={s.mockRow}>
            <span style={s.mockButton}>Activer la production orale</span>
            <Callout n={3} />
          </span>
        </div>
        <div style={{ ...s.mockRow, marginTop: 6 }}>
          <span>important · precious · valuable</span>
          <Callout n={2} />
        </div>
      </div>
      <div style={s.mockSheet}>
        <div style={{ ...s.mockImage, aspectRatio: "auto", height: 48 }}>Image de la scène</div>
        <div style={{ ...s.mockRow, ...s.mockSentence, marginTop: 6 }}>
          <span>
            これは<span style={{ color: MOCK_TARGET, fontWeight: 600 }}>大切</span>な本だ
          </span>
          <span style={{ ...s.mockButton, gap: 4, padding: "2px 4px", borderRadius: 999, fontSize: 12 }}>
            <span style={s.mockPlay}>▶</span>
            <MockKbd>Q</MockKbd>
          </span>
          <Callout n={4} />
        </div>
        <div style={{ ...s.mockRow, marginTop: 4 }}>
          <span style={{ ...s.mockTranslation, filter: "blur(3px)" }}>C’est un livre précieux.</span>
          <MockKbd>W</MockKbd>
        </div>
      </div>
      <div style={{ ...s.mockSheet, ...s.mockRow }}>
        <span style={s.mockLabel}>Notes</span>
        <span style={s.mockTranslation}>…</span>
      </div>

      <div style={{ ...s.mockFooter, justifyContent: "center", flexWrap: "wrap" }}>
        <span style={s.mockButton}>
          À revoir <MockKbd>&amp;</MockKbd>
        </span>
        <span style={s.mockButton}>
          Difficile <MockKbd>é</MockKbd>
        </span>
        <span style={s.mockButton}>
          Correct <MockKbd>&quot;</MockKbd>
        </span>
        <span style={s.mockButton}>
          Facile <MockKbd>&apos;</MockKbd>
        </span>
        <Callout n={5} />
      </div>
    </div>
  );
}

function MockKbd(props: { children: React.ReactNode; onAccent?: boolean }): JSX.Element {
  return (
    <span
      style={{
        ...s.mockKbd,
        ...(props.onAccent ? { borderColor: "rgba(12,13,16,0.35)", color: C.bg } : {}),
      }}
    >
      {props.children}
    </span>
  );
}

/** A popover button named in running text, styled like the real one. */
function UiButton(props: { children: React.ReactNode; variant?: "mine" }): JSX.Element {
  return (
    <span
      style={{
        ...s.uiButton,
        ...(props.variant === "mine" ? s.uiButtonMine : {}),
      }}
    >
      {props.children}
    </span>
  );
}

/** A player frame: hovering a subtitle word opens its popover with « Miner ». */
function MinePreview(): JSX.Element {
  return (
    <div
      style={s.minePlayer}
      role="img"
      aria-label="Aperçu : survol d’un mot du sous-titre et bouton Miner"
    >
      <div style={s.minePopover}>
        <div style={s.mockRow}>
          <span style={{ ...s.mockWord, color: C.text, fontSize: 22 }}>怖い</span>
          <span style={s.mockReading}>こわい</span>
        </div>
        <div style={{ ...s.mockTranslation, marginTop: 4 }}>scary · frightening</div>
        <div style={s.minePopoverActions}>
          <span style={{ ...s.minePopoverBtn, ...s.mockSend, padding: "4px 8px" }}>Miner</span>
          <span style={{ ...s.minePopoverBtn, ...s.minePopoverQuiet }}>Connu ▾</span>
        </div>
      </div>
      <div style={s.mineSubtitle}>
        小雪ちゃん、何が
        <span style={s.mineTarget}>
          怖い
          <svg style={s.mineCursor} width="16" height="22" viewBox="0 0 16 22" aria-hidden="true">
            <path
              d="M1 1 L1 17 L5 13 L8 20 L11 18.6 L8 12 L14 12 Z"
              fill="#ffffff"
              stroke="#0c0d10"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        の？
      </div>
    </div>
  );
}

/** Static, simplified replica of the « Créer une carte » dialog with numbered callouts. */
function MiningPreview(): JSX.Element {
  return (
    <div style={s.mock} role="img" aria-label="Aperçu de l’écran Créer une carte">
      <div style={s.mockHeader}>
        <span>
          <span style={s.mockTitle}>Créer une carte</span>
          <span style={s.mockSource}>Mon anime · épisode 3</span>
        </span>
        <span style={s.mockSource}>✕</span>
      </div>

      <div style={s.mockSheet}>
        <div style={s.mockRow}>
          <span style={s.mockWord}>大切</span>
          <span style={s.mockReading}>たいせつ</span>
          <Callout n={1} />
        </div>
        <div style={{ ...s.mockRow, ...s.mockDefinitions }}>
          <span style={s.mockSense}>✓ important · precious · valuable</span>
          <span style={{ ...s.mockSense, ...s.mockSenseOff }}>careful</span>
          <Callout n={2} />
        </div>
      </div>

      <div style={{ ...s.mockSheet, ...s.mockScene }}>
        <div style={s.mockImage}>Image de la scène</div>
        <div>
          <div style={s.mockSentence}>
            これは<span style={{ color: MOCK_TARGET, fontWeight: 600 }}>大切</span>な本だ
          </div>
          <div style={{ ...s.mockRow, margin: "6px 0" }}>
            <span style={s.mockButton}>
              ▶ Phrase <MockKbd>Q</MockKbd>
            </span>
            <Callout n={3} />
          </div>
          <div style={s.mockTranslation}>C’est un livre précieux.</div>
        </div>
      </div>

      <div style={{ ...s.mockSheet, ...s.mockRow, justifyContent: "space-between" }}>
        <span style={s.mockLabel}>Notes</span>
        <span style={s.mockRow}>
          <span style={s.mockButton}>
            Enrichir avec l’IA <MockKbd>I</MockKbd>
          </span>
          <Callout n={4} />
        </span>
      </div>

      <div style={s.mockFooter}>
        <span style={{ ...s.mockButton, ...s.mockSend }}>
          Créer dans Anki <MockKbd onAccent>Ctrl+Entrée</MockKbd>
        </span>
        <Callout n={5} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Onboarding wizard (4 setup steps, then 5 explanation slides)
// ---------------------------------------------------------------------------

function OnboardingWizard(props: {
  state: OnboardingState;
  setState: React.Dispatch<React.SetStateAction<OnboardingState | null>>;
  onFinished: () => void;
}): JSX.Element {
  const { state } = props;
  const [dict, setDict] = useState<DictStatus | null>(null);
  const [anki, setAnki] = useState<AnkiStatus | null>(null);
  const [options, setOptions] = useState<OverlayOptions>(DEFAULT_OPTIONS);
  const [downloading, setDownloading] = useState(false);
  const [checkingAnki, setCheckingAnki] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Explanation screens shown once the four steps are done. */
  const [endScreen, setEndScreen] = useState<"colors" | "mine" | "mining" | "anki" | "ready" | null>(null);

  const step = Math.min(state.currentStep + 1, 4);

  const refreshStatus = useCallback(async () => {
    try {
      const [d, a, o] = await Promise.all([
        sendMessage("dict:status", {}),
        sendMessage("anki:status", {}),
        getOptions(),
      ]);
      setDict(d);
      setAnki(a);
      setOptions(o);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const advanceTo = useCallback(
    async (nextStep: number) => {
      const next = { ...props.state, currentStep: nextStep };
      props.setState(next);
      await saveOnboardingState(next);
    },
    [props],
  );

  const installDictionary = useCallback(async () => {
    setDownloading(true);
    setError(null);
    try {
      const result = await sendMessage("dict:download", {});
      if (!result || typeof result.count !== "number") {
        throw new Error("Réponse invalide du service worker");
      }
      setDict({ count: result.count, installed: true });
      await completeDictionaryStep();
      await advanceTo(1);
      await refreshStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDownloading(false);
    }
  }, [advanceTo, refreshStatus]);

  const checkAnki = useCallback(async () => {
    setCheckingAnki(true);
    setError(null);
    try {
      const ok = await completeAnkiStep();
      const status = await sendMessage("anki:status", {});
      setAnki(status);
      if (ok) await advanceTo(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCheckingAnki(false);
    }
  }, [advanceTo]);

  const saveDisplayOptions = useCallback(async () => {
    setError(null);
    try {
      await completeOptionsStep(options);
      await advanceTo(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [advanceTo, options]);

  const finish = useCallback(async () => {
    setError(null);
    try {
      await completeKnownWordsStep();
      setAnki(await sendMessage("anki:status", {}));
      setEndScreen("colors");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const strong = (text: string): JSX.Element => (
    <strong style={{ color: C.text }}>{text}</strong>
  );

  if (endScreen === "colors") {
    return (
      <Page maxWidth={560}>
        <Header />
        <WizardStepper current={5} />
        <div style={s.card}>
          <h2 style={s.cardTitle}>5 · Les couleurs des mots</h2>

          <div style={s.lifecycle}>
            <span style={{ ...s.legendWord, color: C.unknownGrey }}>単語</span>
            <div>
              <div style={s.lifecycleTitle}>Inconnu</div>
            </div>

            <span style={{ ...s.legendWord, color: C.green, borderBottomColor: C.green }}>
              単語
            </span>
            <div>
              <div style={s.lifecycleTitle}>À miner en priorité</div>
              <div style={s.legendText}>
                Mot fréquent dans les anime et en conversation.
              </div>
            </div>

            <span
              style={{ ...s.legendWord, color: C.priorityBlue, borderBottomColor: C.priorityBlue }}
            >
              単語
            </span>
            <div>
              <div style={s.lifecycleTitle}>À miner selon vos envies</div>
              <div style={s.legendText}>
                Mot très fréquent dans une seule des deux listes.
              </div>
            </div>

            <span
              style={{
                ...s.legendWord,
                color: C.text,
                borderBottom: "3px dotted rgba(255, 255, 255, 0.9)",
              }}
            >
              単語
            </span>
            <div>
              <div style={s.lifecycleTitle}>En cours</div>
              <div style={s.legendText}>
                Carte de compréhension en apprentissage ou encore signalée selon le mode de pointillé choisi.
              </div>
            </div>

            <span style={{ ...s.legendWord, color: C.text }}>単語</span>
            <div>
              <div style={s.lifecycleTitle}>Mot connu</div>
            </div>
          </div>

          <p style={s.mutedSmall}>
            Le vert et le bleu n’apparaissent que si c’est le seul mot inconnu de la phrase.
            Ajustez la sélectivité du mining dans la fenêtre SubJap pour voir plus ou moins de suggestions.
          </p>

          {!anki?.connected && (
            <div style={s.warningBox}>
              Anki n’est pas connecté : <UiButton variant="mine">Miner</UiButton> ne crée pas de carte à réviser, donc
              aucun mot ne devient acquis par ce chemin. Utilisez <UiButton>Connu</UiButton>, ou
              connectez Anki dans les réglages.
            </div>
          )}

          <div style={s.btnRow}>
            <Btn onClick={() => setEndScreen("mine")}>Continuer</Btn>
          </div>
        </div>
      </Page>
    );
  }

  if (endScreen === "mine") {
    return (
      <Page maxWidth={560}>
        <Header />
        <WizardStepper current={6} />
        <div style={s.card}>
          <h2 style={s.cardTitle}>6 · Miner un mot</h2>
          <p style={s.muted}>
            Survolez un mot du sous-titre, puis cliquez sur <UiButton variant="mine">Miner</UiButton>.
          </p>
          <MinePreview />
          <p style={s.mutedSmall}>
            Cliquez sur <strong>Connu</strong> si vous connaissez le mot, ou sur la flèche pour
            choisir <strong>Ignorer</strong>. Cliquez sur le statut coché pour le retirer.
          </p>
          <div style={s.btnRow}>
            <Btn variant="ghost" onClick={() => setEndScreen("colors")}>
              Précédent
            </Btn>
            <Btn onClick={() => setEndScreen("mining")}>Continuer</Btn>
          </div>
        </div>
      </Page>
    );
  }

  if (endScreen === "mining") {
    return (
      <Page maxWidth={560}>
        <Header />
        <WizardStepper current={7} />
        <div style={s.card}>
          <h2 style={s.cardTitle}>7 · Créer une carte</h2>
          <p style={s.muted}>
            Après <UiButton variant="mine">Miner</UiButton>, cet écran prépare la carte Anki à partir de la scène.
          </p>
          <MiningPreview />
          <CalloutList items={MINING_CALLOUTS} />
          <div style={s.btnRow}>
            <Btn variant="ghost" onClick={() => setEndScreen("mine")}>
              Précédent
            </Btn>
            <Btn onClick={() => setEndScreen("anki")}>Continuer</Btn>
          </div>
        </div>
      </Page>
    );
  }

  if (endScreen === "anki") {
    return (
      <Page maxWidth={560}>
        <Header />
        <WizardStepper current={8} />
        <div style={s.card}>
          <h2 style={s.cardTitle}>8 · Dans Anki</h2>
          <p style={s.muted}>
            Vos cartes arrivent dans {strong("日本語::Vocabulaire::Compréhension")}.
          </p>
          <AnkiCardPreview />
          <CalloutList items={ANKI_CALLOUTS} />
          <div style={s.btnRow}>
            <Btn variant="ghost" onClick={() => setEndScreen("mining")}>
              Précédent
            </Btn>
            <Btn onClick={() => setEndScreen("ready")}>Continuer</Btn>
          </div>
        </div>
      </Page>
    );
  }

  if (endScreen === "ready") {
    return (
      <Page maxWidth={560}>
        <Header />
        <WizardStepper current={9} />
        <div style={s.card}>
          <h2 style={s.cardTitle}>9 · SubJap est prêt</h2>
          <h3 style={s.guideTitle}>Raccourcis</h3>
          <div style={s.legend}>
            {SHORTCUTS.map(([key, label]) => (
              <React.Fragment key={key}>
                <kbd style={s.kbd}>{key}</kbd>
                <span style={s.legendText}>{label}</span>
              </React.Fragment>
            ))}
          </div>

          <h3 style={s.guideTitle}>Commencer</h3>
          <div style={s.siteRow}>
            {VIDEO_SITES.map(([label, url], index) => (
              <Btn
                key={url}
                variant={index === 0 ? "primary" : "ghost"}
                style={s.siteBtn}
                onClick={() => {
                  void chrome.tabs.create({ url });
                }}
              >
                {label}
              </Btn>
            ))}
          </div>

          <div style={s.navRow}>
            <Btn variant="ghost" onClick={() => setEndScreen("anki")}>
              Précédent
            </Btn>
            <Btn variant="ghost" onClick={props.onFinished}>
              Voir les réglages
            </Btn>
          </div>
        </div>
      </Page>
    );
  }

  return (
    <Page maxWidth={560}>
      <Header />
      <WizardStepper current={step} />

      {error && <div style={s.errorBox}>{error}</div>}

      {step === 1 && (
        <div style={s.card}>
          <h2 style={s.cardTitle}>1 · Dictionnaire</h2>
          <p style={s.muted}>
            SubJap a besoin d'un dictionnaire japonais → anglais pour afficher les définitions au
            clic (~22 000 mots courants).
          </p>
          {dict?.installed ? (
            <p style={s.statusOk}>
              ✓ Dictionnaire installé : {dict.count.toLocaleString()} entrées
            </p>
          ) : (
            <>
              <Btn onClick={() => void installDictionary()} disabled={downloading}>
                {downloading ? "Téléchargement…" : "Installer le dictionnaire (~22k mots)"}
              </Btn>
              <p style={s.mutedSmall}>
                Environ 1,4 Mo à télécharger. Cette étape peut prendre quelques secondes.
              </p>
            </>
          )}
          <div style={s.btnRow}>
            {dict?.installed ? (
              <Btn
                onClick={() => {
                  void completeDictionaryStep().then(() => advanceTo(1));
                }}
              >
                Continuer
              </Btn>
            ) : (
              <Btn
                variant="ghost"
                onClick={() => {
                  void advanceTo(1);
                }}
              >
                Passer pour l'instant
              </Btn>
            )}
          </div>
        </div>
      )}

      {step === 2 && (
        <div style={s.card}>
          <h2 style={s.cardTitle}>2 · Anki</h2>
          <p style={s.muted}>
            Optionnel — AnkiConnect (port 8765) permet d'envoyer vos cartes de vocabulaire vers
            Anki. Détecté automatiquement si Anki est ouvert.
          </p>
          {anki === null ? (
            <p style={s.muted}>Vérification…</p>
          ) : anki.connected ? (
            <>
              <p style={s.statusOk}>
                ✓ AnkiConnect détecté, {anki.deckNames.length}{" "}
                {anki.deckNames.length > 1 ? "decks" : "deck"}
              </p>
              <p style={s.mutedSmall}>
                SubJap va créer dans Anki le deck 日本語::Vocabulaire et son type de note.
              </p>
            </>
          ) : (
            <p style={s.statusProblem}>
              AnkiConnect introuvable. Ouvrez Anki (avec le module AnkiConnect), puis vérifiez à
              nouveau, ou passez cette étape.
            </p>
          )}
          <div style={s.btnRow}>
            {anki?.connected ? (
              <Btn onClick={() => void checkAnki()}>Continuer</Btn>
            ) : (
              <Btn onClick={() => void checkAnki()} disabled={checkingAnki}>
                {checkingAnki ? "Vérification…" : "Vérifier la connexion"}
              </Btn>
            )}
            <Btn
              variant="ghost"
              onClick={() => {
                void skipAnkiStep().then(() => advanceTo(2));
              }}
            >
              Passer
            </Btn>
          </div>
        </div>
      )}

      {step === 3 && (
        <div style={s.card}>
          <h2 style={s.cardTitle}>3 · Affichage par défaut</h2>
          <p style={s.muted}>Ces réglages sont modifiables à tout moment.</p>
          <div style={s.row}>
            <div style={s.rowLabel}>
              <span>Taille des sous-titres</span>
              <span style={s.rowHint}>suit la taille du lecteur</span>
            </div>
            <div style={s.rowControl}>
              <div style={s.inputGroup}>
                <input
                  type="range"
                  min={SUBTITLE_SCALE_MIN}
                  max={SUBTITLE_SCALE_MAX}
                  step={10}
                  value={options.subtitleScale}
                  style={s.range}
                  onChange={(e) =>
                    setOptions({ ...options, subtitleScale: Number(e.target.value) })
                  }
                />
                <span style={s.inputSuffix}>{options.subtitleScale} %</span>
              </div>
            </div>
          </div>
          <SubtitlePreview scale={options.subtitleScale} showFurigana={options.showFurigana} />
          <div style={s.row}>
            <div style={s.rowLabel}>
              <span>Furigana</span>
              <span style={s.rowHint}>lecture en kana au-dessus des kanji</span>
            </div>
            <div style={s.rowControl}>
              <Toggle
                checked={options.showFurigana}
                onChange={(v) => setOptions({ ...options, showFurigana: v })}
              />
            </div>
          </div>
          <div style={s.row}>
            <div style={s.rowLabel}>
              <span>Phrases connues</span>
              <span style={s.rowHint}>
                tous les mots connus ou ignorés · survol ou X : japonais d'abord, puis traduction
              </span>
            </div>
            <div style={s.rowControl}>
              <select
                value={options.knownSentenceSubtitles}
                style={s.select}
                onChange={(e) =>
                  setOptions({
                    ...options,
                    knownSentenceSubtitles:
                      e.target.value === "hide-translation" || e.target.value === "hide-all"
                        ? e.target.value
                        : "show",
                  })
                }
              >
                <option value="show">Tout afficher</option>
                <option value="hide-translation">Masquer la traduction</option>
                <option value="hide-all">Masquer japonais et traduction (écoute)</option>
              </select>
            </div>
          </div>
          <div style={s.btnRow}>
            <Btn onClick={() => void saveDisplayOptions()}>Continuer</Btn>
          </div>
        </div>
      )}

      {step === 4 && (
        <div style={s.card}>
          <h2 style={s.cardTitle}>4 · Mots déjà connus</h2>
          <p style={s.muted}>
            Facultatif — Vous connaissez déjà du japonais ? Indiquez les mots fréquents que vous
            connaissez : SubJap ne grisera que les vrais inconnus. Vous pourrez y revenir à tout
            moment dans les réglages, section « Mots déjà connus ».
          </p>
          <KnownWordsTriage onFinish={() => void finish()} />
        </div>
      )}
    </Page>
  );
}

// ---------------------------------------------------------------------------
// Settings panel (onboarding complete)
// ---------------------------------------------------------------------------

/** Word to type before "Tout effacer" runs: Enter alone must never erase. */
const RESET_CONFIRMATION_WORD = "effacer";

function isResetConfirmed(typed: string | null): boolean {
  return typed?.trim().toLowerCase() === RESET_CONFIRMATION_WORD;
}

function ImmersionSettings(): JSX.Element {
  const { progress, reminder, busy, notice, error, act } = useImmersionReport("options");
  const p = progress;
  const delayed = reminder && reminder > Date.now()
    ? "Rappel reporté au " + new Date(reminder).toLocaleDateString("fr-FR") + "."
    : undefined;
  return (
    <>
      <Row
        label="Rappel du premier bilan du pointillé"
        hint="Dans la popup de ce profil uniquement, une fois les quatre objectifs atteints. L’export du bilan complet désactive le rappel."
        note={delayed}
      >
        <Toggle label="Rappel du premier bilan du pointillé" checked={reminder !== null}
          onChange={checked => void act(checked ? "enable" : "disable")} />
      </Row>
      <Row
        label="Statistiques d’immersion"
        hint="Fichier JSON local avec les mots étudiés et leurs compteurs, sans les phrases ni les vidéos. Export possible à tout moment."
        note={p && [
          p.dotted + "/" + TARGETS.dotted + " rencontres pointillées",
          p.words + "/" + TARGETS.words + " mots distincts",
          p.days + "/" + TARGETS.days + " jours",
          p.mixed + "/" + TARGETS.mixed + " rencontres pointillées en présence d’un inconnu",
        ].join(" · ")}
      >
        <Btn variant="ghost" disabled={busy} onClick={() => void act("export")}>Exporter les données</Btn>
      </Row>
      {(error || notice) && <p role="status" style={s.rowHint}>{error || notice}</p>}
    </>
  );
}

function SettingsPanel(props: { onStartOnboarding: () => void }): JSX.Element {
  const [dict, setDict] = useState<DictStatus | null>(null);
  const [anki, setAnki] = useState<AnkiStatus | null>(null);
  const [options, setOptions] = useState<OverlayOptions | null>(null);
  const [adaptive, setAdaptive] = useState(false);
  const [pack, setPack] = useState<JmdictPack>(JMDICT_PACKS[0]);
  const [downloading, setDownloading] = useState(false);
  const [checkingAnki, setCheckingAnki] = useState(false);
  const [settingUpAnki, setSettingUpAnki] = useState(false);
  const [syncingAnki, setSyncingAnki] = useState(false);
  const [ankiSyncNote, setAnkiSyncNote] = useState<string | null>(null);
  const [ankiNote, setAnkiNote] = useState<{ deckName: string; modelName: string } | null>(null);
  const [aiPrompt, setAiPrompt] = useState<string | null>(null);
  const [sentencePrompt, setSentencePrompt] = useState<string | null>(null);
  const [savingAiPrompt, setSavingAiPrompt] = useState(false);
  const [resetting, setResetting] = useState(false);
  /** « Réinitialiser ce PC » waits for its confirmation. */
  const [deviceResetArmed, setDeviceResetArmed] = useState(false);
  /** Typed confirmation of "Tout effacer"; null while the button is not armed. */
  const [resetConfirmation, setResetConfirmation] = useState<string | null>(null);
  const [accountSync, setAccountSync] = useState<MessageResult<"sync:status"> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  /** « Réglage enregistré » shows briefly after each save. */
  const [savedVisible, setSavedVisible] = useState(false);
  /** The triage list is long: unfolded on demand, or when opened from the popup. */
  const [triageOpen, setTriageOpen] = useState(() => location.hash === "#mots-connus");
  const visibleSection = useVisibleSection(SETTINGS_SECTION_IDS, options !== null);

  useEffect(() => {
    if (savedAt === null) return;
    setSavedVisible(true);
    const timer = setTimeout(() => setSavedVisible(false), SAVED_TOAST_MS);
    return () => clearTimeout(timer);
  }, [savedAt]);

  const refresh = useCallback(async () => {
    try {
      const [d, a, o, ai, adaptiveMode] = await Promise.all([
        sendMessage("dict:status", {}),
        sendMessage("anki:status", {}),
        getOptions(),
        getAiSettings(),
        adaptiveDotsEnabled(),
      ]);
      setAdaptive(adaptiveMode);
      setDict(d);
      setAnki(a);
      setOptions(o);
      setAiPrompt(ai.enrichmentPrompt);
      setSentencePrompt(ai.sentencePrompt);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  /** Save both prompts at once; `reset` restores one of them to its original text. */
  const saveAiPrompts = useCallback(
    async (reset?: keyof AiSettings) => {
      const partial: Partial<AiSettings> = {
        enrichmentPrompt: reset === "enrichmentPrompt" ? DEFAULT_ENRICHMENT_PROMPT : aiPrompt ?? undefined,
        sentencePrompt: reset === "sentencePrompt" ? DEFAULT_SENTENCE_PROMPT : sentencePrompt ?? undefined,
      };
      if (!partial.enrichmentPrompt?.trim() || !partial.sentencePrompt?.trim()) {
        setError("Le prompt ne peut pas être vide.");
        return;
      }
      setSavingAiPrompt(true);
      setError(null);
      try {
        const next = await saveAiSettings(partial);
        setAiPrompt(next.enrichmentPrompt);
        setSentencePrompt(next.sentencePrompt);
        setSavedAt(Date.now());
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setSavingAiPrompt(false);
      }
    },
    [aiPrompt, sentencePrompt],
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // The account copy changes as words are marked here or on another PC.
  useEffect(() => {
    const load = (): void => {
      void sendMessage("sync:status", {})
        .then(setAccountSync)
        .catch(() => setAccountSync(null));
    };
    load();
    const onChange = (
      changes: Record<string, chrome.storage.StorageChange>,
      area: string,
    ): void => {
      if (area === "sync" || changes[SYNC_ERROR_STORAGE_KEY]) load();
    };
    chrome.storage.onChanged.addListener(onChange);
    return () => chrome.storage.onChanged.removeListener(onChange);
  }, []);

  async function setDotMode(next: boolean): Promise<void> {
    try {
      await chrome.storage.local.set({ [ADAPTIVE_DOTS_KEY]: next });
      setAdaptive(next);
      setSavedAt(Date.now());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  /** Save a partial options update and refresh the local state. */
  const updateOptions = useCallback(async (partial: Partial<OverlayOptions>) => {
    try {
      const next = await saveOptions(partial);
      setOptions(next);
      setSavedAt(Date.now());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const installDictionary = useCallback(async () => {
    setDownloading(true);
    setError(null);
    try {
      const result = await sendMessage("dict:download", { url: pack.url });
      if (!result || typeof result.count !== "number") {
        throw new Error("Réponse invalide du service worker");
      }
      setDict({ count: result.count, installed: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDownloading(false);
    }
  }, [pack.url]);

  const checkAnki = useCallback(async () => {
    setCheckingAnki(true);
    setError(null);
    try {
      const status = await sendMessage("anki:status", {});
      setAnki(status);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCheckingAnki(false);
    }
  }, []);

  const setupAnki = useCallback(async () => {
    setSettingUpAnki(true);
    setError(null);
    try {
      // Creates the vocabulary subdecks, presets and two-card model (idempotent).
      const result = await sendMessage("anki:setup", {});
      const status = await sendMessage("anki:status", {});
      setAnki(status);
      setAnkiNote(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSettingUpAnki(false);
    }
  }, []);

  const syncAnki = useCallback(async () => {
    setSyncingAnki(true);
    setError(null);
    try {
      const result = await sendMessage("anki:syncKnown", {});
      setAnkiSyncNote(
        `${result.imported} états Anki lus · ${result.changed} modifiés · ${result.removed} retirés`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSyncingAnki(false);
    }
  }, []);

  const resetData = useCallback(async (scope: "device" | "everywhere") => {
    setResetting(true);
    setError(null);
    try {
      await sendMessage("data:reset", { scope });
      setResetConfirmation(null);
      setDeviceResetArmed(false);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setResetting(false);
    }
  }, [refresh]);

  return (
    <Page maxWidth={980}>
      <Header />
      <div className="sj-settings">
        <nav className="sj-settings-nav" aria-label="Sections des réglages">
          {SETTINGS_SECTIONS.map((section) => {
            const current = section.id === visibleSection;
            return (
              <a
                key={section.id}
                href={`#${section.id}`}
                aria-current={current ? "location" : undefined}
                style={current ? { ...s.navLink, ...s.navLinkCurrent } : s.navLink}
              >
                {section.title}
              </a>
            );
          })}
        </nav>
        <main style={s.settingsMain}>
          <Section title="Affichage des sous-titres" id="affichage">
            {options && (
              <>
                <SubtitlePreview scale={options.subtitleScale} showFurigana={options.showFurigana} />
                <Row label="Taille" hint="Proportionnelle à la taille du lecteur.">
                  <div style={s.inputGroup}>
                    <input
                      type="range"
                      min={SUBTITLE_SCALE_MIN}
                      max={SUBTITLE_SCALE_MAX}
                      step={10}
                      value={options.subtitleScale}
                      aria-label="Taille des sous-titres"
                      style={s.range}
                      onChange={(e) => void updateOptions({ subtitleScale: Number(e.target.value) })}
                    />
                    <span style={s.inputSuffix}>{options.subtitleScale} %</span>
                  </div>
                </Row>
                <Row label="Furigana">
                  <Toggle
                    label="Furigana"
                    checked={options.showFurigana}
                    onChange={(v) => void updateOptions({ showFurigana: v })}
                  />
                </Row>
                <Row
                  label="Pointiller les mots en cours"
                  hint="Les mots pointillés restent connus. Les cartes en apprentissage ou en réapprentissage sont toujours signalées."
                >
                  <Toggle
                    label="Pointiller les mots en cours"
                    checked={options.markYoungWords}
                    onChange={(v) => void updateOptions({ markYoungWords: v })}
                  />
                </Row>
                {options.markYoungWords && (
                  <Row
                    label="Mode du pointillé"
                    hint="Ce choix reste sur ce profil. Il s’applique à la prochaine synchronisation Anki."
                    note={adaptive
                      ? `Le pointillé reste visible pour tout intervalle inférieur à ${ADAPTIVE_DOTS.minimumInterval} jours. De ${ADAPTIVE_DOTS.minimumInterval} à ${ADAPTIVE_DOTS.maximumInterval - 1} jours, il disparaît après ${ADAPTIVE_DOTS.contexts} répliques distinctes sur au moins ${ADAPTIVE_DOTS.days} jours. Dès ${ADAPTIVE_DOTS.maximumInterval} jours, il disparaît même sans rencontre.`
                      : undefined}
                  >
                    <select
                      aria-label="Mode du pointillé"
                      style={s.select}
                      value={adaptive ? "adaptive" : "fixed"}
                      onChange={e => void setDotMode(e.target.value === "adaptive")}
                    >
                      <option value="fixed">Seuil fixe</option>
                      <option value="adaptive">Adaptatif (expérimental)</option>
                    </select>
                  </Row>
                )}
                {options.markYoungWords && !adaptive && (
                  <Row
                    label="Seuil du pointillé"
                    hint="Intervalle de la carte de compréhension. Appliqué à la prochaine synchronisation Anki."
                  >
                    <select
                      aria-label="Seuil du pointillé"
                      style={s.select}
                      value={options.youngIntervalDays}
                      onChange={(e) => void updateOptions({ youngIntervalDays: Number(e.target.value) })}
                    >
                      {YOUNG_INTERVALS.map((days) => (
                        <option key={days} value={days}>{days} jours</option>
                      ))}
                    </select>
                  </Row>
                )}
                <Row
                  label="Traduction"
                  hint="Le japonais reste principal. Si la langue choisie manque, l’autre sert de repli."
                >
                  <select
                    value={options.secondarySubtitleLanguage}
                    aria-label="Traduction"
                    style={s.select}
                    onChange={(e) =>
                      void updateOptions({
                        secondarySubtitleLanguage:
                          e.target.value === "en" || e.target.value === "none"
                            ? e.target.value
                            : "fr",
                      })
                    }
                  >
                    {SECONDARY_LANGUAGE_CHOICES.map((choice) => (
                      <option key={choice.value} value={choice.value}>{choice.label}</option>
                    ))}
                  </select>
                </Row>
                <Row
                  label="Phrases connues"
                  hint="Phrases dont tous les mots sont connus ou ignorés. Survol ou X : le japonais d’abord, puis la traduction."
                >
                  <select
                    value={options.knownSentenceSubtitles}
                    aria-label="Phrases connues"
                    style={s.select}
                    onChange={(e) =>
                      void updateOptions({
                        knownSentenceSubtitles:
                          e.target.value === "hide-translation" || e.target.value === "hide-all"
                            ? e.target.value
                            : "show",
                      })
                    }
                  >
                    {KNOWN_SENTENCE_CHOICES.map((choice) => (
                      <option key={choice.value} value={choice.value}>{choice.label}</option>
                    ))}
                  </select>
                </Row>
                {options.knownSentenceSubtitles !== "show" && (
                  <Row
                    label={PAUSE_AFTER_HIDDEN_SENTENCE_LABEL}
                    hint="La vidéo s’arrête à la fin d’une phrase masquée : X révèle, S rejoue."
                  >
                    <Toggle
                      label={PAUSE_AFTER_HIDDEN_SENTENCE_LABEL}
                      checked={options.pauseAfterHiddenSentence}
                      onChange={(v) => void updateOptions({ pauseAfterHiddenSentence: v })}
                    />
                  </Row>
                )}
                {options.knownSentenceSubtitles !== "show" && options.pauseAfterHiddenSentence && (
                  <Row label={PAUSE_MIN_WORDS_LABEL} hint={PAUSE_MIN_WORDS_HINT}>
                    <div style={s.countStepper}>
                      <button
                        type="button"
                        style={s.countStepperButton}
                        aria-label="Moins de mots"
                        disabled={options.pauseMinMeaningfulWords <= PAUSE_MIN_MEANINGFUL_WORDS_MIN}
                        onClick={() =>
                          void updateOptions({
                            pauseMinMeaningfulWords: options.pauseMinMeaningfulWords - 1,
                          })
                        }
                      >
                        −
                      </button>
                      <span style={s.countStepperValue}>
                        {wordCountLabel(options.pauseMinMeaningfulWords)}
                      </span>
                      <button
                        type="button"
                        style={s.countStepperButton}
                        aria-label="Plus de mots"
                        disabled={options.pauseMinMeaningfulWords >= PAUSE_MIN_MEANINGFUL_WORDS_MAX}
                        onClick={() =>
                          void updateOptions({
                            pauseMinMeaningfulWords: options.pauseMinMeaningfulWords + 1,
                          })
                        }
                      >
                        +
                      </button>
                    </div>
                  </Row>
                )}
              </>
            )}
          </Section>

          <Section title="Mots déjà connus" id="mots-connus">
            <p style={s.sectionLead}>
              Indiquez les mots fréquents que vous connaissez déjà : SubJap ne grisera que les vrais inconnus.
            </p>
            {triageOpen ? (
              <KnownWordsTriage />
            ) : (
              <Btn variant="ghost" onClick={() => setTriageOpen(true)}>
                Trier les mots fréquents
              </Btn>
            )}
          </Section>

          <Section title="Anki" id="anki">
            <Row label="AnkiConnect" hint="Anki doit rester ouvert, avec le module AnkiConnect (port 8765).">
              {anki === null ? (
                <span style={s.muted}>…</span>
              ) : (
                <Status ok={anki.connected}>
                  {anki.connected
                    ? `Connecté, ${anki.deckNames.length} ${anki.deckNames.length > 1 ? "decks" : "deck"}`
                    : "Déconnecté"}
                </Status>
              )}
              <Btn variant="ghost" onClick={() => void checkAnki()} disabled={checkingAnki}>
                {checkingAnki ? "Vérification…" : "Vérifier"}
              </Btn>
            </Row>
            <Row
              label="Decks de vocabulaire"
              hint="Crée Compréhension et Production sous 日本語::Vocabulaire, puis met à jour le type de note Migaku Memory."
              note={ankiNote ? `✓ Deck « ${ankiNote.deckName} » et type de note « ${ankiNote.modelName} » prêts.` : undefined}
            >
              <Btn onClick={() => void setupAnki()} disabled={settingUpAnki || !anki?.connected}>
                {settingUpAnki ? "Configuration…" : "Configurer les decks"}
              </Btn>
            </Row>
            <Row
              label="États des mots depuis Anki"
              hint="Lit les tags KNOWN, IGNORED, UNKNOWN et LEARNING dans tous les decks. Automatique toutes les deux minutes pendant une vidéo."
              note={ankiSyncNote ? `✓ ${ankiSyncNote}` : undefined}
            >
              <Btn
                variant="ghost"
                onClick={() => void syncAnki()}
                disabled={syncingAnki || !anki?.connected}
              >
                {syncingAnki ? "Synchronisation…" : "Synchroniser maintenant"}
              </Btn>
            </Row>
          </Section>

          <JimakuSettings />

          <OpenSubtitlesSettings />

          <Section title="Dictionnaire" id="dictionnaire">
            <Row label="État">
              {dict === null ? (
                <span style={s.muted}>…</span>
              ) : (
                <Status ok={dict.installed}>
                  {dict.installed
                    ? `Installé, ${dict.count.toLocaleString("fr-FR")} entrées`
                    : "Non installé : les mots n’ont pas de définition"}
                </Status>
              )}
            </Row>
            <Row label="Pack" hint={pack.description}>
              <select
                value={pack.id}
                aria-label="Pack du dictionnaire"
                style={s.select}
                onChange={(e) => {
                  const found = JMDICT_PACKS.find((p) => p.id === e.target.value);
                  if (found) setPack(found);
                }}
              >
                {JMDICT_PACKS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <Btn
                variant={dict?.installed ? "ghost" : "primary"}
                onClick={() => void installDictionary()}
                disabled={downloading}
              >
                {downloading ? "Téléchargement…" : dict?.installed ? "Réinstaller" : "Installer"}
              </Btn>
            </Row>
          </Section>

          <Section title="Intelligence artificielle" id="ia">
            <p style={s.sectionLead}>
              Instructions utilisées par « Enrichir avec l’IA » pour rédiger les Notes d’une carte.
              Les variables entre doubles accolades sont remplacées pour chaque mot.
            </p>
            {aiPrompt !== null && (
              <>
                <textarea
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  spellCheck={false}
                  aria-label="Instructions d’enrichissement IA"
                  style={s.promptInput}
                />
                <p style={s.mutedSmall}>
                  Variables : <code style={s.code}>{"{{targetWord}}"}</code>{" "}
                  <code style={s.code}>{"{{targetReading}}"}</code>{" "}
                  <code style={s.code}>{"{{sentence}}"}</code>{" "}
                  <code style={s.code}>{"{{definitions}}"}</code>{" "}
                  <code style={s.code}>{"{{kanjiCandidates}}"}</code>
                </p>
                <div style={s.btnRow}>
                  <Btn onClick={() => void saveAiPrompts()} disabled={savingAiPrompt}>
                    {savingAiPrompt ? "Enregistrement…" : "Enregistrer les instructions"}
                  </Btn>
                  <Btn
                    variant="ghost"
                    onClick={() => void saveAiPrompts("enrichmentPrompt")}
                    disabled={savingAiPrompt}
                  >
                    Restaurer le texte d’origine
                  </Btn>
                </div>
              </>
            )}
            {sentencePrompt !== null && (
              <>
                <p style={s.sectionLead}>
                  Instructions utilisées par « Expliquer la phrase » (touche T pendant la vidéo) pour
                  découper un sous-titre en blocs et le traduire.
                </p>
                <textarea
                  value={sentencePrompt}
                  onChange={(e) => setSentencePrompt(e.target.value)}
                  spellCheck={false}
                  aria-label="Instructions d’explication de la phrase"
                  style={s.promptInput}
                />
                <p style={s.mutedSmall}>
                  Variables : <code style={s.code}>{"{{sentence}}"}</code>{" "}
                  <code style={s.code}>{"{{previous}}"}</code>{" "}
                  <code style={s.code}>{"{{next}}"}</code>{" "}
                  <code style={s.code}>{"{{readings}}"}</code>
                </p>
                <div style={s.btnRow}>
                  <Btn onClick={() => void saveAiPrompts()} disabled={savingAiPrompt}>
                    {savingAiPrompt ? "Enregistrement…" : "Enregistrer les instructions"}
                  </Btn>
                  <Btn
                    variant="ghost"
                    onClick={() => void saveAiPrompts("sentencePrompt")}
                    disabled={savingAiPrompt}
                  >
                    Restaurer le texte d’origine
                  </Btn>
                </div>
              </>
            )}
          </Section>

          <Section title="Données" id="donnees">
            <ImmersionSettings />
            <Row
              label="Fréquences des mots"
              hint="Anime favorise les mots présents dans plusieurs séries. La mention Jiten indique le rang d’une expression absente du classement par lexème. Conversation utilise le CEJC, téléchargé une fois sur ce PC."
            >
              <div>
                <a href="https://github.com/Ajatt-Tools/kitsunekko-mirror" target="_blank" rel="noreferrer" style={s.link}>
                  Anime · sous-titres Kitsunekko
                </a>
                <br />
                <a href="https://jiten.moe/frequency-dictionaries" target="_blank" rel="noreferrer" style={s.link}>
                  Jiten Anime · expressions et aide au choix de lecture
                </a>{" · "}
                <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer" style={s.link}>
                  CC BY-SA 4.0
                </a>
                <br />
                <a href="https://www2.ninjal.ac.jp/conversation/cejc/cejc-wc.html" target="_blank" rel="noreferrer" style={s.link}>
                  NINJAL · CEJC 2022.09
                </a>
              </div>
            </Row>
            <Row
              label="Synchronisation entre PC"
              hint="Connu, Ignorer, le tri des mots fréquents et l’affichage suivent votre compte Google. Chrome doit y être connecté, avec la synchronisation des extensions activée."
            >
              <AccountSyncStatus status={accountSync} />
            </Row>
            <Row
              label="Assistant de configuration"
              hint="Reprend les 4 étapes de configuration et les 5 écrans de découverte."
            >
              <Btn variant="ghost" onClick={props.onStartOnboarding}>
                Relancer l’assistant
              </Btn>
            </Row>
            <Row
              label="Réinitialiser ce PC"
              hint="Efface ce qui est stocké sur ce PC (cartes locales, « Plus tard », dictionnaire, instructions IA), puis récupère vos décisions et l’affichage depuis votre compte Google."
            >
              <Btn
                variant="ghost"
                onClick={() => {
                  setResetConfirmation(null);
                  setDeviceResetArmed(true);
                }}
                disabled={deviceResetArmed || resetting}
              >
                Réinitialiser ce PC
              </Btn>
            </Row>
            {deviceResetArmed && (
              <div style={s.resetConfirm}>
                <p style={s.resetConfirmText}>
                  Les cartes locales, la liste « Plus tard », le dictionnaire et les instructions IA
                  de ce PC seront perdus. Vos décisions Connu/Ignorer, le tri des mots fréquents et
                  l’affichage reviendront depuis votre compte Google. Vos autres PC ne changent pas.
                </p>
                <div style={s.btnRow}>
                  <Btn variant="danger" onClick={() => void resetData("device")} disabled={resetting}>
                    {resetting ? "Réinitialisation…" : "Réinitialiser"}
                  </Btn>
                  <Btn variant="ghost" onClick={() => setDeviceResetArmed(false)} disabled={resetting}>
                    Annuler
                  </Btn>
                </div>
              </div>
            )}
            <Row
              label="Tout effacer, y compris dans mon compte Google"
              hint="Comme la réinitialisation, et efface aussi du compte Google vos décisions, le tri et l’affichage : vos autres PC les perdent aussi."
            >
              <Btn
                variant="danger"
                onClick={() => {
                  setDeviceResetArmed(false);
                  setResetConfirmation("");
                }}
                disabled={resetConfirmation !== null || resetting}
              >
                Tout effacer
              </Btn>
            </Row>
            {resetConfirmation !== null && (
              <div style={s.resetConfirm}>
                <p style={s.resetConfirmText}>
                  Les décisions manuelles (Connu, Ignorer, mots déjà connus), le tri et l’affichage
                  seront effacés de votre compte Google : vos autres PC les perdront aussi. Les
                  cartes locales de ce PC seront perdues définitivement. Anki n’est pas modifié : ses
                  états reviendront à la prochaine synchronisation. Tapez
                  « {RESET_CONFIRMATION_WORD} » pour confirmer.
                </p>
                <div style={s.btnRow}>
                  <input
                    autoFocus
                    value={resetConfirmation}
                    placeholder={RESET_CONFIRMATION_WORD}
                    aria-label={`Tapez « ${RESET_CONFIRMATION_WORD} » pour confirmer`}
                    autoComplete="off"
                    spellCheck={false}
                    style={s.input}
                    onChange={(e) => setResetConfirmation(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setResetConfirmation(null);
                      if (e.key === "Enter" && isResetConfirmed(resetConfirmation) && !resetting) {
                        void resetData("everywhere");
                      }
                    }}
                  />
                  <Btn
                    variant="danger"
                    onClick={() => void resetData("everywhere")}
                    disabled={!isResetConfirmed(resetConfirmation) || resetting}
                  >
                    {resetting ? "Effacement…" : "Effacer définitivement"}
                  </Btn>
                  <Btn variant="ghost" onClick={() => setResetConfirmation(null)} disabled={resetting}>
                    Annuler
                  </Btn>
                </div>
              </div>
            )}
          </Section>
        </main>
      </div>

      {/* Feedback stays in view wherever the change was made on this long page. */}
      <div style={s.feedbackDock} aria-live="polite">
        {error ? (
          <div style={s.errorToast} role="alert">
            <span>{error}</span>
            <button style={s.toastClose} aria-label="Fermer le message" onClick={() => setError(null)}>
              ✕
            </button>
          </div>
        ) : savedVisible ? (
          <div style={s.savedToast}>✓ Réglage enregistré</div>
        ) : null}
      </div>
    </Page>
  );
}

/** What the Google account holds, and whether sending to it still works. */
function AccountSyncStatus(props: { status: MessageResult<"sync:status"> | null }): JSX.Element {
  const { status } = props;
  if (status === null) return <span style={s.muted}>…</span>;
  if (status.error) return <Status ok={false}>{status.error}</Status>;
  const ratio = status.quotaBytes > 0 ? status.bytesInUse / status.quotaBytes : 0;
  const percent = Math.round(ratio * 100);
  const space = status.bytesInUse > 0 && percent === 0 ? "moins de 1 %" : `${percent} %`;
  const words = `${status.words.toLocaleString("fr-FR")} ${status.words > 1 ? "mots" : "mot"}`;
  if (ratio >= SYNC_QUOTA_WARNING_RATIO) {
    return <Status ok={false}>{`${words}, ${space} de l’espace utilisé : bientôt plein`}</Status>;
  }
  return <Status ok>{`Synchronisé, ${words}, ${space} de l’espace utilisé`}</Status>;
}

/** A setting's state, readable without its colour: ✓ when fine, the danger tone otherwise. */
function Status(props: { ok: boolean; children: React.ReactNode }): JSX.Element {
  return (
    <span style={props.ok ? s.statusOk : s.statusProblem}>
      {props.ok ? "✓ " : ""}
      {props.children}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const s: Record<string, React.CSSProperties> = {
  page: {
    margin: "0 auto",
    padding: "40px 24px 96px",
    maxWidth: 720,
    color: C.text,
    fontFamily: "var(--sj-font)",
  },
  header: {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: 28,
  },
  brandLockup: {
    display: "flex",
    alignItems: "center",
    gap: 12,
  },
  brandMark: {
    display: "grid",
    placeItems: "center",
    width: 44,
    height: 36,
    borderRadius: 6,
    background: C.accent,
    color: C.bg,
    fontSize: 21,
    fontWeight: 700,
  },
  logo: {
    margin: 0,
    fontSize: 24,
    lineHeight: 1.1,
    fontWeight: 600,
    color: C.text,
  },
  tagline: {
    margin: "4px 0 0",
    fontSize: 12,
    color: C.muted,
  },
  card: {
    backgroundColor: C.panel,
    border: `1px solid ${C.panelBorder}`,
    borderRadius: 12,
    padding: 24,
  },
  cardTitle: {
    margin: "0 0 8px",
    fontSize: 18,
    fontWeight: 600,
  },
  // Continuous sections separated by a rule, not a stack of identical cards.
  // Title on the canvas, rows on one tonal panel: the space between two
  // panels marks a new section, the soft rule inside a panel a new row.
  section: {
    marginBottom: 44,
    scrollMarginTop: 24,
  },
  sectionTitle: {
    margin: "0 0 10px 2px",
    fontSize: 20,
    fontWeight: 600,
    lineHeight: 1.4,
    color: C.text,
  },
  sectionBody: {
    padding: "18px 22px",
    borderRadius: "var(--sj-radius-panel)",
    background: C.panel,
  },
  sectionLead: {
    maxWidth: "62ch",
    margin: "0 0 16px",
    color: C.muted,
    fontSize: "var(--sj-size-body)",
    lineHeight: 1.55,
  },
  settingsMain: {
    minWidth: 0,
  },
  navLink: {
    display: "block",
    padding: "6px 12px",
    borderRadius: "var(--sj-radius-control)",
    color: C.muted,
    fontSize: "var(--sj-size-compact)",
    textDecoration: "none",
  },
  /** The section being read: contrast, weight and a discreet vermilion mark. */
  navLinkCurrent: {
    background: C.panel,
    boxShadow: "inset 2px 0 0 var(--sj-accent)",
    color: C.text,
    fontWeight: 500,
  },
  row: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 24,
    padding: "14px 0",
    borderBottom: `1px solid ${C.hairlineSoft}`,
  },
  rowLabel: {
    display: "flex",
    flexDirection: "column",
    gap: 3,
    minWidth: 0,
    maxWidth: "46ch",
    fontSize: "var(--sj-size-body)",
  },
  rowHint: {
    fontSize: "var(--sj-size-label)",
    lineHeight: 1.45,
    color: C.muted,
  },
  rowNote: {
    marginTop: 2,
    fontSize: "var(--sj-size-label)",
    lineHeight: 1.45,
    color: C.text,
  },
  rowNoteBlock: {
    margin: "8px 0 0",
    fontSize: "var(--sj-size-label)",
    lineHeight: 1.45,
    color: C.text,
  },
  errorNote: {
    margin: "8px 0 0",
    fontSize: "var(--sj-size-label)",
    lineHeight: 1.45,
    color: C.red,
  },
  rowControl: {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    flexWrap: "wrap",
    gap: 8,
    flexShrink: 0,
  },
  statusOk: {
    color: C.text,
    fontSize: "var(--sj-size-compact)",
  },
  statusProblem: {
    color: C.red,
    fontSize: "var(--sj-size-compact)",
  },
  code: {
    padding: "1px 5px",
    borderRadius: 4,
    background: C.panelRaised,
    color: C.text,
    fontSize: "var(--sj-size-small)",
  },
  feedbackDock: {
    position: "fixed",
    left: "50%",
    bottom: 24,
    zIndex: 10,
    transform: "translateX(-50%)",
    maxWidth: "min(560px, calc(100vw - 32px))",
  },
  savedToast: {
    padding: "8px 14px",
    borderRadius: "var(--sj-radius-dense)",
    border: `1px solid ${C.panelBorder}`,
    background: C.panelRaised,
    color: C.text,
    fontSize: "var(--sj-size-compact)",
    boxShadow: "0 6px 8px rgba(0, 0, 0, 0.38)",
  },
  errorToast: {
    display: "flex",
    alignItems: "flex-start",
    gap: 12,
    padding: "10px 12px 10px 14px",
    borderRadius: "var(--sj-radius-dense)",
    border: `1px solid ${C.red}`,
    background: C.panelRaised,
    color: C.red,
    fontSize: "var(--sj-size-compact)",
    lineHeight: 1.45,
    wordBreak: "break-word",
    boxShadow: "0 6px 8px rgba(0, 0, 0, 0.38)",
  },
  toastClose: {
    flex: "0 0 auto",
    padding: "0 2px",
    border: "none",
    background: "transparent",
    color: C.text,
    fontFamily: "inherit",
    cursor: "pointer",
  },
  siteRow: {
    display: "grid",
    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
    gap: 10,
  },
  siteBtn: {
    width: "100%",
  },
  navRow: {
    display: "flex",
    justifyContent: "space-between",
    gap: 10,
    marginTop: 20,
    paddingTop: 14,
    borderTop: `1px solid ${C.panelBorder}`,
  },
  btnRow: {
    display: "flex",
    gap: 10,
    marginTop: 14,
    flexWrap: "wrap",
  },
  btn: {
    padding: "8px 14px",
    borderRadius: "var(--sj-radius-control)",
    fontFamily: "inherit",
    fontSize: "var(--sj-size-compact)",
    fontWeight: 500,
    whiteSpace: "nowrap",
    cursor: "pointer",
    border: "1px solid transparent",
  },
  btnPrimary: {
    backgroundColor: C.accent,
    color: C.bg,
    borderColor: C.accent,
  },
  btnGhost: {
    backgroundColor: "transparent",
    color: C.text,
    borderColor: C.panelBorder,
  },
  btnDanger: {
    backgroundColor: "transparent",
    color: C.red,
    borderColor: C.red,
  },
  input: {
    backgroundColor: C.input,
    color: C.text,
    border: `1px solid ${C.panelBorder}`,
    borderRadius: 6,
    padding: "6px 8px",
    fontSize: 13,
    minWidth: 200,
  },
  promptInput: {
    display: "block",
    width: "100%",
    minHeight: 360,
    boxSizing: "border-box",
    resize: "vertical",
    backgroundColor: C.input,
    color: C.text,
    border: `1px solid ${C.panelBorder}`,
    borderRadius: 6,
    padding: "10px 12px",
    fontSize: 13,
    lineHeight: 1.5,
    fontFamily: "ui-monospace, SFMono-Regular, Consolas, monospace",
  },
  select: {
    backgroundColor: C.input,
    color: C.text,
    border: `1px solid ${C.panelBorder}`,
    borderRadius: 6,
    padding: "6px 8px",
    fontSize: 13,
    minWidth: 200,
  },
  /** − value + control, like the popup's. */
  countStepper: {
    display: "flex",
    alignItems: "center",
    width: 200,
    border: `1px solid ${C.panelBorder}`,
    borderRadius: 6,
    backgroundColor: C.input,
    overflow: "hidden",
  },
  countStepperButton: {
    width: 40,
    height: 30,
    border: "none",
    background: "transparent",
    color: C.text,
    fontFamily: "inherit",
    fontSize: 15,
    cursor: "pointer",
  },
  countStepperValue: {
    flex: 1,
    textAlign: "center",
    fontSize: 13,
    color: C.text,
    fontVariantNumeric: "tabular-nums",
  },
  inputGroup: {
    display: "flex",
    alignItems: "center",
    gap: 8,
  },
  inputSuffix: {
    fontSize: 13,
    color: C.muted,
    minWidth: 44,
  },
  range: {
    width: 180,
    accentColor: C.accent,
  },
  preview: {
    position: "relative",
    width: "100%",
    aspectRatio: "16 / 9",
    // Lets the subtitle use cqh units, like the overlay uses the player height.
    containerType: "size",
    margin: "8px 0 16px",
    overflow: "hidden",
    borderRadius: 8,
    border: `1px solid ${C.panelBorder}`,
    background:
      "radial-gradient(ellipse at 30% 25%, #4b5d73 0%, transparent 55%), linear-gradient(165deg, #2a3442 0%, #151a21 60%, #0b0d10 100%)",
  } as React.CSSProperties,
  previewSubtitles: {
    position: "absolute",
    inset: 0,
    // Same bottom inset share as the overlay above the player's control bar.
    paddingBottom: "13cqh",
    display: "flex",
    flexDirection: "column",
    justifyContent: "flex-end",
    alignItems: "center",
    fontFamily: "'IBM Plex Sans JP', 'Yu Gothic UI', 'Hiragino Kaku Gothic ProN', Meiryo, sans-serif",
    textShadow:
      "0 0 0.08em #000, 0 0 0.2em rgba(0, 0, 0, 0.85), 0 0 0.2em rgba(0, 0, 0, 0.6), 0 0.04em 0.45em rgba(0, 0, 0, 0.65)",
  },
  previewJapanese: {
    fontWeight: 700,
    lineHeight: 1.2,
    textAlign: "center",
    padding: "0 0.24em 0.16em",
  },
  previewToken: {
    display: "inline-flex",
    flexDirection: "column",
    alignItems: "center",
    verticalAlign: "bottom",
    marginTop: "0.24em",
    paddingInline: "0.02em",
    borderBottom: "max(2px, 0.08em) solid transparent",
    whiteSpace: "nowrap",
  },
  previewFurigana: {
    fontSize: "0.45em",
    lineHeight: 1,
    marginBottom: "0.08em",
    color: "#ffffff",
    fontWeight: 500,
  },
  previewTranslation: {
    marginTop: "0.16em",
    padding: "0.08em 0.3em 0.12em",
    fontSize: "0.72em",
    fontWeight: 400,
    lineHeight: 1.3,
    color: "#ffffff",
    textAlign: "center",
  },
  toggleWrap: {
    position: "relative",
    display: "inline-flex",
    alignItems: "center",
    cursor: "pointer",
  },
  // Visually hidden but focusable: the track shows its focus (see index.html).
  toggle: {
    position: "absolute",
    width: 1,
    height: 1,
    margin: 0,
    opacity: 0,
  },
  toggleTrack: {
    width: 40,
    height: 22,
    borderRadius: 11,
    position: "relative",
    transition: "background-color 160ms var(--sj-ease)",
  },
  toggleThumb: {
    position: "absolute",
    top: 2,
    width: 18,
    height: 18,
    borderRadius: "50%",
    transition: "transform 160ms var(--sj-ease), background-color 160ms var(--sj-ease)",
  },
  stepper: {
    display: "flex",
    alignItems: "flex-end",
    gap: 12,
    marginBottom: 20,
  },
  stepGroup: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
    minWidth: 0,
  },
  stepGroupLabel: {
    color: C.muted,
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: "0.02em",
  },
  stepGroupDots: {
    display: "flex",
    alignItems: "center",
    gap: 6,
  },
  stepGroupSeparator: {
    alignSelf: "stretch",
    width: 1,
    backgroundColor: C.panelBorder,
  },
  calloutList: {
    listStyle: "none",
    margin: "16px 0 0",
    padding: 0,
    display: "grid",
    rowGap: 8,
  },
  calloutItem: {
    display: "grid",
    gridTemplateColumns: "auto 1fr",
    columnGap: 10,
    alignItems: "baseline",
  },
  callout: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    width: 18,
    height: 18,
    borderRadius: "50%",
    // Neutral, so callouts never read as the vermilion stepper or a state colour.
    backgroundColor: C.text,
    color: C.bg,
    fontSize: 11,
    fontWeight: 700,
    lineHeight: 1,
  },
  mock: {
    display: "grid",
    rowGap: 8,
    marginTop: 14,
    padding: "12px 14px",
    backgroundColor: C.bg,
    border: `1px solid ${C.panelBorder}`,
    borderRadius: 10,
    fontSize: 12,
    color: C.text,
  },
  mockHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "baseline",
  },
  mockTitle: {
    fontSize: 14,
    fontWeight: 600,
    marginRight: 8,
  },
  mockSource: {
    color: C.muted,
    fontSize: 11,
  },
  mockSheet: {
    padding: "10px 12px",
    backgroundColor: C.panel,
    border: `1px solid ${C.panelBorder}`,
    borderRadius: 8,
  },
  mockRow: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  mockWord: {
    color: MOCK_TARGET,
    fontSize: 26,
    fontWeight: 600,
    lineHeight: 1.2,
  },
  mockReading: {
    color: C.muted,
    fontSize: 14,
  },
  mockDefinitions: {
    marginTop: 8,
    paddingTop: 8,
    borderTop: `1px solid ${C.panelBorder}`,
  },
  mockSense: {
    padding: "2px 8px",
    border: `1px solid ${C.muted}`,
    borderRadius: 6,
    backgroundColor: C.panelRaised,
  },
  mockSenseOff: {
    borderColor: C.panelBorder,
    backgroundColor: "transparent",
    color: C.muted,
  },
  mockScene: {
    display: "grid",
    gridTemplateColumns: "110px minmax(0, 1fr)",
    columnGap: 12,
    alignItems: "start",
  },
  mockImage: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    aspectRatio: "16 / 9",
    border: `1px dashed ${C.panelBorder}`,
    borderRadius: 6,
    color: C.muted,
    fontSize: 10,
    textAlign: "center",
  },
  mockSentence: {
    fontSize: 17,
    lineHeight: 1.5,
  },
  mockTranslation: {
    color: C.muted,
    fontSize: 12,
  },
  mockPlay: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: 18,
    height: 18,
    borderRadius: "50%",
    backgroundColor: C.text,
    color: C.panelRaised,
    fontSize: 8,
  },
  mockButton: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "3px 8px",
    border: `1px solid ${C.panelBorder}`,
    borderRadius: 6,
    backgroundColor: C.panelRaised,
    fontWeight: 600,
  },
  mockKbd: {
    padding: "0 4px",
    border: `1px solid ${C.panelBorder}`,
    borderRadius: 3,
    color: C.muted,
    fontSize: 10,
    fontWeight: 500,
  },
  mockLabel: {
    color: C.muted,
    fontSize: 11,
    fontWeight: 600,
  },
  mockFooter: {
    display: "flex",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 8,
    paddingTop: 8,
    borderTop: `1px solid ${C.panelBorder}`,
  },
  mockFront: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 2,
    padding: "14px 12px",
  },
  mockCornerCallout: {
    position: "absolute",
    top: 8,
    right: 10,
  },
  uiButton: {
    display: "inline-block",
    padding: "0 6px",
    border: `1px solid ${C.panelBorder}`,
    borderRadius: 5,
    backgroundColor: C.panelRaised,
    color: C.text,
    fontSize: "0.92em",
    fontWeight: 600,
    lineHeight: 1.5,
    whiteSpace: "nowrap",
  },
  uiButtonMine: {
    backgroundColor: C.accent,
    borderColor: C.accent,
    color: C.bg,
  },
  minePlayer: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 10,
    marginTop: 14,
    padding: "16px 14px 22px",
    borderRadius: 8,
    border: `1px solid ${C.panelBorder}`,
    background:
      "radial-gradient(ellipse at 30% 25%, #4b5d73 0%, transparent 55%), linear-gradient(165deg, #2a3442 0%, #151a21 60%, #0b0d10 100%)",
  },
  minePopover: {
    width: 240,
    padding: "10px 12px",
    backgroundColor: C.panel,
    border: `1px solid ${C.panelBorder}`,
    borderRadius: 10,
    fontSize: 12,
    color: C.text,
    boxShadow: "0 8px 24px rgba(0, 0, 0, 0.45)",
  },
  minePopoverActions: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 6,
    marginTop: 8,
    paddingTop: 8,
    borderTop: `1px solid ${C.panelBorder}`,
  },
  minePopoverQuiet: {
    backgroundColor: "transparent",
  },
  minePopoverBtn: {
    padding: "4px 8px",
    border: `1px solid ${C.panelBorder}`,
    borderRadius: 6,
    backgroundColor: C.panelRaised,
    color: C.muted,
    textAlign: "center",
  },
  mineSubtitle: {
    fontFamily: "'IBM Plex Sans JP', 'Yu Gothic UI', 'Hiragino Kaku Gothic ProN', Meiryo, sans-serif",
    fontSize: 24,
    fontWeight: 700,
    color: "#ffffff",
    textShadow: "0 0 0.08em #000, 0 0 0.2em rgba(0, 0, 0, 0.85)",
  },
  mineTarget: {
    position: "relative",
    color: C.green,
    borderBottom: `2px solid ${C.green}`,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    borderRadius: 3,
  },
  mineCursor: {
    position: "absolute",
    left: "55%",
    top: "55%",
    filter: "drop-shadow(0 1px 2px rgba(0, 0, 0, 0.6))",
  },
  mockSend: {
    padding: "6px 12px",
    backgroundColor: C.accent,
    borderColor: C.accent,
    color: C.bg,
  },
  stepDot: {
    width: 26,
    height: 26,
    borderRadius: "50%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 13,
    fontWeight: 600,
    color: C.bg,
  },
  stepLine: {
    flex: 1,
    height: 2,
    backgroundColor: C.panelBorder,
  },
  muted: {
    color: C.muted,
    fontSize: 14,
    lineHeight: 1.5,
  },
  triageHeader: {
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 12,
    marginTop: 12,
  },
  triageProgress: {
    color: C.muted,
    fontSize: 12,
  },
  triageList: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
    marginTop: 8,
  },
  triageRow: {
    display: "grid",
    gridTemplateColumns: "16px 7.5em 8em minmax(0, 1fr)",
    alignItems: "baseline",
    columnGap: 12,
    width: "100%",
    padding: "6px 12px",
    borderRadius: 6,
    fontFamily: "inherit",
    textAlign: "left",
    cursor: "pointer",
  },
  triageRowKnown: {
    color: C.text,
    backgroundColor: C.panelRaised,
    border: `1px solid ${C.panelBorder}`,
  },
  triageRowUnknown: {
    color: C.unknownGrey,
    backgroundColor: "transparent",
    border: "1px solid transparent",
  },
  triageWord: {
    fontSize: 17,
  },
  triageReading: {
    fontSize: 13,
    color: C.muted,
  },
  triageMeaning: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: 13,
    color: C.muted,
  },
  triageBox: {
    display: "inline-grid",
    placeItems: "center",
    width: 16,
    height: 16,
    alignSelf: "center",
    borderRadius: 4,
    border: `1.5px solid ${C.muted}`,
    fontSize: 11,
    fontWeight: 700,
    lineHeight: 1,
    color: C.bg,
  },
  triageBoxChecked: {
    backgroundColor: C.accent,
    borderColor: C.accent,
  },
  textLink: {
    padding: 0,
    border: "none",
    background: "transparent",
    color: C.accent,
    fontFamily: "inherit",
    fontSize: 13,
    cursor: "pointer",
  },
  skipLink: {
    display: "block",
    marginTop: 12,
    color: C.muted,
  },
  link: {
    color: C.accent,
  },
  mutedSmall: {
    color: C.muted,
    fontSize: 12,
    lineHeight: 1.4,
    marginTop: 8,
  },
  guideTitle: {
    margin: "20px 0 8px",
    fontSize: 14,
    fontWeight: 600,
    color: C.text,
  },
  legend: {
    display: "grid",
    gridTemplateColumns: "auto 1fr",
    alignItems: "center",
    columnGap: 12,
    rowGap: 6,
  },
  legendWord: {
    justifySelf: "start",
    fontSize: 16,
    fontWeight: 700,
    lineHeight: 1.3,
    borderBottom: "2px solid transparent",
  },
  legendText: {
    color: C.muted,
    fontSize: 13,
  },
  lifecycle: {
    display: "grid",
    gridTemplateColumns: "auto 1fr",
    alignItems: "start",
    columnGap: 14,
    rowGap: 14,
    margin: "16px 0",
  },
  lifecycleTitle: {
    color: C.text,
    fontSize: 14,
    fontWeight: 600,
    marginBottom: 2,
  },
  warningBox: {
    backgroundColor: C.panelRaised,
    border: `1px solid ${C.panelBorder}`,
    color: C.text,
    lineHeight: 1.5,
    borderRadius: 8,
    padding: "10px 12px",
    fontSize: 13,
    marginTop: 12,
  },
  kbd: {
    justifySelf: "start",
    minWidth: 22,
    padding: "1px 6px",
    textAlign: "center",
    fontFamily: "inherit",
    fontSize: 12,
    fontWeight: 600,
    color: C.text,
    backgroundColor: C.panelRaised,
    border: `1px solid ${C.panelBorder}`,
    borderRadius: 4,
  },
  errorBox: {
    backgroundColor: "rgba(255,132,144,0.10)",
    border: `1px solid ${C.red}`,
    color: C.red,
    borderRadius: 8,
    padding: "10px 12px",
    fontSize: 13,
    marginBottom: 16,
  },
  resetConfirm: {
    marginTop: 8,
    padding: "12px 14px",
    borderRadius: 8,
    border: `1px solid ${C.red}`,
    backgroundColor: "rgba(255,132,144,0.08)",
  },
  resetConfirmText: {
    margin: "0 0 10px",
    fontSize: 13,
    lineHeight: 1.5,
    color: C.text,
  },
  noticeBox: {
    backgroundColor: C.panelRaised,
    border: `1px solid ${C.panelBorder}`,
    color: C.text,
    borderRadius: 8,
    padding: "10px 12px",
    fontSize: 13,
    marginBottom: 16,
  },
};

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(<App />);
}
