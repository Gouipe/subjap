import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import assert from "node:assert/strict";
import cases, { options } from "../../benchmarks/pedagogie.synthetic.mjs";
import { hash, packs, session } from "./engine.mjs";
import { compare, verify } from "./compare.mjs";
import { parseVideoFrequencyList } from "@/dictionary/frequency";

const {
  values: { out, before, reference },
} = parseArgs({
  options: {
    out: { type: "string", default: "test-results/pedagogie" },
    before: { type: "string" },
    reference: { type: "boolean" },
  },
});
const git = (...args) =>
  execFileSync("git", ["-c", "core.quotePath=false", ...args], { encoding: "utf8" }).trim();
const fingerprint = (file) => hash(readFileSync(file, "utf8").replaceAll("\r\n", "\n"));
const scope = [
  "--",
  "src",
  "public",
  "package*.json",
  "scripts/pedagogie",
  "scripts/unidic.mjs",
  "benchmarks/pedagogie.synthetic.mjs",
];
const paths = new Set([
  ...git("diff", "HEAD", "--name-only", ...scope).split("\n"),
  ...git("ls-files", "--others", "--exclude-standard", ...scope).split("\n"),
]);
paths.delete("");
const report = {
  schema: 1,
  commit: git("rev-parse", "HEAD"),
  local: Object.fromEntries(
    [...paths].sort().map((f) => [f, existsSync(f) ? fingerprint(f) : null]),
  ),
  node: process.version,
  unidic: JSON.parse(readFileSync("node_modules/lindera-wasm-web-unidic/package.json")).version,
  resources: Object.fromEntries(
    [
      "public/expressions/jmdict-expressions.json",
      "public/frequency/jiten-anime-top20000.tsv",
      "public/frequency/jpdb-v2.2-top10000.tsv",
    ].map((f) => [f, fingerprint(f)]),
  ),
  corpus: hash(JSON.stringify(cases)),
  options,
  packs: [],
  rows: [],
};
const settings = {
  ...options,
  spoken: parseVideoFrequencyList(options.conversation.join("\n"), "conversation"),
};
assert.equal(new Set(cases.map((c) => c.id)).size, cases.length);
for await (const pack of packs()) {
  report.packs.push(pack);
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
      report.rows.push({ pack: pack.id, mode, id: c.id, raw: c.raw, start: c.start, ...result });
    }
  }
}
verify(
  cases.find((c) => c.id === "kana"),
  report.rows.find((row) => row.id === "kana"),
);
// Store identical observations once, keeping the pack and order of each visit.
const baseline = "benchmarks/pedagogie.reference.json";
function saveReference({ rows, ...metadata }) {
  const unique = new Map();
  for (const { pack, mode, trace, ...value } of rows) {
    const line = JSON.stringify(value);
    if (!unique.has(line)) unique.set(line, []);
    unique.get(line).push({ pack, mode });
  }
  const lines = [...unique].map(([value, visits]) =>
    JSON.stringify({ visits, ...JSON.parse(value) }),
  );
  writeFileSync(
    baseline,
    JSON.stringify(metadata, null, 2).trimEnd().slice(0, -1).trimEnd() +
      ',\n  "observations": [\n    ' +
      lines.join(",\n    ") +
      "\n  ]\n}\n",
    { flag: "wx" },
  );
}
if (reference) saveReference(report);
const previous = JSON.parse(readFileSync(before ?? baseline, "utf8"));
if (previous.observations)
  previous.rows = previous.observations.flatMap(({ visits, ...row }) =>
    visits.map((visit) => ({ ...row, ...visit })),
  );
for (const key of ["schema", "corpus", "options"])
  assert.deepEqual(previous[key], report[key], key + " incompatible");
for (const pack of report.packs) {
  const prior = previous.packs.find((p) => p.url === pack.url);
  if (prior) assert.equal(pack.sha256, prior.sha256, "Archive modifiée " + pack.id);
}
const comparison = compare(cases, report, previous);
mkdirSync(out, { recursive: true });
writeFileSync(out + "/sorties.json", JSON.stringify(report, null, 2) + "\n");
writeFileSync(
  out + "/rapport.json",
  JSON.stringify({ before: previous.commit, after: report.commit, ...comparison }, null, 2) + "\n",
);
console.table(
  Object.fromEntries(
    Object.entries(comparison.summary).filter(([k]) => k.includes("/froid/total/")),
  ),
);
console.log(
  out,
  report.rows.length,
  "mesures",
  comparison.changes.length,
  "alertes de suivi",
  comparison.cache.length,
  "écarts de cache",
);
if (
  comparison.cache.length ||
  comparison.details.some((d) => d.status === "dégradé") ||
  comparison.changes.some((c) => c.loss || c.returned || c.inherited || c.wrong)
)
  process.exitCode = 1;
