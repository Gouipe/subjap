import type { GrammarAnnotation, Token } from "@/core/types";
import { tokenCanonicalKey, tokenDictionaryForm, tokenLookupTerms } from "@/core/types";
import { IKERU } from "./convert";
import { isNonLexicalToken } from "@/core/frequency";
import { mergeSplitWords } from "./split-words";

const isAuxiliary = (token: Token): boolean => token.partOfSpeech.includes("助動詞");
const isExplanatoryN = (token: Token): boolean =>
  ["ん", "の"].includes(token.surface) &&
  !isAuxiliary(token) &&
  (tokenDictionaryForm(token) === "ん" ||
    token.partOfSpeech.includes("名詞") ||
    hasPosDetail(token, "準体助詞"));
const isCopula = (token: Token): boolean =>
  isAuxiliary(token) && ["だ", "です", "じゃ"].includes(tokenDictionaryForm(token));

const INFLECTIONAL_SUFFIX_LEMMAS = new Set(["れる", "られる", "せる", "させる", "す", "さす"]);

const INFLECTIONAL_AUXILIARY_TYPES = new Set([
  "特殊・タ",
  "特殊・ナイ",
  "特殊・タイ",
  "特殊・マス",
  "特殊・デス",
  "特殊・ヌ",
  "助動詞-タ",
  "助動詞-ナイ",
  "助動詞-タイ",
  "助動詞-マス",
  "助動詞-デス",
  "助動詞-ヌ",
  "助動詞-レル",
  "助動詞-セル",
  "助動詞-ス",
  "助動詞-ズ",
]);

const INFLECTIONAL_INVARIABLE_AUXILIARIES = new Set(["ん", "う"]);
const INFLECTIONAL_AUXILIARY_LEMMAS = new Set(["れる", "られる", "せる", "させる"]);

/**
 * Verbs that commonly act as auxiliaries after the conjunctive て/で form.
 * 非自立可能 describes a possible use, not a contextual decision. Only the
 * preceding conjunctive て/で licenses treating these verbs as auxiliaries.
 */
const TE_AUXILIARY_LEXEMES = new Set([
  "いる",
  "居る",
  "ある",
  "有る",
  "おく",
  "置く",
  "しまう",
  "仕舞う",
  "いく",
  "行く",
  "くる",
  "来る",
  "みる",
  "見る",
  "みせる",
  "見せる",
  "あげる",
  "上げる",
  "やる",
  "遣る",
  "くれる",
  "呉れる",
  "もらう",
  "貰う",
  "くださる",
  "下さる",
  "いただく",
  "頂く",
  // UniDic analyses common contractions as auxiliary tokens.
  "てる",
  "とく",
  "ちゃう",
  "じゃう",
  "ちまう",
  "じまう",
]);

function hasPosDetail(token: Token, detail: string): boolean {
  return (
    token.partOfSpeechDetails?.includes(detail) === true || token.partOfSpeech.includes(detail)
  );
}

function isIndependentVerb(token: Token): boolean {
  if (!token.partOfSpeech.includes("動詞")) return false;
  if (hasPosDetail(token, "接尾") || hasPosDetail(token, "非自立")) {
    return false;
  }
  // Some analyzers explicitly mark 自立; UniDic marks ordinary verbs as 一般.
  return (
    hasPosDetail(token, "自立") ||
    hasPosDetail(token, "一般") ||
    hasPosDetail(token, "非自立可能") ||
    token.partOfSpeechDetails == null
  );
}

function isInflectionalSuffixVerb(token: Token): boolean {
  return (
    token.partOfSpeech.includes("動詞") &&
    hasPosDetail(token, "接尾") &&
    INFLECTIONAL_SUFFIX_LEMMAS.has(tokenDictionaryForm(token))
  );
}

function isInflectionalAuxiliary(token: Token): boolean {
  return (
    isAuxiliary(token) &&
    (INFLECTIONAL_AUXILIARY_TYPES.has(token.conjugationType ?? "") ||
      INFLECTIONAL_AUXILIARY_LEMMAS.has(tokenDictionaryForm(token)) ||
      INFLECTIONAL_INVARIABLE_AUXILIARIES.has(tokenDictionaryForm(token)))
  );
}

function isTeConjunctiveParticle(token: Token): boolean {
  return (
    (token.surface === "て" || token.surface === "で") &&
    token.partOfSpeech.includes("助詞") &&
    hasPosDetail(token, "接続助詞")
  );
}

function hasTeAuxiliaryLexeme(token: Token): boolean {
  return tokenLookupTerms(token).some((term) => TE_AUXILIARY_LEXEMES.has(term));
}

