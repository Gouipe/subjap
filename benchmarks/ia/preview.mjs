import { generate, productionSettings } from "../../worker/src/index";
import { models } from "./models.mjs";

// Entrée réservée à wrangler versions upload. Aucun routage de production.
export default {
  async fetch(req, env) {
    const auth = req.headers.get("authorization") ?? "";
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(auth));
    const digest = Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join(
      "",
    );
    if (req.method !== "POST" || digest !== env.BENCH_HASH || !(Date.now() < Number(env.BENCH_END)))
      return new Response(null, { status: 403 });
    if (new URL(req.url).pathname === "/ready")
      return Response.json({ ready: !!env.OPENAI_API_KEY && !!env.GEMINI_API_KEY });
    const { name, request } = await req.json();
    if (!Object.hasOwn(models, name)) return new Response(null, { status: 400 });
    return Response.json(
      await measure(request, env, models[name] ?? productionSettings(request.model)),
    );
  },
};
export async function measure(request, env, settings) {
  const call = { settings };
  const start = Date.now();
  try {
    const answer = await generate(request, env, settings, async (url, init) => {
      const response = await fetch(url, init);
      call.status = response.status;
      const data = await response.clone().json();
      call.code = data.error?.status ?? data.error?.code;
      call.version = data.modelVersion ?? data.model;
      const usage = data.usageMetadata ?? data.usage;
      call.input = usage?.promptTokenCount ?? usage?.input_tokens;
      call.output =
        usage?.output_tokens ??
        (usage?.totalTokenCount != null ? usage.totalTokenCount - call.input : undefined);
      call.thinking = usage?.thoughtsTokenCount ?? usage?.output_tokens_details?.reasoning_tokens;
      return response;
    });
    call.text = answer.text;
  } catch (e) {
    call.error =
      e.name === "AbortError"
        ? "timeout"
        : call.status >= 400
          ? "HTTP " + call.status
          : "génération";
  }
  call.ms = Date.now() - start;
  return call;
}
