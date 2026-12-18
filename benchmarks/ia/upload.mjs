import { execSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";

export async function upload() {
  const authorization = "Bearer " + randomBytes(32).toString("hex");
  const digest = createHash("sha256").update(authorization).digest("hex");
  const expires = Date.now() + 2 * 3600000;
  const log = execSync(
    (process.platform === "win32" ? "npx.cmd" : "npx") +
      " --offline wrangler versions upload benchmarks/ia/preview.mjs --config worker/wrangler.toml --keep-vars --tag benchmark-ia --var BENCH_HASH:" +
      digest +
      " --var BENCH_END:" +
      expires,
    { encoding: "utf8", env: { ...process.env, NO_COLOR: "1" } },
  );
  console.log(log);
  const url = log.match(/https:\/\/[a-z0-9]+-subjap-ai\.[a-z0-9-]+\.workers\.dev/i)?.[0];
  if (!url) throw Error("URL de prévisualisation introuvable");
  async function post(path, body) {
    const res = await fetch(url + path, {
      method: "POST",
      headers: { authorization, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(35000),
    });
    if (!res.ok) throw Error("Prévisualisation HTTP " + res.status);
    return res.json();
  }
  for (let i = 0; i < 6; i++) {
    try {
      const { ready } = await post("/ready", {});
      if (!ready) throw Error("Secrets absents de la prévisualisation");
      return (name, request) => post("/generate", { name, request });
    } catch (e) {
      if (i === 5) throw e;
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}
