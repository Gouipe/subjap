import { createHash } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { parseTar, convertJmdictWord } from "@/dictionary/jmdict";
import { loadDictionary, lookupCandidates } from "@/dictionary/index";

export const hash = data => createHash("sha256").update(data).digest("hex");

function unpack(bytes) {
  const tar = gunzipSync(bytes);
  const files = parseTar(tar.buffer.slice(tar.byteOffset, tar.byteOffset + tar.byteLength));
  const json = [...files.keys()].find(name => name.endsWith(".json"));
  const { words } = JSON.parse(new TextDecoder().decode(files.get(json)));
  if (!words.length) throw Error("Archive JMdict vide");
  return words;
}

// Only the targeted test runner caches raw input. Invalidate when the archive or any code
// determining which entries match a query changes, including kana normalization.
function fingerprint(sha256) {
  const sources = [
    "scripts/pedagogie/dictionary-cache.mjs", "scripts/pedagogie/engine.mjs",
    "src/dictionary/jmdict.ts", "src/dictionary/index.ts", "src/dictionary/match.ts",
    "src/core/kana.ts", "src/core/types.ts",
  ];
  const inputs = sources.map(path => hash(readFileSync(path, "utf8").replaceAll("\r\n", "\n")));
  return hash(JSON.stringify([sha256, process.version, ...inputs]));
}

function readCache(file, key) {
  try {
    const { checksum, data } = JSON.parse(readFileSync(file, "utf8"));
    if (checksum === hash(JSON.stringify(data)) && data.key === key) return data;
  } catch {
    // A missing or interrupted cache can always be rebuilt from the archive.
  }
}

function candidates(query) {
  const [term, mode] = JSON.parse(query);
  return lookupCandidates(term, { mode });
}

// Verify the entire ordered candidate list per query, not only the winning sense.
function candidateDigest(queries) {
  return hash(JSON.stringify([...queries].map(candidates)));
}

export function prepareDictionary(bytes, sha256, file) {
  const key = file && fingerprint(sha256);
  const cached = file && readCache(file, key);
  const queries = new Set(cached?.queries);
  let words = cached?.words ?? unpack(bytes);
  let entries = words.map(convertJmdictWord);
  loadDictionary(entries.filter(Boolean));
  let full = !cached;

  function loadFull() {
    words = unpack(bytes);
    entries = words.map(convertJmdictWord);
    loadDictionary(entries.filter(Boolean));
    full = true;
  }
  if (cached && candidateDigest(queries) !== cached.digest) loadFull();

  return {
    size: cached?.size ?? words.length,
    lookup(term, options) {
      const query = JSON.stringify([term, options?.mode ?? "orthography"]);
      if (!full && !queries.has(query)) {
        // Even a new negative lookup must be checked against the entire pack.
        loadFull();
      }
      queries.add(query);
      return lookupCandidates(term, options);
    },
    save() {
      if (!file || !full) return;
      const used = new Set([...queries].flatMap(candidates));
      // Preserve competing senses, duplicate entries and original tie order.
      const data = {
        key, size: words.length, queries: [...queries], digest: candidateDigest(queries),
        words: words.filter((_, i) => used.has(entries[i])),
      };
      const temp = file + "." + process.pid + ".tmp";
      writeFileSync(temp, JSON.stringify({ checksum: hash(JSON.stringify(data)), data }));
      renameSync(temp, file);
    },
  };
}
