import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { rankAnimeLexemes } from "@/dictionary/frequency";
import { tokenizer } from "./unidic.mjs";
import { stripLexemeGloss } from "@/core/lexical-key";
import { toHiragana } from "@/core/kana";

// Accept the extracted anime_tv directory or a flat sample of preselected SRTs.
const dir = process.argv[2];
if (!dir) throw new Error("Usage: npm run frequency:anime -- path/to/anime_tv");
const sha = data => createHash("sha256").update(data).digest("hex");
function chooseEpisode(paths) {
  let best;
  for (const path of paths) {
    if (!/\.srt$/i.test(path)) continue;
    const data = readFileSync(path);
    if (data.length < 8000 || data.length > 300000) continue;
    const hash = sha(data);
    if (best && hash >= best.hash) continue;
    const text = data.toString("utf8");
    if (text.includes("�") || (text.match(/[ぁ-ん]/g) ?? []).length < 500) continue;
    best = { hash, data };
  }
  return best;
}

const counts = new Map();
const hashes = new Set();
let total = 0;
for (const item of readdirSync(dir, { withFileTypes: true })) {
  const path = join(dir, item.name);
  const episode = chooseEpisode(item.isDirectory()
    ? readdirSync(path, { recursive: true, withFileTypes: true })
      .filter(f => f.isFile()).map(f => join(f.parentPath ?? f.path, f.name))
    : [path]);
  if (!episode || hashes.has(episode.hash)) continue;
  const { hash, data } = episode;
  hashes.add(hash);
  for (const cue of data.toString("utf8").split(/\r?\n[ \t]*\r?\n/)) {
    const lines = cue.split(/\r?\n/);
    const time = lines.findIndex(line => line.includes("-->"));
    if (time < 0) continue;
    const text = lines.slice(time + 1).join(" ").normalize("NFKC")
      .replace(/<[^>]*>|\{[^}]*\}|\([^()]*\)|【[^】]*】/gu, " ").trim();
    if (!/[ぁ-んァ-ン一-龯]/u.test(text) || /[♪♫]/u.test(text)) continue;
    for (const t of tokenizer.tokenize(text)) {
      if (!t.lexeme || !t.reading || !t.partOfSpeech || /^(補助記号|記号|空白)$/.test(t.partOfSpeech)) continue;
      const lemma = stripLexemeGloss(t.lexeme).normalize("NFKC").trim();
      const reading = toHiragana(t.reading);
      if (!lemma || !reading || /[\t\r\n*]/u.test(lemma + reading)) continue;
      const key = [lemma, reading, t.partOfSpeech].join("\t");
      counts.set(key, (counts.get(key) ?? 0) + 1);
      total++;
    }
  }
}
const rows = rankAnimeLexemes(counts, 20000);
if (counts.size < 20000 || rows.length < 18000) throw new Error("Insufficient anime corpus");
writeFileSync("public/frequency/anime-unidic.tsv", rows.join("\n") + "\n");
console.log(hashes.size, "episodes,", total, "tokens,", counts.size, "keys,", rows.length, "rows");
console.log("Sample SHA-256", sha([...hashes].sort().join("\n")));
