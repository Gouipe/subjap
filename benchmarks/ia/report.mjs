export function report(run, review) {
  const scores = new Map(review.map((r) => [r.id, r.score]));
  if (scores.size !== review.length || review.length !== run.rows.filter((r) => !r.error).length)
    throw Error("Correction incomplète ou doublon");
  for (const row of run.rows)
    if (!row.error && ![null, 0, 1, 2, 3].includes(scores.get(row.id)))
      throw Error("Note ou identifiant invalide pour " + row.id);
  console.log(run.date, run.protocol);
  const table = [];
  for (const task of new Set(run.items.map((c) => c.task)))
    for (const name of run.names) {
      const rows = run.rows.filter((r) => r.task === task && r.name === name);
      const calls = rows.flatMap((r) => r.calls);
      const times = rows.map((r) => r.ms).sort((a, b) => a - b);
      const p = (q) => times[Math.ceil(q * rows.length) - 1];
      const sum = (field) =>
        calls.every((c) => Number.isFinite(c[field]))
          ? calls.reduce((s, c) => s + c[field], 0)
          : null;
      const grades = rows.map((r) => (r.error ? 0 : scores.get(r.id)));
      const cards = rows.filter((r) => !r.error && r.task === "carte");
      const wrong = cards.filter((row) => {
        const item = run.items.find((c) => c.id === row.caseId);
        return row.answer.propositions.kanji.some((k) =>
          k.examples.some((e) => !item.allowedExamples.includes(e.word)),
        );
      });
      table.push({
        task,
        name,
        n: rows.length,
        erreurs: rows.filter((r) => r.error).length,
        complets: rows.filter((r) => r.complete).length,
        cartesExempleInvalide: cards.length ? wrong.length : "—",
        corrections: calls.length - rows.length,
        p50ms: p(0.5),
        p95ms: p(0.95),
        entrée: sum("input"),
        sortie: sum("output"),
        "USD/100": sum("usd") == null ? "?" : ((100 * sum("usd")) / rows.length).toFixed(4),
        àNoter: grades.filter((g) => g === null).length,
        "note/3": grades.includes(null)
          ? "—"
          : (grades.reduce((s, g) => s + g, 0) / rows.length).toFixed(2),
        contresens: rows.filter((r) => !r.error && scores.get(r.id) === 0).length,
      });
    }
  console.table(table);
}
