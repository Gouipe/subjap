// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchConversationList, readConversationEntry } from "./conversation-data";

// Synthetic rows only. Never copy the publisher's data into tests or fixtures.
const sample = [
  "rank\treading\tlemma\tpos\tother",
  "1\tガ\tが\t助詞-格助詞\t0",
  "2\tタ\tた\t助動詞\t0",
  "3\tアア\tああ\t感動詞-一般\t0",
  "4\t\t\t言いよどみ\t0",
  "5\tテン\t．\t名詞-普通名詞\t0",
  "6\tｼﾞｬﾑ\tｼﾞｬﾑ\t名詞-普通名詞-一般\t0",
  "6\tクン\t君\t接尾辞-名詞的-一般\t0",
  "9\tキミ\t君\t代名詞\t0",
].join("\r\n");

async function makeEntry() {
  const blob = new Blob([sample]);
  const stream = blob.stream().pipeThrough(new CompressionStream("deflate-raw"));
  const bytes = await new Response(stream).arrayBuffer();
  const response = new Response(bytes, {
    status: 206,
    headers: { "Content-Range": `bytes 1-${bytes.byteLength}/999` },
  });
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()));
  const table = {
    archiveBytes: 999,
    start: 1,
    compressedBytes: bytes.byteLength,
    rawBytes: blob.size,
    sha256: Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join(""),
  };
  return { response, table };
}

describe("fetchConversationList", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("requests only the pinned range and refuses an entire archive", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("whole ZIP"));
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchConversationList()).rejects.toThrow("HTTP 200");
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/^https:\/\/www2\.ninjal\.ac\.jp\//),
      expect.objectContaining({ headers: { Range: "bytes=37788-2923704" }, credentials: "omit" }),
    );
  });

  it("preserves ranks and readings across POS, skips grammar and normalizes kana", async () => {
    const { response, table } = await makeEntry();
    await expect(readConversationEntry(response, table)).resolves.toBe(
      "ジャム\t6\tじゃむ\t名詞\n君\t6\tくん\t接尾辞\n君\t9\tきみ\t代名詞",
    );
  });

  it("rejects the wrong range", async () => {
    const { response, table } = await makeEntry();
    response.headers.set("Content-Range", "bytes 0-5/999");
    await expect(readConversationEntry(response, table)).rejects.toThrow("range");
  });

  it("rejects the same range from an archive of a different size", async () => {
    const { response, table } = await makeEntry();
    table.archiveBytes += 1;
    await expect(readConversationEntry(response, table)).rejects.toThrow("range");
  });

  it("rejects a truncated download", async () => {
    const { response, table } = await makeEntry();
    const short = new Response("short", { status: 206, headers: response.headers });
    await expect(readConversationEntry(short, table)).rejects.toThrow("Truncated");
  });

  it("bounds the inflated content independently of the download size", async () => {
    const { response, table } = await makeEntry();
    table.rawBytes -= 1;
    await expect(readConversationEntry(response, table)).rejects.toThrow("too large");
  });

  it("rejects a different table of the same size", async () => {
    const { response, table } = await makeEntry();
    table.sha256 = "0".repeat(64);
    await expect(readConversationEntry(response, table)).rejects.toThrow("checksum");
  });
});
