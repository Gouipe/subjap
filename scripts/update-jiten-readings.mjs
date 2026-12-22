// Jiten Anime (https://jiten.moe/frequency-dictionaries), CC BY-SA 4.0.
// Keep original ranks and readings, compact to TSV, no re-ranking.
// Pass an already downloaded CSV as the first argument to reproduce a snapshot.
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const url = "https://api.jiten.moe/api/frequency-list/download?downloadType=csv&mediaType=1";
async function download() {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Jiten HTTP " + response.status);
  return response.text();
}

const csv = process.argv[2] ? await readFile(process.argv[2], "utf8") : await download();
const [header, ...rows] = csv.trim().split(/\r?\n/);
if (header !== "Word,Form,Rank") throw new Error("Unexpected Jiten CSV header");
const lines = [];
for (const row of rows) {
  // The export uses three unquoted fields. Refuse a changed schema.
  const [word, reading, rawRank, extra] = row.split(",");
  const rank = Number(rawRank);
  if (!word || !reading || extra != null || !Number.isSafeInteger(rank) || rank < 1 ||
      /[\t"]/.test(row)) throw new Error("Unexpected Jiten row: " + row);
  if (rank > 20_000) break;
  lines.push([word, rank, reading].join("\t"));
}
if (lines.length < 19000) throw new Error("Incomplete Jiten list");
await writeFile("public/frequency/jiten-anime-top20000.tsv", lines.join("\n") + "\n");
console.log(lines.length, "rows, source SHA-256", createHash("sha256").update(csv).digest("hex"));