function isNonIndependentTeAuxiliary(token: Token): boolean {
  return (
    token.partOfSpeech.includes("動詞") &&
    (hasPosDetail(token, "非自立") || hasPosDetail(token, "非自立可能")) &&
    hasTeAuxiliaryLexeme(token)
  );
}

function isContractedTeAuxiliary(token: Token): boolean {
  return isAuxiliary(token) && hasTeAuxiliaryLexeme(token);
}

export function isNegative(token: Token): boolean {
  return (
    (isAuxiliary(token) || token.partOfSpeech.includes("形容詞")) &&
    ["ない", "無い", "ぬ", "ず", "ん"].includes(tokenDictionaryForm(token))
  );
}

/** たい conjugates like an i-adjective: 出たく + ない, 出たく + ありません. */
function isDesiderative(token: Token): boolean {
  return (
    isAuxiliary(token) &&
    (tokenDictionaryForm(token) === "たい" ||
      token.conjugationType === "特殊・タイ" ||
      token.conjugationType === "助動詞-タイ")
  );
}

// UniDic sometimes reads the negative ねえ in たくねえ as a final particle.
// Only the continuative of desiderative たい licenses this reinterpretation.
function restoreDesiderativeNegation(tokens: Token[]): void {
  for (let i = 1; i < tokens.length; i++) {
    const ending = tokens[i]!;
    if (ending.surface !== "ねえ" || !hasPosDetail(ending, "終助詞")) continue;
    const previous = tokens[i - 1]!;
    if (previous.surface !== "たく" || !isDesiderative(previous)) continue;

    // Replace the slot in the local array, never edit a cached morpheme.
    tokens[i] = {
      ...ending,
      lemma: "無い",
      canonicalKey: "無い",
      dictionaryForm: "ない",
      dictionaryReading: "ない",
      lookupTerms: ["ない", "無い", ending.surface],
      partOfSpeech: ["形容詞"],
      partOfSpeechDetails: ["非自立可能"],
      conjugationType: "形容詞",
      conjugationForm: "終止形-一般",
    };
  }
}

function canTakeNegativeAdjective(token: Token | undefined): boolean {
  return (
    token != null &&
    (token.partOfSpeech.includes("形容詞") ||
      isCopula(token) ||
      isNegative(token) ||
      isDesiderative(token)) &&
    (token.conjugationForm?.includes("連用") === true || /[くで]$/u.test(token.surface))
  );
}

function consumeInflectionalTail(tokens: Token[], start: number): number {
  let end = start;
  let candidate = tokens[end];

  while (candidate && isInflectionalSuffixVerb(candidate)) {
    end += 1;
    candidate = tokens[end];
  }
  while (
    candidate &&
    (isInflectionalAuxiliary(candidate) ||
      (isNegative(candidate) && canTakeNegativeAdjective(tokens[end - 1])))
  ) {
    end += 1;
    candidate = tokens[end];
  }

  return end;
}

/** Learner-facing meaning of a て-form auxiliary, by any of its lexical forms. */
const TE_AUXILIARY_MEANINGS: [string[], string][] = [
  [["いる", "居る", "てる"], "action en cours / état résultant"],
  [["ある", "有る"], "état résultant (laissé ainsi)"],
  [["おく", "置く", "とく"], "faire à l'avance / laisser ainsi"],
  [
    ["しまう", "仕舞う", "ちゃう", "じゃう", "ちまう", "じまう"],
    "action accomplie, souvent regrettable (= てしまう)",
  ],
  [["いく", "行く"], "évolution à partir de maintenant"],
  [["くる", "来る"], "évolution jusqu'à maintenant"],
  [["みる", "見る"], "essayer de …"],
  [["みせる", "見せる"], "faire pour montrer / faire exprès"],
  [["あげる", "上げる", "やる", "遣る"], "faire pour quelqu'un"],
  [["くれる", "呉れる", "くださる", "下さる"], "faire pour moi (faveur reçue)"],
  [["もらう", "貰う", "いただく", "頂く"], "se faire faire (faveur reçue)"],
];

/** Polarity, politeness and tense carried by the tail of a grammar block. */
function tailQualifiers(tail: Token[]): string[] {
  const has = (predicate: (token: Token) => boolean) => tail.some(predicate);
  const auxiliaryLemma = (lemma: string) => (token: Token) =>
    isAuxiliary(token) && tokenDictionaryForm(token) === lemma;
  return [
    ...(has(isNegative) ? ["négation"] : []),
    ...(has(auxiliaryLemma("ます")) ||
    has((token) => isCopula(token) && tokenDictionaryForm(token) === "です")
      ? ["forme polie"]
      : []),
    ...(has(auxiliaryLemma("た")) ? ["passé"] : []),
    ...(has(auxiliaryLemma("たい")) ? ["souhait"] : []),
    ...(has(auxiliaryLemma("う")) ? ["volonté / conjecture"] : []),
  ];
}

