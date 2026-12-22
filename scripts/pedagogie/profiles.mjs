import { readFileSync } from "node:fs";
import { expect } from "vitest";
import {
  ANIME_FREQUENCY_PATH, SUBTITLE_FREQUENCY_PATH, parseFrequencyList, parseVideoFrequencyList,
} from "@/dictionary/frequency";
import { getFrequencyHighlight } from "@/core/frequency";
import { countIdentity, spellingPairsByRank } from "@/core/known-count";
import { canonicalizeLexicalKey } from "@/core/lexical-key";
import { session } from "./engine.mjs";

const list = path => parseFrequencyList(readFileSync("public/" + path, "utf8"));
const jpdb = list(SUBTITLE_FREQUENCY_PATH);
const pairs = spellingPairsByRank(jpdb);
const identity = key => countIdentity(key, pairs);
// Reserve the same probes across levels. Each learner also has deliberate gaps.
const reserved = new Set([
  "猫", "も", "食べる", "過去", "飯", "季節", "整理", "失敗", "橋", "箸",
  "お前", "おまえ", "御前", "出掛ける", "出かける", "今日", "明日",
].map(identity));

function vocabulary(entries) {
  const keys = new Map();
  for (const entry of entries) {
    const key = canonicalizeLexicalKey(entry.key);
    if (!key || reserved.has(identity(key)) || keys.has(identity(key))) continue;
    keys.set(identity(key), key);
  }
  return [...keys.values()];
}
const frequent = vocabulary(jpdb);
const anime = vocabulary(list(ANIME_FREQUENCY_PATH));

const known = key => [key, "known", "import"];
const ignore = key => [key, "ignored", "manual"];
const cat = known("猫");
// Explicit expected thresholds for strict, balanced and relaxed. Recomputing
// these from production settings would mask a change in the learning policy.
const profiles = [
  ["débutant", 100, [770, 1100, 1650], []],
  ["faux débutant", 500, [1050, 1500, 2250], [cat], { gaps: true }],
  ["intermédiaire", 1500, [1750, 2500, 3750], [cat]],
  ["intermédiaire avancé", 3000, [2800, 4000, 6000], [cat]],
  ["avancé", 6000, [4900, 7000, 10500], [cat]],
  ["immersion anime", 3000, [2800, 4000, 6000], [cat, known("橋")], { anime: true }],
  ["import Migaku", 3000, [2800, 4000, 6000],
    [cat, known("お前"), ignore("御前"), known("出かける")], { variants: true }],
  ["apprentissage actif", 2000, [2100, 3000, 4500],
    [cat, ["食べる", "learning", "import"]], { active: true }],
];

const spoken = parseVideoFrequencyList([
  "食べる\t120\tたべる\t動詞",
  "過去\t1000\tかこ\t名詞",
  "飯\t2500\tめし\t名詞",
  "季節\t3000\tきせつ\t名詞",
].join("\n"), "conversation");

function learner(count, extra, flags) {
  const source = flags.anime ? anime : frequent;
  const pool = flags.gaps ? source.filter((_, i) => i % 5 !== 0) : source;
  const n = count - extra.filter(([, status]) => status === "known").length;
  const states = [...pool.slice(0, n).map(known), ignore("も"), ...extra];
  if (!flags.active) return { states };
  states.push(...pool.slice(n, n + 100).map(key => [key, "learning", "import"]));
  return {
    states,
    cards: ["過去", ...pool.slice(n, n + 100)],
    pending: ["失敗", ...pool.slice(n + 100, n + 120)],
  };
}

export async function checkLevels(pack, analyses) {
  for (const [name, count, limits, extra, flags = {}] of profiles) {
    const run = session(learner(count, extra, flags), analyses);
    for (const [index, selectivity] of ["strict", "balanced", "relaxed"].entries()) {
      const both = limits[index];
      const either = Math.floor(both / 2);
      const settings = { selectivity, spoken };
      const label = [pack, name, selectivity].join(" / ");
      const probe = (raw, start = 0) => run({ raw, start }, settings);
      const sentence = await probe("猫も食べる", 2);
      const eligible = count !== 100 && !flags.active;
      expect(sentence, label).toMatchObject({
        suivi: { count, color: eligible ? "vert" : "gris", status: flags.active ? "learning" : null },
        frequence: { thresholds: { both, either }, mine: eligible },
        carte: { Lecture: "たべる", Mot: "<ruby>食べる<rt>たべる</rt></ruby>" },
      });

      // Rank just inside and just outside each limit, including a missing list.
      const highlight = (anime, conversation) => getFrequencyHighlight(
        { wordState: null, frequencyRanks: { anime, conversation } }, sentence.frequence.thresholds,
      );
      expect([
        highlight(both, both), highlight(both, both + 1), highlight(both + 1, both),
        highlight(either), highlight(either + 1), highlight(undefined, either),
        highlight(undefined, either + 1), highlight(),
      ], label).toEqual([
        "relevant", "unknown", "unknown", "near", "unknown", "near", "unknown", "unknown",
      ]);

      for (const [word, animeRank, conversation] of [
        ["過去", 1003, 1000], ["飯", 1425, 2500], ["季節", 2754, 3000],
        ["失敗", 796, null], ["整理", 3315, null],
      ]) {
        const card = flags.active && word === "過去";
        const pending = flags.active && word === "失敗";
        const green = conversation !== null && animeRank <= both && conversation <= both;
        const blue = animeRank <= either || (conversation !== null && conversation <= either);
        const eligible = (green || blue) && !card && !pending;
        const row = await probe(word);
        expect(row, label + " / " + word).toMatchObject({
          suivi: { count, anki: card ? 1 : 0, color: eligible ? (green ? "vert" : "bleu") : "gris" },
          frequence: { anime: animeRank, conversation, mine: eligible },
        });
      }
      if (flags.variants) {
        expect((await probe("おまえ")).suivi, label).toMatchObject({ status: "ignored", source: "manual" });
        expect((await probe("出掛ける")).suivi, label).toMatchObject({ status: "known", resolved: "出かける" });
      }
      if (flags.anime) {
        expect((await probe("橋")).suivi.status, label).toBe("known");
        expect((await probe("箸")).suivi.status, label).toBeNull();
      }
    }
  }
}
