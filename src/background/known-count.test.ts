import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseFrequencyList } from "@/dictionary/frequency";
import frequencyList from "../../public/frequency/jpdb-v2.2-top10000.tsv?raw";

const { primaryKeys, toArray } = vi.hoisted(() => ({
  primaryKeys: vi.fn<() => Promise<string[]>>(),
  toArray: vi.fn(),
}));

vi.mock("@/core/db", () => ({
  db: {
    wordStates: {
      where: (index: string) => ({
        equals: (status: string) => {
          expect([index, status]).toEqual(["status", "known"]);
          return { primaryKeys };
        },
      }),
    },
    frequencyEntries: { toArray },
  },
}));

describe("countKnownWords", () => {
  beforeEach(() => {
    vi.resetModules();
    toArray.mockReset();
  });

  it("compte les paires du tri une seule fois et relit les états à chaque calcul", async () => {
    const { countKnownWords } = await import("./known-count");
    toArray.mockResolvedValue(parseFrequencyList(frequencyList));
    primaryKeys.mockResolvedValueOnce(["いる", "居る", "きれい", "綺麗", "未登録語"]);
    expect(await countKnownWords()).toBe(3);
    primaryKeys.mockResolvedValueOnce(["居る", "きれい", "未登録語", "別の語"]);
    expect(await countKnownWords()).toBe(4);
    expect(toArray).toHaveBeenCalledOnce();
  });

  it("distingue les homophones et les lectures classées séparément", async () => {
    const { countKnownWords } = await import("./known-count");
    toArray.mockResolvedValue(parseFrequencyList(frequencyList));
    primaryKeys.mockResolvedValueOnce(["はし", "端", "橋", "箸", "中", "なか", "ちゅう"]);
    expect(await countKnownWords()).toBe(5);
  });

  it("réessaie après une liste vide et ne fusionne pas deux clés de même rang sans lien", async () => {
    const { countKnownWords } = await import("./known-count");
    toArray.mockResolvedValueOnce([]).mockResolvedValueOnce([
      { key: "いる", rank: 18 },
      { key: "居る", rank: 18, readings: { いる: 18 } },
      { key: "猫", rank: 18, readings: { ねこ: 18 } },
    ]);
    primaryKeys.mockResolvedValue(["居る", "いる", "猫"]);
    expect(await countKnownWords()).toBe(3);
    expect(await countKnownWords()).toBe(2);
  });
});