function teAuxiliaryLabel(auxiliary: Token, tail: Token[]): string {
  const terms = tokenLookupTerms(auxiliary);
  const meaning =
    TE_AUXILIARY_MEANINGS.find(([lexemes]) =>
      lexemes.some((lexeme) => terms.includes(lexeme)),
    )?.[1] ?? `auxiliaire ${tokenDictionaryForm(auxiliary)}`;
  return [meaning, ...tailQualifiers(tail)].join(", ");
}

/** Consume a て/で form and any auxiliary chain attached to it, one block per link. */
function consumeTeAuxiliaryChain(
  tokens: Token[],
  start: number,
  blocks: PredicateExpression[] = [],
): number {
  let end = start;
  let consumed = false;
  let continueChain = true;

  while (continueChain) {
    continueChain = false;
    const candidate = tokens[end];
    if (!candidate) continue;
    const blockStart = end;
    let auxiliaryIndex = -1;

    if (isTeConjunctiveParticle(candidate)) {
      const auxiliary = tokens[end + 1];
      end += 1;
      consumed = true;
      if (auxiliary && isNonIndependentTeAuxiliary(auxiliary)) {
        auxiliaryIndex = end;
        end += 1;
        continueChain = true;
      }
    } else if (isContractedTeAuxiliary(candidate)) {
      auxiliaryIndex = end;
      end += 1;
      consumed = true;
      continueChain = true;
    } else continue;

    if (continueChain) end = consumeInflectionalTail(tokens, end);
    const condition = auxiliaryIndex >= 0 ? auxiliaryNakya(tokens, auxiliaryIndex, end) : null;
    const auxiliaryEnd = condition?.start ?? end;
    blocks.push({
      start: blockStart,
      end: auxiliaryEnd,
      label:
        auxiliaryIndex < 0
          ? "liaison en て / で"
          : teAuxiliaryLabel(tokens[auxiliaryIndex]!, tokens.slice(auxiliaryIndex + 1, auxiliaryEnd)),
    });
    if (condition) blocks.push(condition);
  }

  return consumed ? end : start;
}

/** Polite negative ありません after an adjective or copular で(は). */
function negativeAruEnd(tokens: Token[], start: number): number {
  const head = tokens[start];
  if (
    !head?.partOfSpeech.includes("動詞") ||
    !["ある", "有る"].some((lemma) => tokenLookupTerms(head).includes(lemma))
  )
    return start;
  const end = consumeInflectionalTail(tokens, start + 1);
  return tokens.slice(start + 1, end).some(isNegative) ? end : start;
}

function isConjunctiveParticle(token: Token | undefined, surfaces: string[]): boolean {
  return (
    token != null &&
    surfaces.includes(token.surface) &&
    token.partOfSpeech.includes("助詞") &&
    hasPosDetail(token, "接続助詞")
  );
}

const ELLIPTICAL_CONDITION = "si … ne … pas ; seul : devoir … (suite sous-entendue)";
const NEGATIVE_CONDITION = "condition négative (si … ne … pas)";
const OBLIGATION_VERBS = new Set(["いける", "行ける", "なる", "成る"]);
const OBLIGATION_ADJECTIVES = new Set(["だめ", "駄目", "ダメ"]);

/** いけない / ならない / だめ(だ), with their polite or past tail. */
function obligationEnd(tokens: Token[], start: number): number {
  const head = tokens[start];
  if (!head) return start;
  if (OBLIGATION_ADJECTIVES.has(head.surface)) {
    return start + 1 + copularLength(tokens, start + 1);
  }
  // 行けない is shown as 行く (potential of 行く): its surface still says いけない.
  const verb = head.surface.startsWith("行け") ? "行ける" : tokenDictionaryForm(head);
  if (!head.partOfSpeech.includes("動詞") || !OBLIGATION_VERBS.has(verb)) return start;
  const end = consumeInflectionalTail(tokens, start + 1);
  return tokens.slice(start + 1, end).some(isNegative) ? end : start;
}

interface PredicateExpression {
  /** Index of the first token of the expression block. */
  start: number;
  end: number;
  label: string;
}

function obligationLabel(base: string, tail: Token[]): string {
  // The negative of いけない / ならない is part of the expression itself.
  return [base, ...tailQualifiers(tail).filter((label) => label !== "négation")].join(", ");
}

