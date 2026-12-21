// @vitest-environment node
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import cases, { options } from "../../benchmarks/pedagogie.synthetic.mjs";
import { parseVideoFrequencyList } from "@/dictionary/frequency";
import { checkLevels } from "./profiles.mjs";
import { hash, observations, packs, session } from "./engine.mjs";

const reference = JSON.parse(readFileSync("benchmarks/pedagogie.reference.json", "utf8"));
const settings = {
  ...options,
  spoken: parseVideoFrequencyList(options.conversation.join("\n"), "conversation"),
};

// Same sentence, different learners. Only the single new, frequent word is eligible.
const particle = ["も", "ignored", "manual"];
const cat = ["猫", "known", "import"];
const profiles = [
  ["débutant", { states: [particle] }, null, "gris", 0],
  ["un seul inconnu", { states: [particle, cat] }, null, "vert", 1],
  ["déjà dans Anki", { states: [particle, cat], cards: ["食べる"] }, null, "gris", 1],
  ["en apprentissage", { states: [particle, cat, ["食べる", "learning", "import"]] }, "learning", "gris", 1],
  ["connu", { states: [particle, cat, ["食べる", "known", "manual"]] }, "known", "blanc", 2],
  ["ignoré", { states: [particle, cat, ["食べる", "ignored", "manual"]] }, "ignored", "blanc", 1],
];

async function checkProfiles(pack) {
  for (const [name, profile, status, color, count] of profiles) {
    const row = await session(profile)({ raw: "猫も食べる", start: 2 }, settings);
    expect(row, pack + " / " + name).toMatchObject({
      units: ["猫", "も", "食べる"],
      clic: { start: 2, end: 5, surface: "食べる" },
      fiche: { head: "食べる", base: "たべる", first: "to eat" },
      suivi: { status, color, count, anki: profile.cards?.length ?? 0 },
      frequence: { anime: 197, conversation: 120, mine: color === "vert" },
      carte: {
        Mot: "<ruby>食べる<rt>たべる</rt></ruby>",
        Lecture: "たべる",
        Phrase: '<span>猫</span><span>も</span><span class="target">食べる</span>',
        Définitions: '<div class="sense">to eat</div>',
      },
    });
  }
}

async function checkSpellings(pack) {
  const raw = "長年の願いがかなったじゃん";
  for (const [status, source] of [["known", "import"], ["ignored", "manual"]]) {
    const run = session({
      states: [["かなう", "unknown", "import"], ["叶う", status, source]],
      cards: ["叶う"],
    });
    for (const [sentence, start] of [[raw, 6], ["条件に適う", 3], ["彼には敵わない", 3], [raw, 6]]) {
      const row = await run({ raw: sentence, start }, settings);
      if (sentence === raw) {
        expect(row, pack).toMatchObject({
          fiche: { head: "叶う", base: "かなう" },
          suivi: { key: "叶う", resolved: "叶う", status, color: "blanc", anki: 1 },
          frequence: { mine: false },
        });
      } else {
        expect(row.suivi.keys, pack).not.toContain("叶う");
        expect(row.suivi.anki, pack).toBe(0);
      }
    }
  }
}

async function checkExpressions(pack) {
  const head = "空気を読む";
  const parts = [["空気", "known", "import"], ["読む", "ignored", "manual"]];
  // A phrase can be white because of its components while retaining its own status.
  for (const [profile, status, color] of [
    [{ states: parts }, null, "blanc"],
    [{ states: parts.slice(0, 1) }, null, "gris"],
    [{ states: [[head, "known", "import"]] }, "known", "blanc"],
    [{ states: [[head, "ignored", "manual"]] }, "ignored", "blanc"],
    [{ states: [...parts, [head, "learning", "import"]] }, "learning", "gris"],
    [{ states: parts, pending: [head] }, null, "gris"],
  ]) {
    const run = session(profile);
    for (const raw of ["空気を読めない", "空気読めない"]) {
      const row = await run({ raw, start: 0 }, settings);
      expect(row, pack + " / " + raw).toMatchObject({
        units: [raw], suivi: { key: head, status, color }, frequence: { mine: false },
      });
    }
  }
}

it("preserves the reviewed subtitle-to-card results for both dictionaries and every profile", async () => {
  expect(hash(JSON.stringify(cases))).toBe(reference.corpus);
  expect(options).toEqual(reference.options);
  const expected = new Map();
  for (const { visits, ...row } of reference.observations) {
    for (const { pack, mode } of visits) expected.set([pack, mode, row.id].join("/"), row);
  }
  expect(expected.size).toBe(cases.length * 3 * 2);
  const analyses = new Map();
  for await (const pack of packs()) {
    expect(pack).toEqual(reference.packs.find(p => p.id === pack.id));
    const rows = await observations(cases, settings, pack.id);
    for (const { pack, mode, trace, ...row } of rows) {
      const id = [pack, mode, row.id].join("/");
      expect.soft(row, id).toEqual(expected.get(id));
      expected.delete(id);
    }
    await checkProfiles(pack.id);
    await checkSpellings(pack.id);
    await checkLevels(pack.id, analyses);
    await checkExpressions(pack.id);
  }
  expect([...expected.keys()]).toEqual([]);
}, 120_000);
