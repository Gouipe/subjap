import { execFileSync } from "node:child_process";
import { accessSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

// A partial commit must not benefit from fixes left outside the Git index.
// Keep the snapshot under the repository so Vite finds the installed dependencies.
const staged = process.argv.includes("--staged");
const chain = process.argv.includes("--chain");
const parent = resolve(".worktrees");
if (staged) mkdirSync(parent, { recursive: true });
const root = staged ? mkdtempSync(join(parent, "statuts-")) : process.cwd();
try {
  if (staged) {
    execFileSync("git", ["checkout-index", "--all", "--prefix=" + root.replaceAll("\\", "/") + "/"]);
  }
  const suites = [
    "src/tokenizer/pipeline.test.ts",
    "src/background/vocabulary-store.test.ts",
    "src/content/word-state-cache.test.ts",
    "src/background/anki-known.test.ts",
  ];
  if (chain) suites.push(
    "scripts/pedagogie/chain.test.mjs",
    "src/background/anki-production.test.ts",
    "src/background/known-triage.test.ts",
    "src/background/known-count.test.ts",
  );
  for (const suite of suites) accessSync(join(root, suite));
  execFileSync(process.execPath, [
    resolve("node_modules/vitest/vitest.mjs"), "run", "--environment", "node",
    "--maxWorkers=5", "--minWorkers=1", ...suites,
  ], {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, SUBJAP_JMDICT_CACHE: resolve("node_modules/.cache/subjap") },
  });
} catch (error) {
  console.error("Échec du contrôle pédagogique.", error.message);
  process.exitCode = 1;
} finally {
  if (staged) rmSync(root, { recursive: true, force: true, maxRetries: 3 });
}