function obligationAfter(tokens: Token[], start: number): PredicateExpression | null {
  const end = obligationEnd(tokens, start);
  if (end === start) return null;
  return { start, end, label: obligationLabel("obligation (devoir …)", tokens.slice(start, end)) };
}

// Read the continuation for meaning, preserving its independent click and state.
function auxiliaryNakya(tokens: Token[], auxiliary: number, end: number): PredicateExpression | null {
  const last = tokens[end - 1];
  if (end <= auxiliary + 1 || last?.surface !== "なきゃ" || !isNegative(last)) return null;

  const nextIndex = tokens[end]?.surface === " " ? end + 1 : end;
  const next = tokens[nextIndex];
  const consequence = next && (isIndependentVerb(next) || next.partOfSpeech.includes("形容詞"));
  const label = obligationAfter(tokens, nextIndex)?.label ??
    (consequence ? NEGATIVE_CONDITION : ELLIPTICAL_CONDITION);
  return { start: end - 1, end, label };
}

/**
 * Conditional ば and the negative conditional (なければ, なきゃ, なくては,
 * なくちゃ, ねば), absorbed with a following いけない / ならない / だめ into
 * one obligation block.
 */
function conditionalExpression(
  tokens: Token[],
  headIndex: number,
  end: number,
): PredicateExpression | null {
  const last = tokens[end - 1];
  const next = tokens[end];
  if (!last) return null;
  const negative = end - 1 > headIndex && isNegative(last);
  const conditionalForm = last.conjugationForm?.includes("仮定") === true;
  const negativeTe = negative && /^なく/u.test(last.surface);

  let markerEnd: number;
  // なきゃ / なけりゃ / なくちゃ / なくては usually announce an implied obligation.
  let impliesObligation = false;
  // ないと alone stays a plain conditional; only ないといけない is grouped.
  let requiresObligation = false;
  if (conditionalForm && isConjunctiveParticle(next, ["ば"])) markerEnd = end + 1;
  else if (negative && conditionalForm && last.conjugationForm!.includes("融合")) {
    markerEnd = end;
    impliesObligation = true;
  } else if (negativeTe && isContractedTeWa(next)) {
    markerEnd = end + 1;
    impliesObligation = true;
  } else if (negativeTe && isTeWa(tokens, end)) {
    markerEnd = end + 2;
    impliesObligation = true;
  } else if (negative && isConjunctiveParticle(next, ["と"])) {
    markerEnd = end + 1;
    requiresObligation = true;
  } else return null;

  if (!negative) return { start: end, end: markerEnd, label: "condition (si …)" };

  const obligation = obligationAfter(tokens, markerEnd);
  if (obligation) return { ...obligation, start: end - 1 };
  if (requiresObligation) return null;
  return {
    start: end - 1,
    end: markerEnd,
    label: impliesObligation ? ELLIPTICAL_CONDITION : NEGATIVE_CONDITION,
  };
}

/** ちゃ / じゃ: UniDic's contraction of ては / では. */
function isContractedTeWa(token: Token | undefined): boolean {
  return isConjunctiveParticle(token, ["ちゃ", "じゃ"]);
}

/** て / で followed by the particle は. */
function isTeWa(tokens: Token[], index: number): boolean {
  const te = tokens[index];
  const wa = tokens[index + 1];
  return (
    te != null &&
    isTeConjunctiveParticle(te) &&
    wa?.surface === "は" &&
    wa.partOfSpeech.includes("助詞")
  );
}

const PERMISSION_WORDS = new Set(["いい", "良い", "よい", "大丈夫", "構う", "かまう"]);

/** いい / 大丈夫 / 構わない, with their polite or past tail. */
function permissionEnd(tokens: Token[], start: number): number {
  const head = tokens[start];
  if (!head || !tokenLookupTerms(head).some((term) => PERMISSION_WORDS.has(term))) return start;
  if (head.partOfSpeech.includes("形状詞")) {
    return start + 1 + copularLength(tokens, start + 1);
  }
  const end = consumeInflectionalTail(tokens, start + 1);
  // 構う only expresses permission in its negative 構わない.
  if (head.partOfSpeech.includes("動詞") && !tokens.slice(start + 1, end).some(isNegative)) {
    return start;
  }
  return end;
}

/**
 * ては / ちゃ / じゃ + いけない / だめ (interdiction), ても + いい (permission),
 * and a lone ちゃ / じゃ contraction.
 */
