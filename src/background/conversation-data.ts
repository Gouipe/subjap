// NINJAL, Corpus of Everyday Japanese Conversation (CEJC), short-unit word
// frequency table v2022.09. Educational / research use, no redistribution.
// Fetch from the publisher for local use only. Never bundle the data.
// https://www2.ninjal.ac.jp/conversation/cejc/cejc-wc.html (guide, §7)
import { isNonLexicalToken } from "@/core/frequency";
import { toHiragana } from "@/core/kana";

const ARCHIVE =
  "https://www2.ninjal.ac.jp/conversation/cejc/data/CEJC短単位語彙表_語彙素のみ_語形別_ver202209.zip";

// In the ZIP central directory, locate 2_cejc_frequencylist_suw_token.tsv
// (DEFLATE) and its compressed / uncompressed sizes. At the local header,
// skip 30 bytes + filename + extra field (lengths at +26 and +28, LE).
// Pin the SHA-256 of the extracted TSV, not of the entire 78 MB archive.
const TABLE = {
  archiveBytes: 78_545_950,
  start: 37_685 + 30 + 73,
  compressedBytes: 2_885_917,
  rawBytes: 37_149_712,
  sha256: "523f71c2ee5065cf5852dab4a0d97fefe2379fd2c9f4271ca6ba922094429e3e",
};

function byteRange(table: typeof TABLE): string {
  return `${table.start}-${table.start + table.compressedBytes - 1}`;
}

/** Keep both the download and decompression bounded, even without Content-Length. */
async function readExact(stream: ReadableStream<Uint8Array>, size: number): Promise<ArrayBuffer> {
  const reader = stream.getReader();
  const data = new Uint8Array(size);
  let offset = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (offset + value.length > size) {
      await reader.cancel();
      throw new Error("CEJC table too large");
    }
    data.set(value, offset);
    offset += value.length;
  }
  if (offset !== size) throw new Error("Truncated CEJC table");
  return data.buffer;
}

const EXCLUDED = new Set(["助詞", "助動詞", "感動詞", "フィラー", "言いよどみ", "空白"]);

/** Retain lexical rows, in source order, with the original ranks including ties. */
function compactTable(raw: Uint8Array): string {
  const lines: string[] = [];
  const decoder = new TextDecoder("utf-8", { fatal: true });
  // Decode a line at a time: the source has 311 columns, we need only four.
  for (let start = 0; start < raw.length; ) {
    const newline = raw.indexOf(10, start);
    const end = newline < 0 ? raw.length : newline;
    const line = decoder.decode(raw.subarray(start, end));
    start = end + 1;
    const [rank, reading, lemma, tag] = line.split("\t", 4);
    if (!rank || !/^[1-9]\d*$/.test(rank) || !reading || !lemma || !tag) continue;
    const pos = tag.trim().split("-", 1)[0];
    const key = lemma.normalize("NFKC").trim();
    if (!pos || EXCLUDED.has(pos) || isNonLexicalToken({ surface: key, partOfSpeech: [pos] })) {
      continue;
    }
    const kana = toHiragana(reading.normalize("NFKC").trim());
    if (kana) lines.push(`${key}\t${rank}\t${kana}\t${pos}`);
  }
  if (!lines.length) throw new Error("Empty CEJC table");
  return lines.join("\n");
}

/** Decode the requested ZIP entry. Tests supply a small synthetic table. */
export async function readConversationEntry(response: Response, table: typeof TABLE): Promise<string> {
  if (
    response.status !== 206 ||
    !response.body ||
    response.headers.get("Content-Range") !== `bytes ${byteRange(table)}/${table.archiveBytes}`
  ) {
    await response.body?.cancel();
    throw new Error(`Unexpected CEJC range response (HTTP ${response.status})`);
  }
  const bytes = await readExact(response.body, table.compressedBytes);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const raw = await readExact(stream, table.rawBytes);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", raw));
  const hash = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  if (hash !== table.sha256) throw new Error("CEJC checksum mismatch");
  return compactTable(new Uint8Array(raw));
}

/** TSV fields: UniDic lemma, CEJC rank, hiragana reading, main part of speech. */
export async function fetchConversationList(): Promise<string> {
  const response = await fetch(ARCHIVE, {
    headers: { Range: `bytes=${byteRange(TABLE)}` },
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(25_000),
  });
  return readConversationEntry(response, TABLE);
}
