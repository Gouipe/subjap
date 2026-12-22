import { db } from "@/core/db";
import { CONVERSATION_STATUS_KEY } from "@/core/frequency";
import type { FrequencyRanks } from "@/core/types";
import {
  ANIME_FREQUENCY_PATH,
  matchVideoTerm,
  parseVideoFrequencyList,
  type VideoFrequencyIndex,
} from "@/dictionary/frequency";
import { fetchConversationList } from "./conversation-data";

// CEJC edition and local TSV format. This table never enters storage.sync.
const CONVERSATION_TABLE_KEY = "conversationFrequency:2022.09:v1";

interface ConversationState {
  index?: VideoFrequencyIndex;
  restore?: Promise<void>;
  download?: Promise<boolean>;
}

let conversation: ConversationState = {};
let anime: Promise<VideoFrequencyIndex | undefined> | undefined;

async function loadAnime(): Promise<VideoFrequencyIndex | undefined> {
  try {
    const response = await fetch(chrome.runtime.getURL(ANIME_FREQUENCY_PATH));
    if (!response.ok) throw new Error(`Anime HTTP ${response.status}`);
    const index = parseVideoFrequencyList(await response.text(), "anime");
    if (!index.ranks.size) throw new Error("Empty Anime list");
    return index;
  } catch (error) {
    console.warn("[SubJap] Anime unavailable:", error);
    return undefined;
  }
}

async function publish(state: ConversationState, status: "loading" | "ready" | "error") {
  if (state !== conversation) return;
  await chrome.storage.local.set({ [CONVERSATION_STATUS_KEY]: status }).catch((error: unknown) => {
    console.warn("[SubJap] Could not publish CEJC status:", error);
  });
}

async function download(state: ConversationState): Promise<boolean> {
  await publish(state, "loading");
  if (state !== conversation) return false;
  try {
    const table = await fetchConversationList();
    if (state !== conversation) return false;
    const index = parseVideoFrequencyList(table, "conversation");
    if (!index.ranks.size) throw new Error("Empty CEJC list");
    await db.settings.put({ key: CONVERSATION_TABLE_KEY, value: table });
    if (state !== conversation) return false;
    state.index = index;
    await publish(state, "ready");
    return true;
  } catch (error) {
    console.warn("[SubJap] CEJC unavailable:", error);
    await publish(state, "error");
    return false;
  }
}

function startDownload(state: ConversationState): Promise<boolean> {
  return (state.download ??= download(state).finally(() => {
    state.download = undefined;
  }));
}

async function restore(state: ConversationState): Promise<void> {
  const [cached, stored] = await Promise.all([
    db.settings.get(CONVERSATION_TABLE_KEY),
    chrome.storage.local.get(CONVERSATION_STATUS_KEY),
  ]);
  if (state !== conversation) return;
  const status: unknown = stored[CONVERSATION_STATUS_KEY];
  if (typeof cached?.value === "string") {
    const index = parseVideoFrequencyList(cached.value, "conversation");
    if (index.ranks.size) {
      state.index = index;
      if (status !== "ready") await publish(state, "ready");
      return;
    }
  }
  // An MV3 worker can stop mid-installation. Never keep a stale spinner
  // or make a fresh network request on every caption or worker wake-up.
  if (status === "loading") await publish(state, "error");
  else if (status !== "error") void startDownload(state);
}

/** Wait only for local data. A first installation continues in the background. */
export function prepareConversation(): Promise<void> {
  const state = conversation;
  return (state.restore ??= restore(state).catch((error: unknown) => {
    console.warn("[SubJap] Could not restore CEJC:", error);
    return publish(state, "error");
  }));
}

/** A deliberate retry from an extension page joins any existing download. */
export async function installConversation(): Promise<boolean> {
  const state = conversation;
  await prepareConversation();
  if (state !== conversation) return false;
  return !!state.index || startDownload(state);
}

/** Invalidate in-flight reads and writes before clearing settings and status. */
export function forgetConversation(): void {
  conversation = {};
}

export async function videoFrequencyRanks(
  terms: string[],
): Promise<Record<string, FrequencyRanks>> {
  const [local] = await Promise.all([(anime ??= loadAnime()), prepareConversation()]);
  const spoken = conversation.index;
  const ranks: Record<string, FrequencyRanks> = {};
  for (const term of new Set(terms)) {
    if (typeof term !== "string" || !term.trim()) continue;
    const animeMatch = local && matchVideoTerm(term, local);
    const spokenMatch = spoken && matchVideoTerm(term, spoken);
    if (!animeMatch && !spokenMatch) continue;
    const pair: FrequencyRanks = {};
    if (animeMatch) pair.anime = animeMatch.rank;
    if (animeMatch?.jiten) pair.animeJiten = true;
    if (animeMatch?.base) pair.animeBase = animeMatch.base;
    if (spokenMatch) pair.conversation = spokenMatch.rank;
    if (spokenMatch?.base) pair.conversationBase = spokenMatch.base;
    ranks[term] = pair;
  }
  return ranks;
}
