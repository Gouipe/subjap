import vocabulary from "./jlpt.tsv?raw";

// Build only when a word is inspected, never during subtitle rendering.
let levels: Map<string, string> | undefined;

/** Match the displayed dictionary form and its hiragana reading together. */
export function jlptLevel(form: string, reading: string): string | undefined {
  if (!reading) return undefined;
  if (!levels) {
    levels = new Map();
    for (const row of vocabulary.trim().split(/\r?\n/)) {
      const separator = row.lastIndexOf("\t");
      levels.set(row.slice(0, separator), row.slice(separator + 1));
    }
  }
  return levels.get(`${form}\t${reading}`);
}
