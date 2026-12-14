import { isDeepStrictEqual as equal } from "node:util";
import assert from "node:assert/strict";

const skip = new Set(["sans objet", "incertain", "non évalué"]);
const axes = ["clic", "fiche", "suivi", "frequence", "carte"];
const decode = (s) =>
  s
    .replaceAll("<br>", "\n")
    .replaceAll("&#39;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
function card(fields) {
  const target = /<span class="target">([\s\S]*?)<\/span>/g;
  const matches = [...fields.Phrase.matchAll(target)];
  const plain = (s) => decode(s.replace(/<\/?span[^>]*>/g, ""));
  return {
    word: decode(fields.Mot.replace(/<rt>.*?<\/rt>/g, "").replace(/<\/?ruby>/g, "")),
    reading: fields.Lecture,
    text: plain(fields.Phrase),
    surface: matches.length === 1 ? decode(matches[0][1]) : null,
    start: matches.length === 1 ? plain(fields.Phrase.slice(0, matches[0].index)).length : null,
    definition:
      decode(fields.Définitions.replace(/^<div class="sense">|<\/div>$/g, "")).split(" · ")[0] ||
      null,
  };
}

export function evaluate(c, row) {
  const result = {};
  for (const axis of axes) {
    const observed = axis === "carte" ? card(row.carte) : row[axis];
    const errors = [];
    const excluded = {};
    let verdict = "ok";
    for (const [field, wanted] of Object.entries(c.expected[axis])) {
      if (skip.has(wanted)) {
        excluded[field] = wanted;
        verdict = wanted;
        continue;
      }
      const value = observed[field];
      if (
        axis === "clic" &&
        field === "parts" &&
        c.alternatives.some((parts) => equal(parts, value))
      )
        continue;
      if (
        Array.isArray(wanted) &&
        ["first", "definition"].includes(field) &&
        wanted.includes(value)
      )
        continue;
      if (!equal(wanted, value)) errors.push({ field, wanted, value });
    }
    if (axis === "fiche" && skip.has(c.label)) excluded.modalité = c.label;
    if (
      axis === "fiche" &&
      !skip.has(c.label) &&
      !observed.labels.some((label) => label?.includes(c.label))
    )
      errors.push({ field: "modalité", wanted: c.label, value: observed.labels });
    if (axis === "clic" && errors.length) {
      const { start, end } = c.expected.clic;
      if (observed.start < start || observed.end > end) errors.push({ field: "fusion abusive" });
      if (observed.end < end) errors.push({ field: "fragment" });
    }
    result[axis] = { verdict: errors.length ? "écart" : verdict, errors, excluded };
  }
  return result;
}

export function verify(c, row) {
  // Start from an explicitly correct control even if the current run regresses.
  row = {
    ...row,
    clic: c.expected.clic,
    fiche: { ...c.expected.fiche, labels: [] },
    suivi: c.expected.suivi,
    carte: {
      Mot: "若しかして",
      Lecture: "もしかして",
      Phrase: '<span class="target">もしかして</span>',
      Définitions: "perhaps",
    },
  };
  const previous = { rows: [row] };
  for (const [axis, field, value] of [
    ["clic", "start", 1],
    ["fiche", "first", "sens faux"],
    ["suivi", "status", null],
    ["carte", "Mot", "別"],
  ]) {
    const altered = structuredClone(row);
    assert.equal(evaluate(c, row)[axis].verdict, "ok");
    altered[axis][field] = value;
    const diff = compare([c], { rows: [altered] }, previous);
    assert(
      diff.details.some((d) => d.axis === axis && d.status === "dégradé"),
      axis,
    );
    if (axis === "suivi") assert.equal(Object.values(diff.losses)[0].occurrences, 1);
  }
}
function totals(rows) {
  return {
    occurrences: rows.length,
    repliques: new Set(rows.map((r) => r.raw)).size,
    formes: new Set(rows.map((r) => r.surface)).size,
  };
}
function transition(before, after) {
  const a = before.verdict,
    b = after.verdict;
  if (a === "écart" && b === "écart" && !equal(before.errors, after.errors)) {
    const fields = new Set(before.errors.map((e) => e.field));
    const added = after.errors.some((e) => !fields.has(e.field));
    const removed = before.errors.some(
      (e) => !after.errors.some((other) => other.field === e.field),
    );
    if (added !== removed) return added ? "dégradé" : "amélioré";
    return "non tranché";
  }
  if (!["ok", "écart"].includes(a) || !["ok", "écart"].includes(b)) return "non tranché";
  if (a === b) return "inchangé";
  return b === "ok" ? "amélioré" : "dégradé";
}
function identity(r) {
  return r.pack + "/" + r.mode + "/" + r.id;
}
export function compare(cases, report, previous) {
  assert.equal(previous.rows.length, report.rows.length, "Mesures manquantes ou dupliquées");
  const prior = new Map(previous.rows.map((r) => [identity(r), r]));
  assert.equal(prior.size, report.rows.length, "Nombre de mesures incompatible");
  const groups = new Map(),
    details = [],
    changes = [],
    losses = new Map(),
    cache = [],
    checks = [];
  const cold = new Map(
    report.rows.filter((r) => r.mode === "froid").map((r) => [r.pack + "/" + r.id, r]),
  );
  for (const row of report.rows) {
    const c = cases.find((c) => c.id === row.id);
    const old = prior.get(identity(row));
    assert(
      old && old.raw === row.raw && old.start === row.start,
      "Position ou cas incompatible " + row.id,
    );
    const a = evaluate(c, old),
      b = evaluate(c, row);
    const base = {
      pack: row.pack,
      mode: row.mode,
      id: c.id,
      raw: c.raw,
      surface: c.expected.clic.surface,
    };
    for (const axis of axes) {
      const reference = cold.get(row.pack + "/" + row.id);
      if (reference && !equal(reference[axis], row[axis]))
        cache.push({ ...base, axis, cold: reference[axis], observed: row[axis] });
      const status = transition(a[axis], b[axis]);
      checks.push({
        measurement: identity(row),
        axis,
        status,
        verdict: b[axis].verdict,
        excluded: b[axis].excluded,
      });
      for (const family of ["total", c.family]) {
        const key = [row.pack, row.mode, family, axis].join("/");
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({ ...base, status, verdict: b[axis].verdict });
      }
      if (b[axis].verdict === "écart" || !equal(a[axis], b[axis]))
        details.push({
          ...base,
          axis,
          status,
          before: a[axis],
          after: b[axis],
          keys: [old.suivi.keys, row.suivi.keys],
        });
    }
    const from = old.suivi,
      to = row.suivi;
    const loss = ["known", "ignored"].includes(from.status) && from.status !== to.status;
    const returned = !old.frequence.mine && row.frequence.mine;
    const inherited =
      to.source === "default" &&
      (c.expected.suivi.source !== "default" || to.status !== c.expected.suivi.status);
    const wrong = c.expected.suivi.status !== to.status;
    if (loss) {
      const key = [row.pack, row.mode, from.status, from.source].join("/");
      if (!losses.has(key)) losses.set(key, []);
      losses.get(key).push(c.expected.suivi.key);
    }
    if (loss || returned || inherited || wrong || !equal(from, to)) {
      const cause = !equal(from.keys, to.keys)
        ? "clés consultées"
        : from.source === "default" || to.source === "default"
          ? "héritage"
          : "priorité ou rendu";
      changes.push({
        ...base,
        from,
        to,
        loss,
        returned,
        inherited,
        wrong,
        cause,
        decision:
          "Revoir " +
          cause +
          " avant livraison, vérifier la lecture et préserver les choix manuels.",
      });
    }
  }
  const summary = {};
  for (const [key, rows] of groups) {
    const n = (s) => rows.filter((r) => r.status === s).length;
    summary[key] = {
      ...totals(rows),
      comparables: rows.length - n("non tranché"),
      améliorés: n("amélioré"),
      dégradés: n("dégradé"),
      inchangés: n("inchangé"),
      nonTranchés: n("non tranché"),
      écarts: rows.filter((r) => r.verdict === "écart").length,
    };
  }
  return {
    summary,
    details,
    changes,
    cache,
    checks,
    losses: Object.fromEntries(
      [...losses].map(([key, list]) => [
        key,
        { occurrences: list.length, mots: new Set(list).size },
      ]),
    ),
  };
}
