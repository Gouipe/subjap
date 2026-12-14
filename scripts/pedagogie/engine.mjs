import { readFileSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { tokenizer } from "../unidic.mjs";
import { tokenizeCue } from "@/tokenizer/cue";
import { assertLinderaSurfaceCoverage, toLinderaToken } from "@/tokenizer/convert";
import { japaneseDialogueCue } from "@/subtitles/japanese-cleanup";
import { normalizeCueText } from "@/subtitles/normalize";
import { JMDICT_PACKS, parseTar, convertJmdictWord } from "@/dictionary/jmdict";
import { loadDictionary, lookupCandidates } from "@/dictionary/index";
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
import { tokenVocabularyKey, tokenDictionaryForm, tokenStateLookupTerms } from "@/core/types";
import { frequencyTerm } from "@/core/frequency-term";
import {
  parseVideoFrequencyList,
  ANIME_FREQUENCY_PATH,
  matchVideoTerm,
} from "@/dictionary/frequency";
import { markParentheticalTokens } from "@/subtitles/parenthetical";
import { lexicalKeyCandidates } from "@/core/lexical-key";
import { tokenHonorificBase } from "@/core/honorifics";
import { politeFormula } from "@/core/polite-formulas";
import { WORD_STATUS_PRIORITY } from "@/background/anki-known";
import {
  effectiveWordState,
  frequencyThresholds,
  getFrequencyHighlight,
  isNonLexicalToken,
  isSingleMiningCandidate,
} from "@/core/frequency";
import { parseFrequencyList, SUBTITLE_FREQUENCY_PATH } from "@/dictionary/frequency";
import { MIGAKU_FIELDS } from "@/background/anki-presentation";
import { formatMigakuWord, formatMigakuSentence, formatMigakuDefinitions } from "@/mining/migaku";

export const hash = (data) => createHash("sha256").update(data).digest("hex");
const data = (path) => readFileSync("public/" + path, "utf8");
const expressions = buildExpressionIndex(JSON.parse(data(EXPRESSION_LIST_PATH)).entries);
const anime = parseVideoFrequencyList(data(ANIME_FREQUENCY_PATH), "anime");
export async function* packs() {
  const cache = "node_modules/.cache/subjap/";
  mkdirSync(cache, { recursive: true });
  for (const { id, url } of JMDICT_PACKS) {
    const file = cache + decodeURIComponent(url.split("/").at(-1));
    let bytes;
    if (existsSync(file)) bytes = readFileSync(file);
    else {
      const response = await fetch(url);
      if (!response.ok) throw Error(url + " HTTP " + response.status);
      bytes = Buffer.from(await response.arrayBuffer());
    }
    const tar = gunzipSync(bytes);
    const files = parseTar(tar.buffer.slice(tar.byteOffset, tar.byteOffset + tar.byteLength));
    const json = [...files.keys()].find((name) => name.endsWith(".json"));
    const { words } = JSON.parse(new TextDecoder().decode(files.get(json)));
    if (!words.length) throw Error(url);
    loadDictionary(words.map(convertJmdictWord).filter(Boolean));
    if (!existsSync(file)) writeFileSync(file, bytes);
    yield { id, url, sha256: hash(bytes), entries: words.length };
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
    Object.fromEntries(terms.map((term) => [term, lookupCandidates(term)])),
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
      const entries = lookupCandidates(term, options);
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

// Same spelling pairs as background/known-count, without opening Dexie.
const jpdb = new Map(parseFrequencyList(data(SUBTITLE_FREQUENCY_PATH)).map((e) => [e.key, e]));
function countKnown(db) {
  const identities = new Set();
  for (const { key, status } of db.values()) {
    if (status !== "known") continue;
    const entry = jpdb.get(key);
    const kana = Object.keys(entry?.readings ?? {}).find(
      (k) =>
        entry.readings[k] === entry.rank &&
        !jpdb.get(k)?.readings &&
        jpdb.get(k)?.rank === entry.rank,
    );
    identities.add(kana ?? key);
  }
  return identities.size;
}

function choose(db, keys) {
  return (
    keys
      .map((k) => db.get(k))
      .filter(Boolean)
      .sort(
        (a, b) =>
          Number(b.source === "manual") - Number(a.source === "manual") ||
          WORD_STATUS_PRIORITY[b.status] - WORD_STATUS_PRIORITY[a.status],
      )[0] ?? null
  );
}

// One isolated vocabulary per scenario. The two maps must never share aliases.
export function session({ states = [], cards = [], unset }) {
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
  const aliases = new Map(),
    values = new Map(),
    exact = new Map();
  function request(key, terms) {
    if (terms.every((t) => aliases.get(key)?.includes(t))) return;
    const keys = lexicalKeyCandidates(key, ...(aliases.get(key) ?? []), ...terms);
    aliases.set(key, keys);
    values.set(key, choose(db, keys));
  }
  function batch(tokens) {
    for (const t of tokens) {
      request(tokenVocabularyKey(t), tokenStateLookupTerms(t));
      const base = tokenHonorificBase(t);
      if (base) request(base, [base]);
      const f = politeFormula(t);
      if (f)
        for (const key of [f.base, ...f.variants])
          if (!exact.has(key)) exact.set(key, choose(db, lexicalKeyCandidates(key)));
    }
  }
  return async ({ raw, start }, options) => {
    const { tokens, text } = segment(raw, nodeTokenizer);
    batch(tokens);
    const index = tokens.findIndex((t) => t.startOffset <= start && start < t.endOffset);
    if (index < 0) throw Error("Cible absente " + raw);
    const target = tokens[index],
      key = tokenVocabularyKey(target);
    if (unset && !withdrawn) {
      before = values.get(key);
      withdrawn = true;
      const keys = aliases.get(key);
      for (const k of keys) if (db.get(k)?.source === "manual") db.delete(k);
      if (choose(db, keys)?.status === unset)
        db.set(key, { key, status: "unknown", source: "manual" });
      values.set(key, choose(db, keys));
      exact.clear();
      batch(tokens);
    }
    const count = countKnown(db);
    const thresholds = frequencyThresholds(count, options.selectivity);
    const flags = markParentheticalTokens(tokens);
    const spans = tokens.map((token, i) => {
      const key = tokenVocabularyKey(token);
      const ankiNoteCount = cards.filter((k) => aliases.get(key).includes(k)).length;
      const wordState = effectiveWordState(
        token,
        values.get(key),
        ankiNoteCount,
        politeFormula(token) ? exact : values,
        text,
      );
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
      return { token, key, ankiNoteCount, wordState, frequencyRanks, isParenthetical: flags[i] };
    });
    const hints = spans.map((s) =>
      s.isParenthetical || isNonLexicalToken(s.token) ? null : getFrequencyHighlight(s, thresholds),
    );
    const mine = isSingleMiningCandidate(hints);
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
    const first = senses.find((g) => g.length) ?? [];
    const label = first
      .slice(0, 3)
      .concat(first.length > 3 ? ["…"] : [])
      .join(" · ");
    const fields = {
      ...Object.fromEntries(MIGAKU_FIELDS.map((k) => [k, ""])),
      Mot: formatMigakuWord(form, base),
      Lecture: base,
      Phrase: formatMigakuSentence({ spans }, span),
      Définitions: formatMigakuDefinitions(label ? [label] : []),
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
        keys: aliases.get(key),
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
        exact: Object.fromEntries(exact),
        stored: values.get(key),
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
