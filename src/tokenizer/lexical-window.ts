import type { Token } from "@/core/types";

/** Contiguous lexical units and the corresponding unmodified display span.
 * Only one visual newline is transparent. Blank lines, spaces, punctuation
 * and changes of speaker remain barriers for the lexical matchers. */
export function* lexicalWindow(tokens: Token[], start: number, limit: number) {
  let count = 0;
  for (let i = start; i < tokens.length && count < limit; i++) {
    const token = tokens[i]!;
    if (i > start && (token.startOffset == null || tokens[i - 1]!.endOffset !== token.startOffset))
      return;
    if (token.surface === "\n") {
      if (i === start || tokens[i - 1]?.surface === "\n") return;
      continue;
    }
    count++;
    yield { token, end: i + 1 };
  }
}

/** Materialize disjoint selections, preserving every unselected token.
 * The selector owns linguistic priority, the cursor owns source coverage. */
export function applySelections(
  tokens: Token[],
  select: (start: number) => { end: number; token: Token } | undefined,
): Token[] {
  const result: Token[] = [];
  for (let start = 0; start < tokens.length;) {
    const selection = select(start);
    if (!selection) {
      result.push(tokens[start++]!);
      continue;
    }
    const { end, token } = selection;
    if (
      end <= start ||
      end > tokens.length ||
      token.surface !==
        tokens
          .slice(start, end)
          .map((part) => part.surface)
          .join("")
    ) {
      throw new Error("Lexical selection does not cover its source span");
    }
    result.push(token);
    start = end;
  }
  return result;
}