function teExpression(tokens: Token[], headIndex: number, end: number): PredicateExpression | null {
  const next = tokens[end];
  const last = tokens[end - 1];
  const negative = end - 1 > headIndex && last != null && isNegative(last);

  if (isContractedTeWa(next) || isTeWa(tokens, end)) {
    const markerEnd = isContractedTeWa(next) ? end + 1 : end + 2;
    const obligation = obligationEnd(tokens, markerEnd);
    if (obligation > markerEnd) {
      return {
        start: end,
        end: obligation,
        label: obligationLabel(
          "interdiction (ne pas devoir …)",
          tokens.slice(markerEnd, obligation),
        ),
      };
    }
    if (isContractedTeWa(next)) {
      return { start: end, end: markerEnd, label: "ては contracté (si / quand …)" };
    }
    return null;
  }

  const mo = tokens[end + 1];
  if (
    next &&
    isTeConjunctiveParticle(next) &&
    mo?.surface === "も" &&
    mo.partOfSpeech.includes("助詞")
  ) {
    const permission = permissionEnd(tokens, end + 2);
    if (permission > end + 2) {
      return {
        start: negative ? end - 1 : end,
        end: permission,
        label: obligationLabel(
          negative ? "pas besoin de …" : "permission (pouvoir …)",
          tokens.slice(end + 3, permission),
        ),
      };
    }
  }
  return null;
}

const NASARU = new Set(["なさる", "為さる"]);

/**
 * An order on the verb stem: 従い + なさい (or polite なさいませ), and its
 * spoken short form 食べ + な. UniDic makes なさい a verb of its own, and that
 * な a sentence-final particle; after a 連用形 they give an order.
 */
function imperativeExpression(tokens: Token[], end: number): PredicateExpression | null {
  const stem = tokens[end - 1];
  const next = tokens[end];
  if (!stem || !next || stem.conjugationForm?.includes("連用") !== true) return null;
  if (
    next.surface === "なさい" &&
    next.partOfSpeech.includes("動詞") &&
    [tokenDictionaryForm(next), tokenCanonicalKey(next)].some((form) => NASARU.has(form))
  ) {
    const tailEnd = consumeInflectionalTail(tokens, end + 1);
    return {
      start: end,
      end: tailEnd,
      label: ["ordre (なさい)", ...tailQualifiers(tokens.slice(end + 1, tailEnd))].join(", "),
    };
  }
  if (
    next.surface === "な" &&
    next.partOfSpeech.includes("助詞") &&
    stem.conjugationForm.includes("一般") &&
    (stem.partOfSpeech.includes("動詞") || isInflectionalAuxiliary(stem))
  ) {
    return { start: end, end: end + 1, label: "ordre familier (な, pour なさい)" };
  }
  return null;
}

interface PredicateSpan {
  end: number;
  blocks: PredicateExpression[];
}

function inflectedPredicateSpan(tokens: Token[], start: number): PredicateSpan | null {
  const head = tokens[start];
  if (
    !head ||
    !(
      isIndependentVerb(head) ||
      (head.partOfSpeech.includes("形容詞") && !hasPosDetail(head, "接尾")) ||
      head.partOfSpeech.includes("形状詞")
    )
  )
    return null;

  let end = consumeInflectionalTail(tokens, start + 1);
  const expression =
    (isIndependentVerb(head) ? imperativeExpression(tokens, end) : null) ??
    conditionalExpression(tokens, start, end) ??
    teExpression(tokens, start, end);
  if (expression) return { end: expression.end, blocks: [expression] };
  if (canTakeNegativeAdjective(tokens[end - 1])) end = negativeAruEnd(tokens, end);
  // A na-adjective keeps its lexical identity while its copula is inflected.
  if (head.partOfSpeech.includes("形状詞") && tokens[end] && isCopula(tokens[end]!)) {
    const copulaEnd = copularLength(tokens, end);
    end += copulaEnd;
  }
  const blocks: PredicateExpression[] = [];
  const teChainEnd = consumeTeAuxiliaryChain(tokens, end, blocks);
  if (teChainEnd > end) end = teChainEnd;

  return end - start > 1 ? { end, blocks } : null;
}

/** Surface of a pedagogical block, without the visual line breaks it spans. */
function blockSurface(tokens: Token[]): string {
  return tokens.map((token) => token.surface.replace(/\n/gu, "")).join("");
}

function hasExplicitLexicalContract(token: Token): boolean {
  return (
    token.dictionaryForm !== undefined ||
    token.canonicalKey !== undefined ||
    token.lookupTerms !== undefined
  );
}

