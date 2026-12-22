// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONVERSATION_STATUS_KEY } from "@/core/frequency";
import { frequencyTerm } from "@/core/frequency-term";

const { settings, download } = vi.hoisted(() => ({
  settings: { get: vi.fn(), put: vi.fn() },
  download: vi.fn<() => Promise<string>>(),
}));
vi.mock("@/core/db", () => ({ db: { settings } }));
vi.mock("./conversation-data", () => ({ fetchConversationList: download }));

// Synthetic tables only. No CEJC data in the repository.
const bundled = "猫\t50\tねこ\t名詞\n犬\t75\tいぬ\t名詞";
const spoken = "猫\t105\tねこ\t名詞\n鳥\t226\tとり\t名詞";
function term(lemma: string, reading: string): string {
  const key = frequencyTerm({ surface: lemma, lemma, reading, partOfSpeech: ["名詞"] });
  if (!key) throw new Error("Missing test term");
  return key;
}
const cat = term("猫", "ねこ");
const dog = term("犬", "いぬ");
const bird = term("鳥", "とり");

const local = { get: vi.fn(), set: vi.fn() };
const asset = vi.fn();

function deferDownload(): (tsv: string) => void {
  let finish: (tsv: string) => void;
  download.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  return (tsv) => finish(tsv);
}

