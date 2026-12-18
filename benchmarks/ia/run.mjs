import { parseArgs } from "node:util";
import { randomUUID, createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { explainSentence, comparable } from "../../src/mining/sentence-explanation";
import { explainWord } from "../../src/mining/word-explanation";
import { createAiSession, formatValidatedAiEnrichment } from "../../src/mining/ai-enrichment";
import { measure } from "./preview.mjs";
import { upload } from "./upload.mjs";
import { productionSettings } from "../../worker/src/index";
import cases from "./cases.mjs";
import { models, rates } from "./models.mjs";
import { report } from "./report.mjs";

const { values: args } = parseArgs({
  options: {
    preview: { type: "boolean" },
    live: { type: "boolean" },
    models: { type: "string" },
    task: { type: "string" },
    repeat: { type: "string", default: "1" },
    report: { type: "string" },
    smoke: { type: "boolean" },
  },
});
let remote;
const root = "benchmarks/ia/results/";
const encode = (value) => JSON.stringify(value, null, 2);
const hash = (value) => createHash("sha256").update(encode(value)).digest("hex");
const key = { gemini: "GEMINI_API_KEY", openai: "OPENAI_API_KEY" };
const dry = Symbol("plan");

// Une seule génération à la fois. Le bus de l'extension reste le point
// d'entrée, y compris pour le second appel éventuel de correction.
async function execute(item, name, round, live) {
  const row = { id: randomUUID(), caseId: item.id, task: item.task, name, round, calls: [] };
  async function sendMessage(request) {
    if (request.type === "dict:lookup") return { entry: null };
    if (request.type !== "ai:generateEnrichment") throw Error(request.type);
    const settings = models[name] ?? productionSettings(request.model);
    const call = { settings, hash: hash([request.prompt, request.responseSchema]) };
    row.calls.push(call);
    if (!live) throw dry;
    Object.assign(
      call,
      remote ? await remote(name, request) : await measure(request, process.env, settings),
    );
    const rate = rates[call.settings.apiModel];
    if (rate && Number.isFinite(call.input) && Number.isFinite(call.output))
      call.usd = (call.input * rate[0] + call.output * rate[1]) / 1e6;
    if (call.error) throw Error(call.error);
    return { text: call.text, model: call.settings.apiModel };
  }
  globalThis.chrome = { storage: { local: { get: async () => ({}) } }, runtime: { sendMessage } };
  const start = performance.now();
  const { input, task } = item;
  try {
    if (task === "phrase") {
      const result = await explainSentence(input, { force: true });
      row.answer = result;
      row.complete =
        !!result.translation &&
        result.clauses.every((c) => c.meaning) &&
        comparable(result.clauses.map((c) => c.text).join("")) === comparable(input.sentence);
    } else if (task === "mot") {
      const result = await explainWord(input, { force: true });
      row.answer = result;
      row.complete =
        !!result.meaning &&
        !!result.points.length &&
        comparable(result.construction).includes(comparable(input.word));
    } else {
      const session = await createAiSession(() => {});
      const raw = await session.generate(input, true);
      const notes = await formatValidatedAiEnrichment(raw, input);
      row.answer = { notes, propositions: raw };
      row.complete =
        input.kanjiCandidates.every((k) => notes.includes(k.character + " — ")) &&
        raw.kanji.every((k) =>
          k.examples.every((e) =>
            input.kanjiCandidates.some(
              (c) => c.character === k.character && c.words.some((w) => w.word === e.word),
            ),
          ),
        );
    }
  } catch (error) {
    if (!live && error !== dry) throw error;
    if (live)
      row.error =
        row.calls.at(-1)?.error ??
        (error.name === "AbortError"
          ? "timeout"
          : row.calls.at(-1)?.status >= 400
            ? "HTTP " + row.calls.at(-1).status
            : row.calls.at(-1)?.text
              ? "validation"
              : error.name);
  }
  row.ms = Math.round(performance.now() - start);
  return row;
}

async function run() {
  if (args.report) {
    const read = (file) =>
      JSON.parse(
        readFileSync(root + args.report + "/" + file + ".json", "utf8").replace(/^\uFEFF/, ""),
      );
    return report(read("run"), read("review"));
  }
  const names = args.models?.split(",") ?? Object.keys(models);
  const repeat = Number(args.repeat);
  if (
    !Number.isSafeInteger(repeat) ||
    repeat < 1 ||
    repeat > 100 ||
    new Set(names).size !== names.length ||
    names.some((n) => !Object.hasOwn(models, n))
  )
    throw Error("Modèles ou répétitions invalides");
  let items = cases.filter((c) => !args.task || c.task === args.task);
  if (args.smoke) items = items.filter((c, i) => items.findIndex((x) => x.task === c.task) === i);
  if (!items.length || new Set(items.map((c) => c.id)).size !== items.length)
    throw Error("Corpus vide ou identifiants en double");
  const plan = [];
  for (const item of items)
    for (const name of names) plan.push(await execute(item, name, 1, false));
  const count = plan.length * repeat;
  const max =
    count +
    plan.filter((r) => items.find((c) => c.id === r.caseId).input.kanjiCandidates?.length > 1)
      .length *
      repeat;
  console.log(
    names.join(", "),
    items.length,
    "cas ×",
    repeat,
    "passage(s) →",
    count,
    "à",
    max,
    "appels",
  );
  const required = new Set(plan.map((r) => key[r.calls[0].settings.provider]));
  if (!args.live)
    return console.log(
      "Simulation hors ligne. Pour --live :",
      ...(args.preview ? ["Wrangler connecté"] : required),
    );
  if (args.preview) remote = await upload();
  else
    for (const variable of required) if (!process.env[variable]) throw Error(variable + " absent");
  const date = new Date().toISOString();
  const dir = root + date.replace(/[:.]/g, "-");
  mkdirSync(dir, { recursive: true });
  const run = {
    date,
    preview: !!remote,
    commit: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    items,
    names,
    repeat,
    rates,
    protocol: hash([items, plan.filter((r) => r.name === names[0]).map((r) => r.calls[0].hash)]),
    rows: [],
  };
  console.log(dir);
  for (let round = 1; round <= repeat; round++)
    for (const [i, item] of items.entries()) {
      for (let j = 0; j < names.length; j++) {
        const name = names[(i + round - 1 + j) % names.length];
        const row = await execute(item, name, round, true);
        run.rows.push(row);
        writeFileSync(dir + "/run.json", encode(run));
        console.log(run.rows.length, count, item.id, name, row.error ?? row.ms + " ms");
      }
    }
  const review = run.rows
    .filter((r) => !r.error)
    .sort((a, b) => a.caseId.localeCompare(b.caseId) || a.id.localeCompare(b.id))
    .map(({ id, caseId, answer }) => {
      const { input, expected } = items.find((c) => c.id === caseId);
      return { id, caseId, input, expected, answer, score: null, comment: "" };
    });
  writeFileSync(dir + "/review.json", encode(review));
  report(run, review);
  if (run.rows.some((r) => r.error)) process.exitCode = 1;
}
await run();