function derivedLexicalFields(base: Token): Partial<Token> {
  if (!hasExplicitLexicalContract(base)) return {};
  return {
    dictionaryForm: tokenDictionaryForm(base),
    canonicalKey: tokenCanonicalKey(base),
    lookupTerms: tokenLookupTerms(base),
    dictionaryReading: base.dictionaryReading,
  };
}

function isVoiceMarker(token: Token): boolean {
  return (
    (isAuxiliary(token) || isInflectionalSuffixVerb(token)) &&
    (VOICE_PASSIVE.has(tokenDictionaryForm(token)) ||
      VOICE_CAUSATIVE.has(tokenDictionaryForm(token)))
  );
}

const VOICE_PASSIVE = new Set(["れる", "られる"]);
const VOICE_CAUSATIVE = new Set(["せる", "させる", "す", "さす"]);

/** Meaning of a run of inflection tokens, in morpheme order: 出 + たくない — souhait, négation. */
function inflectionRunLabel(run: Token[]): string {
  const forms = run.map(tokenDictionaryForm);
  if (run.every(isVoiceMarker) && run.length > 1) {
    const causative = forms.some((form) => VOICE_CAUSATIVE.has(form));
    const passive = forms.some((form) => VOICE_PASSIVE.has(form));
    if (causative && passive) return "causatif-passif (être forcé de …)";
  }
  const negativeAru = (token: Token) =>
    run.some(isNegative) &&
    token.partOfSpeech.includes("動詞") &&
    ["ある", "有る"].some((lemma) => tokenLookupTerms(token).includes(lemma));
  const labels = run.flatMap((token, index) =>
    // でし in ませんでした only carries the past; the copula is the block's head.
    // あり in (高く)ありません only carries the polite negative.
    (index > 0 && isCopula(token)) || negativeAru(token)
      ? []
      : describeInflections([token]).map((annotation) => annotation.label ?? ""),
  );
  return [...new Set(labels.filter(Boolean))].join(", ");
}

/**
 * The tail between the head and the grammar blocks: one block for the voice
 * (させられ) and one for the rest (なかった), since their pieces (なかっ) mean
 * nothing on their own.
 */
function tailBlocks(tokens: Token[], blocks: PredicateExpression[]): PredicateExpression[] {
  const result: PredicateExpression[] = [];
  let index = 1;
  while (index < tokens.length) {
    const block = blocks.find((candidate) => candidate.start === index);
    if (block) {
      index = block.end;
      continue;
    }
    const start = index;
    const voice = isVoiceMarker(tokens[index]!);
    while (
      index < tokens.length &&
      !blocks.some((candidate) => candidate.start === index) &&
      isVoiceMarker(tokens[index]!) === voice
    )
      index += 1;
    result.push({ start, end: index, label: inflectionRunLabel(tokens.slice(start, index)) });
  }
  return result;
}

/**
 * Display blocks and their explanations: the head keeps its own surface, its
 * tail is cut into meaningful blocks rather than morphemes.
 */
function predicateLayout(
  tokens: Token[],
  grammarBlocks: PredicateExpression[],
): Pick<Token, "segments" | "grammar"> {
  // The head's own annotation (眠れ — potentiel) comes before its tail.
  const headGrammar = tokens[0]?.grammar ?? [];
  const blocks = [...grammarBlocks, ...tailBlocks(tokens, grammarBlocks)];
  const segments: string[] = [];
  const grammar: GrammarAnnotation[] = blocks.some((block) => block.start === 0)
    ? []
    : [...headGrammar];
  for (let index = 0; index < tokens.length;) {
    const block = blocks.find((candidate) => candidate.start === index);
    if (block) {
      const surface = blockSurface(tokens.slice(block.start, block.end));
      segments.push(surface);
      if (block.label) grammar.push({ surface, kind: "inflection", label: block.label });
      index = block.end;
    } else {
      const token = tokens[index]!;
      segments.push(token.surface);
      if (index > 0) grammar.push(...describeInflections([token]));
      index += 1;
    }
  }
  return { segments, grammar };
}

/** いけない, いけません: a word of its own (bad, must not), not the negative of いける. */
function ikenaiFields(verb: Token, tokens: Token[]): Partial<Token> {
  if (tokenCanonicalKey(verb) !== IKERU || !tokens.slice(1).some(isNegative)) return {};
  return {
    dictionaryForm: "いけない",
    canonicalKey: "行けない",
    lemma: "行けない",
    lookupTerms: ["いけない", "行けない"],
    dictionaryReading: "いけない",
  };
}

