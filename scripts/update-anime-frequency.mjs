import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { AnimeCorpus } from "./anime-ranks.mjs";
import { episodeCounts } from "./anime-episodes.mjs";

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

const corpus = new AnimeCorpus();
const hashes = new Set();

for (const item of readdirSync(dir, { withFileTypes: true })) {
  const path = join(dir, item.name);
  const episode = chooseEpisode(item.isDirectory()
    ? readdirSync(path, { recursive: true, withFileTypes: true })
      .filter(f => f.isFile()).map(f => join(f.parentPath ?? f.path, f.name))
    : [path]);
  if (!episode || hashes.has(episode.hash)) continue;
  const { hash, data } = episode;
  hashes.add(hash);
  corpus.add(episodeCounts(data));
}
const rows = corpus.rows();
writeFileSync("public/frequency/anime-unidic.tsv", rows.join("\n") + "\n");
console.log(hashes.size, "episodes,", corpus.total, "tokens,", corpus.scores.size, "keys,", rows.length, "rows");
console.log("Sample SHA-256", sha([...hashes].sort().join("\n")));
