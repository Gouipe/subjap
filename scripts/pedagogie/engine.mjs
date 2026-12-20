import assert from "node:assert/strict";
import { join } from "node:path";
import { readFileSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { hash, prepareDictionary } from "./dictionary-cache.mjs";
import { tokenizer } from "../unidic.mjs";
import { tokenizeCue } from "@/tokenizer/cue";
import { assertLinderaSurfaceCoverage, toLinderaToken } from "@/tokenizer/convert";
import { japaneseDialogueCue } from "@/subtitles/japanese-cleanup";
import { normalizeCueText } from "@/subtitles/normalize";
import { JMDICT_PACKS } from "@/dictionary/jmdict";
import { dictionaryCompoundLookupTerms, mergeDictionaryCompounds } from "@/dictionary/compound";
import {
  dictionaryExpressionLookupTerms,
  mergeDictionaryExpressions,
} from "@/dictionary/expression";
import {
  buildExpressionIndex,
  findExpressions,
  EXPRESSION_LIST_PATH,
} from "@/dictionary/expression-list";
import { lookupTokenDictionaryEntry } from "@/dictionary/token-lookup";
import { dictionaryReadingForToken } from "@/dictionary/match";
import { tokenVocabularyKey, tokenDictionaryForm } from "@/core/types";
import { frequencyTerm } from "@/core/frequency-term";
import {
  parseVideoFrequencyList,
  ANIME_FREQUENCY_PATH,
  matchVideoTerm,
} from "@/dictionary/frequency";
import { markParentheticalTokens } from "@/subtitles/parenthetical";
import { lexicalKeyCandidates } from "@/core/lexical-key";
import { WordStateCache } from "@/content/word-state-cache";
import { VocabularyIndex } from "@/tokenizer/vocabulary";
import { planWithdrawal, resolveWordMetadata } from "@/background/word-decisions";
import {
  frequencyThresholds,
  cueHighlights,
  expressionWords,
} from "@/core/frequency";
import { parseFrequencyList, SUBTITLE_FREQUENCY_PATH } from "@/dictionary/frequency";
import { MIGAKU_FIELDS } from "@/background/anki-presentation";
import { countDistinctKnown, spellingPairsByRank } from "@/core/known-count";
import { formatMigakuFields, formatMigakuSentence, senseLabel } from "@/mining/migaku";

export { hash };
let dictionary;
const data = (path) => readFileSync("public/" + path, "utf8");
const expressions = buildExpressionIndex(JSON.parse(data(EXPRESSION_LIST_PATH)).entries);
const anime = parseVideoFrequencyList(data(ANIME_FREQUENCY_PATH), "anime");
export async function* packs() {
  const cache = process.env.SUBJAP_JMDICT_CACHE ?? "node_modules/.cache/subjap/";
  mkdirSync(cache, { recursive: true });
  for (const { id, url } of JMDICT_PACKS) {
    const file = join(cache, decodeURIComponent(url.split("/").at(-1)));
    let bytes;
    if (existsSync(file)) bytes = readFileSync(file);
    else {
      const response = await fetch(url);
      if (!response.ok) throw Error(url + " HTTP " + response.status);
      bytes = Buffer.from(await response.arrayBuffer());
    }
    const sha256 = hash(bytes);
    const snapshot = process.env.SUBJAP_JMDICT_CACHE && file + ".inputs.json";
    dictionary = prepareDictionary(bytes, sha256, snapshot);
    if (!existsSync(file)) writeFileSync(file, bytes);
    yield { id, url, sha256, entries: dictionary.size };
    dictionary.save();
    dictionary = undefined;
  }
}

function morphs(text) {
  const raw = tokenizer.tokenize(text);
  assertLinderaSurfaceCoverage(text, raw);
  return raw.map(toLinderaToken);
}
function segment(raw, nodeTokenizer) {
  const text = normalizeCueText(japaneseDialogueCue({ text: raw }).text);
  const tokens = tokenizeCue(text, nodeTokenizer);
  const terms = dictionaryCompoundLookupTerms(tokens);
  const nouns = mergeDictionaryCompounds(
    tokens,
    Object.fromEntries(terms.map((term) => [term, dictionary.lookup(term)])),
  );
  return {
    text,
    tokens: mergeDictionaryExpressions(
      nouns,
      findExpressions(expressions, dictionaryExpressionLookupTerms(nouns)),
    ),
  };
}
async function describe(token) {
  const entry = await lookupTokenDictionaryEntry(
    token,
    () => null,
    (term, options) => {
      const entries = dictionary.lookup(term, options);
      if (options.mode === "reading") return entries;
      const extra = expressions.bySpelling.get(term) ?? [];
      return entries.concat(
        extra.filter((e) => !entries.some((other) => other.headword === e.headword)),
      );
    },
  );
  const term = frequencyTerm(token) ?? null;
  return {
    surface: token.surface,
    parts: token.components?.map((t) => t.surface) ?? [],
    form: tokenDictionaryForm(token),
    reading: token.reading,
    base: dictionaryReadingForToken(token, entry),
    head: entry?.headword ?? null,
    term,
    grammar: token.grammarOnly ?? false,
    senses: entry?.senses.map((s) => s.glosses) ?? [],
  };
}

const pairs = spellingPairsByRank(parseFrequencyList(data(SUBTITLE_FREQUENCY_PATH)));

// One isolated vocabulary per scenario.
export function session({ states = [], cards = [], pending = [], unset }, analyses) {
  let withdrawn = false,
    before;
  const db = new Map(
    states.map(([key, status, source, knownBaseReading]) => [
      key,
      { key, status, source, knownBaseReading },
    ]),
  );
  const sentences = new Map(),
    ranks = new Map();
  const nodeTokenizer = {
    tokenize(text) {
      if (!sentences.has(text)) sentences.set(text, morphs(text));
      return sentences.get(text);
    },
  };
  // Large profiles share only immutable UniDic analyses of stored spellings.
  // Cues, vocabulary groups, decisions and frequency results remain per session.
  const vocabulary = new VocabularyIndex(analyses ? {
    tokenize(form) {
      if (!analyses.has(form)) analyses.set(form, morphs(form));
      return analyses.get(form);
    },
  } : nodeTokenizer);
  for (const key of new Set([...db.keys(), ...cards])) vocabulary.add(key);
  const cache = new WordStateCache(vocabulary);
  const notes = new Map();
  const deferred = new Set(pending);
  for (const key of cards) notes.set(key, { key, noteCount: (notes.get(key)?.noteCount ?? 0) + 1 });
  function batch(tokens) {
    const request = cache.batch(tokens.flatMap(token => [token, ...expressionWords(token)]));
    request.apply(request.items.map(({ key, aliases = [] }) => {
      const candidates = lexicalKeyCandidates(key, ...aliases);
      return resolveWordMetadata({ key, candidates }, db, notes, deferred);
    }));
  }
  let count;
  return async ({ raw, start }, options) => {
    const { tokens, text } = segment(raw, nodeTokenizer);
    batch(tokens);
    const index = tokens.findIndex((t) => t.startOffset <= start && start < t.endOffset);
    if (index < 0) throw Error("Cible absente " + raw);
    const target = tokens[index],
      key = tokenVocabularyKey(target);
    const aliases = cache.lookup(target).aliases;
    const keys = lexicalKeyCandidates(key, ...aliases);
    if (unset && !withdrawn) {
      before = cache.get(target).state;
      withdrawn = true;
      const change = planWithdrawal({
        key, aliases, status: unset, expected: before,
        defaultStatus: cache.state(target, text, true)?.status,
      }, keys.map(k => db.get(k)));
      if (change.remove) db.delete(change.remove);
      if (change.put) db.set(change.put.key, change.put);
      cache.clear();
      batch(tokens);
    }
    // The optional withdrawal happens only once, before the first count.
    count ??= countDistinctKnown([...db.values()].filter(s => s.status === "known").map(s => s.key), pairs);
    const thresholds = frequencyThresholds(count, options.selectivity);
    const flags = markParentheticalTokens(tokens);
    const spans = tokens.map((token, i) => {
      const key = tokenVocabularyKey(token);
      const { ankiNoteCount, minedLater } = cache.get(token);
      const wordState = cache.state(token, text);
      const term = frequencyTerm(token);
      if (term && !ranks.has(term)) {
        const spoken = matchVideoTerm(term, options.spoken);
        ranks.set(term, {
          anime: matchVideoTerm(term, anime)?.rank,
          conversation: spoken?.rank,
          conversationBase: spoken?.base,
        });
      }
      const frequencyRanks = ranks.get(term) ?? {};
      const words = expressionWords(token);
      const expressionWordsKnown = words.length > 0 && words.every(word => {
        const status = cache.state(word, text)?.status;
        return status === "known" || status === "ignored";
      });
      return { token, key, ankiNoteCount, minedLater, wordState, frequencyRanks, expressionWordsKnown, isParenthetical: flags[i] };
    });
    const { highlights: hints, canMine: mine } = cueHighlights(spans, thresholds);
    const colors = hints.map((hint) => {
      if (!hint) return null;
      if (hint === "known" || hint === "ignored") return "blanc";
      if (mine && hint === "relevant") return "vert";
      if (mine && hint === "near") return "bleu";
      return "gris";
    });
    const span = spans[index],
      state = span.wordState;
    const { surface, parts, form, reading, base, head, term, grammar, senses } =
      await describe(target);
    // Default selection of the mining modal, without media or side effects.
    const first = senses[0] ?? [];
    const fields = {
      ...Object.fromEntries(MIGAKU_FIELDS.map((k) => [k, ""])),
      ...formatMigakuFields({
        word: form, reading: base, phrase: formatMigakuSentence({ spans }, span),
        definitions: first.length ? [senseLabel(first)] : [],
      }),
    };
    return {
      text,
      units: tokens.map((t) => t.surface),
      index,
      clic: { start: target.startOffset, end: target.endOffset, surface, parts },
      fiche: {
        form,
        head,
        reading,
        base,
        first: first[0] ?? null,
        abstention: !first.length,
        grammar,
        labels: target.grammar?.map((g) => g.label) ?? [],
      },
      suivi: {
        key,
        keys,
        status: state?.status ?? null,
        source: state?.source ?? null,
        resolved: state?.key ?? null,
        count,
        anki: span.ankiNoteCount,
        color: colors[index],
        others: colors.filter((h, i) => h !== null && i !== index),
      },
      frequence: {
        term,
        anime: span.frequencyRanks.anime ?? null,
        conversation: span.frequencyRanks.conversation ?? null,
        via: span.frequencyRanks.conversationBase ?? null,
        thresholds,
        mine: ["vert", "bleu"].includes(colors[index]),
      },
      carte: fields,
      trace: {
        before: unset ? before : undefined,
        exact: Object.fromEntries(cache.exact),
        stored: cache.get(target).state,
        colors,
        hints,
        ranks: spans.map((s) => s.frequencyRanks),
        keys: spans.map((s) => s.key),
        senses: senses.map((g) => g[0]),
        compound: !!target.dictionaryCompound,
        embedded: !!target.lexicalEntry,
      },
    };
  };
}

export async function observations(cases, settings, pack) {
  const rows = [];
  for (const mode of ["froid", "direct", "inverse"]) {
    const sessions = new Map();
    // First visits exercise order effects. Replay singleton sessions too.
    for (const c of mode === "inverse" ? [...cases].reverse() : cases) {
      const name = mode === "froid" ? c.id : c.session;
      if (!sessions.has(name)) sessions.set(name, { profile: c.profile, run: session(c.profile) });
      const current = sessions.get(name);
      assert.deepEqual(current.profile, c.profile);
      if (mode !== "froid" && cases.filter((other) => other.session === name).length === 1)
        await current.run(c, settings);
      const result = await current.run(c, settings);
      rows.push({ pack, mode, id: c.id, raw: c.raw, start: c.start, ...result });
    }
  }
  return rows;
}