/** `blocks` use indexes relative to `tokens`. */
function createInflectedPredicateGroup(tokens: Token[], blocks: PredicateExpression[]): Token {
  const verb = tokens[0];
  if (!verb) throw new Error("An inflected predicate group requires a lexical head");
  const behavesAsIAdjective = tokens.some(
    (token) => token.conjugationType === "特殊・タイ" || token.conjugationType === "助動詞-タイ",
  );

  return {
    surface: tokens.map((token) => token.surface).join(""),
    ...derivedLexicalFields(verb),
    lemma: tokenCanonicalKey(verb),
    ...ikenaiFields(verb, tokens),
    reading: tokens.map((token) => token.reading).join(""),
    partOfSpeech: behavesAsIAdjective
      ? [...new Set([...verb.partOfSpeech, "形容詞"])]
      : verb.partOfSpeech,
    ...(verb.partOfSpeechDetails ? { partOfSpeechDetails: verb.partOfSpeechDetails } : undefined),
    components: tokens,
    ...predicateLayout(tokens, blocks),
  };
}

/** Consume a copula with its negative/polite/past tail, not the preceding noun. */
function copularLength(tokens: Token[], start: number): number {
  const head = tokens[start];
  if (!head || !isCopula(head)) return 0;
  let end = start + 1;
  // UniDic can split では into copular で + topic particle は.
  if (
    head.surface === "で" &&
    tokens[end]?.surface === "は" &&
    tokens[end]?.partOfSpeech.includes("助詞") &&
    tokens[end + 1] &&
    (isNegative(tokens[end + 1]!) || negativeAruEnd(tokens, end + 1) > end + 1)
  )
    end += 1;
  if (["で", "では", "じゃ"].includes(head.surface) && tokens[end] && isNegative(tokens[end]!)) {
    end += 1;
  }
  if (["で", "では", "じゃ"].includes(head.surface)) end = negativeAruEnd(tokens, end);
  end = consumeInflectionalTail(tokens, end);
  if (tokens[end] && isTeConjunctiveParticle(tokens[end]!)) end += 1;
  return end - start;
}

function grammarExpressionLength(tokens: Token[], start: number): number {
  const head = tokens[start];
  if (!head) return 0;
  let copulaStart = start;
  if (
    head.surface === "な" &&
    isCopula(head) &&
    tokens[start + 1] &&
    isExplanatoryN(tokens[start + 1]!)
  )
    copulaStart += 2;
  else if (isExplanatoryN(head) || (head.surface === "なん" && isCopula(head))) copulaStart += 1;
  const length = copularLength(tokens, copulaStart);
  return length > 0 && copulaStart + length - start > 1 ? copulaStart + length - start : 0;
}

/** Keep ambiguous morphology explicit rather than claim a contextual meaning. */
function describeInflections(tokens: Token[]): GrammarAnnotation[] {
  return tokens.flatMap((token) => {
    const lemma = tokenDictionaryForm(token);
    const type = token.conjugationType ?? "";
    let label: string | undefined;
    if (isExplanatoryN(token) && !isAuxiliary(token)) label = "explication";
    else if (isNegative(token)) label = "négation";
    else if (isAuxiliary(token) && (lemma === "た" || /(?:-|・)タ$/u.test(type)))
      label = "passé / accompli";
    else if (isAuxiliary(token) && lemma === "ます") label = "politesse";
    else if (isCopula(token)) label = lemma === "です" ? "copule polie" : "copule";
    else if (isAuxiliary(token) && lemma === "たい") label = "souhait";
    else if (
      ["れる", "られる"].includes(lemma) &&
      (isAuxiliary(token) || isInflectionalSuffixVerb(token))
    ) {
      label = "passif / potentiel / honorifique (selon le contexte)";
    } else if (
      ["せる", "させる", "す", "さす"].includes(lemma) &&
      (isAuxiliary(token) || isInflectionalSuffixVerb(token))
    )
      label = "causatif";
    else if (isAuxiliary(token) && lemma === "う") label = "volonté / conjecture";
    else if (isTeConjunctiveParticle(token)) label = "liaison en て / で";
    else if (isNonIndependentTeAuxiliary(token) || isContractedTeAuxiliary(token))
      label = `auxiliaire ${lemma}`;
    return label ? [{ surface: token.surface, kind: "inflection" as const, label }] : [];
  });
}

const PLURAL_SUFFIXES = new Map([
  ["ら", "ら"],
  ["等", "ら"],
  ["たち", "たち"],
  ["達", "たち"],
  ["ども", "ども"],
  ["共", "ども"],
  ["がた", "がた"],
  ["方", "がた"],
]);

function isNominalBase(token: Token): boolean {
  return (
    (token.partOfSpeech.includes("名詞") || token.partOfSpeech.includes("代名詞")) &&
    !token.partOfSpeech.includes("接尾辞")
  );
}

