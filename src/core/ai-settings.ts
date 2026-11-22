// ---------------------------------------------------------------------------
// SubJap — AI settings shared storage module
// ---------------------------------------------------------------------------

export const AI_SETTINGS_STORAGE_KEY = "subjap_ai_settings";
export const MAX_ENRICHMENT_PROMPT_LENGTH = 20_000;

/** Built with a Worker address: the AI features are offered only then. */
export const AI_CONFIGURED = String(import.meta.env.VITE_SUBJAP_AI_ENDPOINT ?? "").trim() !== "";

/** Shown when Gemini times out: the service is at fault, not the user's setup. */
export const AI_UNAVAILABLE_MESSAGE =
  "Gemini ne répond pas pour le moment (service lent ou indisponible). Réessaie dans quelques minutes.";

export const DEFAULT_ENRICHMENT_PROMPT = `Crée une note pédagogique très concise pour un apprenant francophone de japonais.

Mot cible : {{targetWord}}
Lecture : {{targetReading}}
Phrase rencontrée : {{sentence}}
Définitions sélectionnées : {{definitions}}

Candidats disponibles pour les exemples de kanji :
{{kanjiCandidates}}

Règles impératives :
- Propose au maximum deux synonymes, seulement s'ils sont très importants et réellement substituables dans un sens proche du contexte. Sinon retourne un tableau vide.
- Pour chaque synonyme, explique en une seule phrase française la différence d'usage avec {{targetWord}}.
- Donne pour chaque kanji du mot cible une définition française en un seul mot.
- Les exemples de kanji doivent provenir exactement des candidats fournis.
- Privilégie les candidats dont familiarity vaut known, learning ou anki. N'utilise un candidat frequent que si aucun candidat familier ne convient.
- Ne retiens un exemple que si le kanji y possède la même lecture que dans le mot cible. En cas de doute, ne le retiens pas.
- Maximum deux exemples par kanji. Il est parfaitement valide de n'en donner aucun.
- Si le mot contient plusieurs kanjis, la phrase d'association doit citer chacun d'eux dans l'ordre, rappeler brièvement leur sens et expliquer comment leurs sens se combinent pour produire celui du mot cible. Par exemple : « 全 (« totalité ») + 国 (« pays ») désignent l'ensemble du pays, donc 全国. » Ne donne pas seulement la définition ou la lecture d'un kanji isolé.
- Présente cette association comme une aide mnémotechnique, jamais comme une étymologie certaine. Si l'association serait trompeuse, retourne une chaîne vide.
- N'ajoute aucune justification, avertissement ou texte hors du JSON.`;

export const DEFAULT_SENTENCE_PROMPT = `Explique la structure d'une réplique de sous-titre japonais à un apprenant francophone.

Réplique à expliquer : {{sentence}}
Sous-titre précédent (contexte seulement) : {{previous}}
Sous-titre suivant (contexte seulement) : {{next}}
Lectures des mots en kanji dans ce contexte : {{readings}}

Règles impératives :
- Découpe la réplique en blocs logiques, dans l'ordre. Un bloc part d'un 文節 (un mot plein avec ses particules et auxiliaires) ; réunis plusieurs 文節 quand ils forment une seule unité de sens : proposition qui qualifie un nom, verbe composé, expression figée. Entre 1 et 8 blocs.
- Chaque bloc reprend exactement les caractères de la réplique, sans ponctuation ; mis bout à bout, les blocs redonnent toute la réplique.
- Pour chaque bloc, donne son sens en français dans ce contexte, en quelques mots.
- Pour chaque bloc, donne son rôle en une phrase courte seulement s'il aide à comprendre : à quel bloc il se rattache, forme non évidente (conjugaison, contraction familière, particule de fin de phrase), expression figée. Sinon une chaîne vide. Ne commente pas l'évidence.
- Donne une traduction française naturelle de la réplique ; sers-toi du contexte pour retrouver le sujet sous-entendu.
- Dans continuation, indique si la phrase de la réplique commence au sous-titre précédent (previous), continue au suivant (next), les deux (both), ou ni l'un ni l'autre (none).
- Quand tu cites la lecture d'un mot, écris-la en hiragana et reprends celle des lectures fournies, jamais une autre lecture du kanji. N'écris jamais de rōmaji.
- N'explique pas les sous-titres de contexte.
- N'ajoute aucun texte hors du JSON.`;

export interface AiSettings {
  enrichmentPrompt: string;
  /** Instructions of « Expliquer la phrase ». */
  sentencePrompt: string;
}

export const DEFAULT_AI_SETTINGS: AiSettings = {
  enrichmentPrompt: DEFAULT_ENRICHMENT_PROMPT,
  sentencePrompt: DEFAULT_SENTENCE_PROMPT,
};

/** Keep each valid prompt on its own: an empty one falls back to its default. */
function sanitizeAiSettings(
  raw: Partial<AiSettings> | undefined | null,
): Partial<AiSettings> {
  if (!raw || typeof raw !== "object") return {};
  const result: Partial<AiSettings> = {};
  for (const key of ["enrichmentPrompt", "sentencePrompt"] as const) {
    const value = raw[key];
    if (typeof value === "string" && value.trim().length > 0) {
      result[key] = value.slice(0, MAX_ENRICHMENT_PROMPT_LENGTH);
    }
  }
  return result;
}

export async function getAiSettings(): Promise<AiSettings> {
  const stored = await chrome.storage.local.get(AI_SETTINGS_STORAGE_KEY);
  const raw = stored[AI_SETTINGS_STORAGE_KEY] as
    | Partial<AiSettings>
    | undefined;
  return { ...DEFAULT_AI_SETTINGS, ...sanitizeAiSettings(raw) };
}

export async function saveAiSettings(
  partial: Partial<AiSettings>,
): Promise<AiSettings> {
  const current = await getAiSettings();
  const next = { ...current, ...sanitizeAiSettings(partial) };
  await chrome.storage.local.set({ [AI_SETTINGS_STORAGE_KEY]: next });
  return next;
}
