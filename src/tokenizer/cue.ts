import type { Token, Tokenizer } from "@/core/types";
import { segmentForTokenization } from "@/subtitles/segment";
import { arbitrate } from "./arbitration";
import { groupTokens } from "./group";

function separator(surface: string, startOffset: number): Token {
  return {
    surface,
    lemma: surface,
    reading: "",
    partOfSpeech: ["空白"],
    startOffset,
    endOffset: startOffset + surface.length,
  };
}

// A verb stem directly before なる can mask a nonstandard adjective ending
// (でかけなった). Require an exact adjective analysis over the same span.
function resolveBeforeNaru(tokens: Token[], tokenizer: Tokenizer): Token[] {
  return tokens.map((token, index) => {
    const next = tokens[index + 1];
    if (!token.surface.endsWith("け") || !token.partOfSpeech.includes("動詞") ||
        !token.conjugationForm?.startsWith("連用") || next?.dictionaryForm !== "なる" ||
        next.canonicalKey !== "成る") return token;
    const standard = token.surface.slice(0, -1) + "く";
    const [adj, verb] = tokenizer.tokenize(standard + "なる");
    if (adj?.surface !== standard || !adj.partOfSpeech.includes("形容詞") ||
        !adj.conjugationForm?.startsWith("連用") || verb?.surface !== "なる" ||
        !adj.reading.endsWith("く")) return token;
    return { ...adj, surface: token.surface, reading: adj.reading.slice(0, -1) + "け" };
  });
}

// Ambiguous readings cannot enter the global spelling index. Restrict a
// sense to its local argument and case, before grouping auxiliaries.
// 願い/夢 as subject: fulfilment, not suitability or competing with someone.
// 写真/動画 as object: recording, unlike taking an object or reserving a seat.
const predicateFrames = new Map([
  ["願いがかなう", "叶う"], ["夢がかなう", "叶う"],
  ["写真をとる", "撮る"], ["動画をとる", "撮る"],
]);

function resolvePredicate(verb: Token, i: number, tokens: Token[]): Token {
  const form = verb.dictionaryForm;
  if (!form || verb.partOfSpeech[0] !== "動詞" || form !== verb.dictionaryReading ||
      !/^[ぁ-ゖ]+$/u.test(verb.surface)) return verb;
  const noun = tokens[i - 2], particle = tokens[i - 1];
  if (noun?.partOfSpeech[0] !== "名詞" || particle?.partOfSpeech[0] !== "助詞") return verb;
  const key = predicateFrames.get(noun.surface + particle.surface + form);
  if (!key || key === verb.canonicalKey) return verb;
  return { ...verb, canonicalKey: key, lemma: key, lookupTerms: [form, key, verb.surface] };
}

/** Analyze across visual newlines, then restore exact normalized cue text. */
export function tokenizeCue(text: string, tokenizer: Tokenizer): Token[] {
  const result: Token[] = [];
  for (const segment of segmentForTokenization(text)) {
    const positions: number[] = [];
    let analysis = "";
    for (let offset = 0; offset < segment.text.length; offset += 1) {
      const char = segment.text[offset]!;
      if (char === "\n") continue;
      positions.push(segment.startOffset + offset);
      analysis += char;
    }

    // Never mutate the tokenizer's cached morphological objects.
    const restore = (token: Token, analysisStart: number): Token => {
      const startOffset = positions[analysisStart]!;
      const endOffset = positions[analysisStart + token.surface.length - 1]! + 1;
      let componentStart = analysisStart;
      const components = token.components?.map((component) => {
        const restored = restore(component, componentStart);
        componentStart += component.surface.length;
        return restored;
      });
      return {
        ...token,
        surface: text.slice(startOffset, endOffset),
        startOffset,
        endOffset,
        ...(components ? { components } : {}),
      };
    };

    let analysisStart = 0;
    let sourceCursor = segment.startOffset;
    const raw = analysis ? tokenizer.tokenize(analysis) : [];
    const contextual = raw.map(resolvePredicate);
    const resolved = analysis.includes("けな") ? resolveBeforeNaru(contextual, tokenizer) : contextual;
    for (const token of groupTokens(resolved)) {
      const restored = restore(token, analysisStart);
      if (restored.startOffset! > sourceCursor) {
        result.push(separator(text.slice(sourceCursor, restored.startOffset), sourceCursor));
      }
      result.push(restored);
      analysisStart += token.surface.length;
      sourceCursor = restored.endOffset!;
    }
    const segmentEnd = segment.startOffset + segment.text.length;
    if (sourceCursor < segmentEnd) {
      result.push(separator(text.slice(sourceCursor, segmentEnd), sourceCursor));
    }
  }
  return arbitrate(result);
}