function pluralSuffixLabel(token: Token): string | null {
  if (!token.partOfSpeech.includes("接尾辞")) return null;
  return (
    PLURAL_SUFFIXES.get(token.surface) ??
    PLURAL_SUFFIXES.get(tokenDictionaryForm(token)) ??
    PLURAL_SUFFIXES.get(tokenCanonicalKey(token)) ??
    null
  );
}

function createPluralGroup(base: Token, suffix: Token): Token {
  const grammar: GrammarAnnotation = { surface: suffix.surface, kind: "plural-suffix" };
  return {
    surface: `${base.surface}${suffix.surface}`,
    ...derivedLexicalFields(base),
    lemma: tokenCanonicalKey(base),
    reading: `${base.reading}${suffix.reading}`,
    partOfSpeech: base.partOfSpeech,
    ...(base.partOfSpeechDetails ? { partOfSpeechDetails: base.partOfSpeechDetails } : undefined),
    components: [base, suffix],
    grammar: [grammar],
  };
}

function createGroup(tokens: Token[]): Token {
  const groupedSurface = tokens.map((token) => token.surface).join("");
  // The first word (じゃ, ん) is the head: じゃ + なかった, not じゃ + なかっ + た.
  const layout = predicateLayout(tokens, []);
  return {
    surface: groupedSurface,
    // Grammar expressions do not have a single lexical identity.
    lemma: groupedSurface,
    reading: tokens.map((token) => token.reading).join(""),
    partOfSpeech: [...new Set(tokens.flatMap((token) => token.partOfSpeech))],
    components: tokens,
    segments: layout.segments,
    grammar: [...describeInflections(tokens.slice(0, 1)), ...(layout.grammar ?? [])],
    grammarOnly: true,
  };
}

/** UniDic leaves the cut-off of an exclamation (フン + ッ) as a symbol. */
const isStandaloneSokuon = (token: Token | undefined): boolean =>
  token !== undefined &&
  /^[っッ]+$/u.test(token.surface) &&
  (token.partOfSpeech.includes("補助記号") || token.partOfSpeech.includes("記号"));

/**
 * A word cut off by a sokuon is an exclamation. It gets its own identity so
 * that its default ignored status never reaches the underlying word, and its
 * interjection POS steers the reading lookup towards interjection entries.
 */
function createExclamationGroup(base: Token, sokuon: Token): Token {
  const surface = `${base.surface}${sokuon.surface}`;
  return {
    surface,
    dictionaryForm: surface,
    canonicalKey: surface,
    lookupTerms: [surface, ...tokenLookupTerms(base)],
    lemma: surface,
    reading: `${base.reading}${sokuon.reading}`,
    dictionaryReading: base.dictionaryReading ?? base.reading,
    partOfSpeech: ["感動詞"],
    components: [...(base.components ?? [base]), sokuon],
  };
}

function mergeExclamations(tokens: Token[]): Token[] {
  const result: Token[] = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const base = tokens[index]!;
    const next = tokens[index + 1];
    if (isStandaloneSokuon(next) && !isNonLexicalToken(base)) {
      result.push(createExclamationGroup(base, next!));
      index += 1;
    } else {
      result.push(base);
    }
  }
  return result;
}

/** Convert morphological tokens into conservative display/interaction units. */
export function groupTokens(morphemes: Token[]): Token[] {
  // Before the copula rules, which would otherwise read 今では as で + は.
  const tokens = mergeSplitWords(morphemes);
  restoreDesiderativeNegation(tokens);
  const result: Token[] = [];

  for (let index = 0; index < tokens.length;) {
    const base = tokens[index];
    const suffix = tokens[index + 1];
    const label = base && suffix && isNominalBase(base) ? pluralSuffixLabel(suffix) : null;
    if (base && suffix && label) {
      result.push(createPluralGroup(base, suffix));
      index += 2;
      continue;
    }

    const predicate = inflectedPredicateSpan(tokens, index);
    if (predicate) {
      const blocks = predicate.blocks.map((block) => ({
        ...block,
        start: block.start - index,
        end: block.end - index,
      }));
      result.push(createInflectedPredicateGroup(tokens.slice(index, predicate.end), blocks));
      index = predicate.end;
      continue;
    }

    const grammarLength = grammarExpressionLength(tokens, index);
    if (grammarLength > 0) {
      result.push(createGroup(tokens.slice(index, index + grammarLength)));
      index += grammarLength;
    } else {
      if (base) result.push(base);
      index += 1;
    }
  }

  return mergeExclamations(result);
}
