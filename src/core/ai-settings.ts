// ---------------------------------------------------------------------------
// SubJap — AI settings shared storage module
// ---------------------------------------------------------------------------

export const AI_SETTINGS_STORAGE_KEY = "subjap_ai_settings";
export const MAX_ENRICHMENT_PROMPT_LENGTH = 20_000;

/** Built with a Worker address: the AI features are offered only then. */
export const AI_CONFIGURED = String(import.meta.env.VITE_SUBJAP_AI_ENDPOINT ?? "").trim() !== "";

/** Shown when the AI service times out: this is not a local setup problem. */
export const AI_UNAVAILABLE_MESSAGE =
  "Le service IA ne répond pas pour le moment (service lent ou indisponible). Réessaie dans quelques minutes.";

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

/** Rule of the first sentence prompts: one level of blocks, a whole clause allowed in one. */
const LEGACY_SENTENCE_SPLIT_RULE =
  "- Découpe la réplique en blocs logiques, dans l'ordre. Un bloc part d'un 文節 (un mot plein avec ses particules et auxiliaires) ; réunis plusieurs 文節 quand ils forment une seule unité de sens : proposition qui qualifie un nom, verbe composé, expression figée. Entre 1 et 8 blocs.";

const SENTENCE_SPLIT_RULES = `- Découpe la réplique en propositions, dans l'ordre : proposition principale, subordonnée (cause, condition, circonstance…), proposition qui qualifie un nom, interjection ou apostrophe. Entre 1 et 6 propositions.
- Découpe ensuite chaque proposition en sous-blocs : un sous-bloc est un 文節 (un mot plein avec ses particules et auxiliaires) ; ne réunis deux 文節 que pour un verbe composé ou une expression figée. Une proposition d'un seul 文節 n'a pas de sous-blocs (liste vide).
- Une proposition s'arrête après une forme qui la relie à la suite (〜て／〜で, 〜ば, 〜たら, 〜から, 〜けど／〜が, 〜のに, 〜ながら, 〜まま（で）…) : une réplique qui en contient une a au moins deux propositions.`;

export const DEFAULT_SENTENCE_PROMPT = `Explique la structure d'une réplique de sous-titre japonais à un apprenant francophone, sur deux niveaux : ses propositions, puis les 文節 de chacune.

Réplique à expliquer : {{sentence}}
Sous-titre précédent (contexte seulement) : {{previous}}
Sous-titre suivant (contexte seulement) : {{next}}
Lectures des mots en kanji dans ce contexte : {{readings}}

Règles impératives :
${SENTENCE_SPLIT_RULES}
- Propositions et sous-blocs reprennent exactement les caractères de la réplique, sans ponctuation ; mises bout à bout, les propositions redonnent toute la réplique, et les sous-blocs toute leur proposition.
- Pour chaque proposition et chaque sous-bloc, donne son sens en français dans ce contexte, en quelques mots.
- Pour chaque proposition, donne son rôle dans la phrase en une phrase courte (cause, circonstance, qualifie tel nom…), sauf pour une proposition principale évidente.
- Pour chaque sous-bloc, donne son rôle en une phrase courte seulement s'il aide à comprendre : forme non évidente (conjugaison, auxiliaire, contraction familière, particule de fin de phrase), expression figée, rattachement non évident. Sinon une chaîne vide. Ne commente pas l'évidence.
- Donne une traduction française naturelle de la réplique ; sers-toi du contexte pour retrouver le sujet sous-entendu.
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
  // Saving the enrichment prompt stores the sentence one too, often the old
  // default: its one-level split becomes the two levels, other edits kept.
  if (result.sentencePrompt?.includes(LEGACY_SENTENCE_SPLIT_RULE)) {
    result.sentencePrompt = result.sentencePrompt.replace(LEGACY_SENTENCE_SPLIT_RULE, SENTENCE_SPLIT_RULES);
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