describe("video frequency service", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.resetAllMocks();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("chrome", {
      storage: { local },
      runtime: { getURL: (path: string) => `chrome-extension://test/${path}` },
    });
    vi.stubGlobal("fetch", asset);
    asset.mockImplementation(() => Promise.resolve(new Response(bundled)));
    settings.get.mockResolvedValue(undefined);
    local.get.mockResolvedValue({});
    local.set.mockResolvedValue(undefined);
    download.mockResolvedValue(spoken);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("marks an expression rank from Jiten without changing the conversation result", async () => {
    asset.mockResolvedValue(new Response("犬\t5\tいぬ\t名詞\n[Jiten]\t601\t宇宙船\tうちゅうせん"));
    settings.get.mockResolvedValue({ value: "宇宙船\t900\tうちゅうせん\t名詞" });
    const { videoFrequencyRanks } = await import("./video-frequency");
    const ship = term("宇宙船", "うちゅうせん");
    expect(await videoFrequencyRanks([ship])).toEqual({
      [ship]: { anime: 601, animeJiten: true, conversation: 900 },
    });
  });

  it("reports the noun only for borrowed ranks, keeping exact ranks first", async () => {
    asset.mockResolvedValue(new Response("お話\t88\tおはなし\t名詞\n金\t7\tかね\t名詞"));
    settings.get.mockResolvedValue({ value: [
      "話\t40\tはなし\t名詞",
      "金\t41\tきん\t名詞",
      "金\t42\tかね\t名詞",
      "仕事\t43\tしごと\t名詞",
      "お仕事\t99\tおしごと\t名詞",
      "連絡\t44\tれんらく\t名詞",
      "御連絡\t100\tごれんらく\t名詞",
    ].join("\n") });
    const { videoFrequencyRanks } = await import("./video-frequency");
    const story = term("お話", "おはなし");
    const money = term("お金", "おかね");
    const work = term("お仕事", "おしごと");
    const contact = term("ご連絡", "ごれんらく");
    expect(await videoFrequencyRanks([story, money, work, contact])).toStrictEqual({
      [story]: { anime: 88, conversation: 40, conversationBase: "話" },
      [money]: { anime: 7, animeBase: "金", conversation: 42, conversationBase: "金" },
      [work]: { conversation: 99 },
      [contact]: { conversation: 100 },
    });
  });

  it("answers concurrent batches before the download finishes and publishes both ranks afterwards", async () => {
    const finish = deferDownload();
    const { installConversation, videoFrequencyRanks } = await import("./video-frequency");
    const first = videoFrequencyRanks([cat, cat, "", " ", "malformed", bird]);
    const second = videoFrequencyRanks([dog]);
    const retry = installConversation();
    expect(await first).toEqual({ [cat]: { anime: 50 } });
    expect(await second).toEqual({ [dog]: { anime: 75 } });
    expect(local.set).toHaveBeenLastCalledWith({ [CONVERSATION_STATUS_KEY]: "loading" });
    expect(settings.put).not.toHaveBeenCalled();
    finish(spoken);
    expect(await retry).toBe(true);
    expect(await installConversation()).toBe(true);
    expect(local.set).toHaveBeenLastCalledWith({ [CONVERSATION_STATUS_KEY]: "ready" });
    expect(await videoFrequencyRanks([cat, dog, bird])).toStrictEqual({
      [cat]: { anime: 50, conversation: 105 },
      [dog]: { anime: 75 },
      [bird]: { conversation: 226 },
    });
    expect(asset).toHaveBeenCalledWith(
      "chrome-extension://test/frequency/anime-unidic.tsv",
    );
    expect(asset).toHaveBeenCalledOnce();
    expect(download).toHaveBeenCalledOnce();
    expect(settings.get).toHaveBeenCalledOnce();
    expect(settings.put).toHaveBeenCalledWith({
      key: "conversationFrequency:2022.09:v1",
      value: spoken,
    });
  });

  it("restores a saved table offline after a worker restart, even if ready was not published", async () => {
    settings.get.mockResolvedValue({ value: spoken });
    local.get.mockResolvedValue({ [CONVERSATION_STATUS_KEY]: "loading" });
    asset.mockResolvedValue(new Response("", { status: 404 }));
    const { videoFrequencyRanks } = await import("./video-frequency");
    expect(await videoFrequencyRanks([cat, dog])).toEqual({ [cat]: { conversation: 105 } });
    expect(local.set).toHaveBeenCalledWith({ [CONVERSATION_STATUS_KEY]: "ready" });
    expect(download).not.toHaveBeenCalled();
    expect(settings.put).not.toHaveBeenCalled();
  });

  it("reinstalls a missing or unusable table despite a stale ready status", async () => {
    settings.get.mockResolvedValue({ value: "invalid" });
    local.get.mockResolvedValue({ [CONVERSATION_STATUS_KEY]: "ready" });
    const finish = deferDownload();
    const { installConversation, videoFrequencyRanks } = await import("./video-frequency");
    expect(await videoFrequencyRanks([bird])).toEqual({});
    expect(local.set).toHaveBeenLastCalledWith({ [CONVERSATION_STATUS_KEY]: "loading" });
    finish(spoken);
    expect(await installConversation()).toBe(true);
    expect(await videoFrequencyRanks([bird])).toEqual({ [bird]: { conversation: 226 } });
    expect(download).toHaveBeenCalledOnce();
  });

  it.each(["error", "loading"])(
    "does not retry a persisted %s automatically, even across batches",
    async (status) => {
      local.get.mockResolvedValue({ [CONVERSATION_STATUS_KEY]: status });
      const { installConversation, videoFrequencyRanks } = await import("./video-frequency");
      expect(await videoFrequencyRanks([cat])).toEqual({ [cat]: { anime: 50 } });
      expect(await videoFrequencyRanks([bird])).toEqual({});
      if (status === "loading") {
        expect(local.set).toHaveBeenCalledWith({ [CONVERSATION_STATUS_KEY]: "error" });
      }
      expect(download).not.toHaveBeenCalled();
      expect(await Promise.all([installConversation(), installConversation()])).toEqual([
        true,
        true,
      ]);
      expect(download).toHaveBeenCalledOnce();
    },
  );

  it("recovers from a failed download or disk write without publishing or caching partial data", async () => {
    download.mockRejectedValueOnce(new Error("offline"));
    settings.put.mockRejectedValueOnce(new Error("disk full"));
    const { installConversation, videoFrequencyRanks } = await import("./video-frequency");
    for (let attempt = 1; attempt <= 2; attempt++) {
      expect(await installConversation()).toBe(false);
      expect(local.set).toHaveBeenLastCalledWith({ [CONVERSATION_STATUS_KEY]: "error" });
      expect(await videoFrequencyRanks([cat])).toEqual({ [cat]: { anime: 50 } });
      expect(download).toHaveBeenCalledTimes(attempt);
    }
    expect(await installConversation()).toBe(true);
    expect(await videoFrequencyRanks([bird])).toEqual({ [bird]: { conversation: 226 } });
  });

  it("discards a late download after reset and reloads at first use", async () => {
    const finish = deferDownload();
    const { forgetConversation, installConversation, videoFrequencyRanks } =
      await import("./video-frequency");
    const first = installConversation();
    await videoFrequencyRanks([cat]);
    forgetConversation();
    finish(spoken);
    expect(await first).toBe(false);
    expect(settings.put).not.toHaveBeenCalled();
    expect(local.set).not.toHaveBeenCalledWith({ [CONVERSATION_STATUS_KEY]: "ready" });
    expect(await installConversation()).toBe(true);
    expect(download).toHaveBeenCalledTimes(2);
    expect(settings.put).toHaveBeenCalledOnce();
  });
});
