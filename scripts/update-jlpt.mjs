import { writeFile } from "node:fs/promises";

// Derived dataset under CC BY-SA 4.0, see public/JLPT.txt.
const revision = "0d1d3410bec90bd4098a7c72de820543cb4f707c";
const root = `https://raw.githubusercontent.com/evanclan/OpenJLPT/${revision}/data/json/vocab`;
const levels = new Map();
function add(word, reading, level) {
  const kana = reading.replace(/[ァ-ヶ]/gu, c => String.fromCodePoint(c.codePointAt(0) - 0x60));
  const key = `${word}\t${kana}`;
  // Keep conflicting assignments unresolved, regardless of import order.
  levels.set(key, levels.has(key) && levels.get(key) !== level ? null : level);
}

for (const n of [1, 2, 3, 4, 5]) {
  const response = await fetch(`${root}/n${n}.json`);
  if (!response.ok) throw new Error(`${response.url}: ${response.status}`);
  const entries = await response.json();
  for (const { word, reading, level, other_forms = [], other_readings = [] } of entries) {
    if (!word || !reading || level !== `N${n}`) throw new Error(`Invalid entry: ${word}`);
    add(word, reading, level);
    // Avoid inventing pairs when both spelling and reading vary.
    if (!other_readings.length) for (const form of other_forms) add(form, reading, level);
    if (!other_forms.length) for (const kana of other_readings) add(word, kana, level);
  }
}
const rows = [...levels].filter(([, level]) => level).map(([key, level]) => `${key}\t${level}`);
await writeFile(new URL("../src/dictionary/jlpt.tsv", import.meta.url), rows.sort().join("\n") + "\n");
console.log(`${rows.length} pairs, ${levels.size - rows.length} conflicts excluded`);
