/**
 * Models the extension may ask for, with their generation settings. A request
 * without a model (or from an older SubJap) gets the default: one Worker
 * serves every installed copy, updated or not.
 */
const MODELS = {
  // Kanji, synonyms and association: tightly framed, the cheap model suffices.
  "gemini-3.5-flash-lite": { maxOutputTokens: 900, temperature: 0.2 },
  // « Expliquer la phrase / le mot » need to understand the line: at "low" the
  // split skipped words (ままで) and cut words (偉 | そうな). Its thinking counts
  // in maxOutputTokens; it ignores temperature, which Google says to drop.
  "gemini-4-hydrogen": { maxOutputTokens: 16384, thinkingLevel: "medium" },
} satisfies Record<string, { maxOutputTokens: number; temperature?: number; thinkingLevel?: string }>;
type GeminiModel = keyof typeof MODELS;
const DEFAULT_MODEL: GeminiModel = "gemini-3.5-flash-lite";
const MAX_PROMPT_LENGTH = 20_000;
const MAX_SCHEMA_LENGTH = 20_000;
const GEMINI_TIMEOUT_MS = 25_000;
/** SubJap's extension ID is pinned by the key of its manifest. */
const DEFAULT_ALLOWED_ORIGINS = "chrome-extension://cahpadjckhokgbglcanpijmloignnecd";

interface Env {
  GEMINI_API_KEY: string;
  ALLOWED_ORIGINS?: string;
}

interface EnrichmentRequest {
  prompt: string;
  responseSchema: Record<string, unknown>;
  /** One of MODELS; the default when absent. */
  model?: string;
}

function isModel(value: unknown): value is GeminiModel {
  return typeof value === "string" && Object.hasOwn(MODELS, value);
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      /** `thought` marks a thought summary, never part of the answer. */
      parts?: Array<{ text?: string; thought?: boolean }>;
    };
  }>;
  error?: { message?: string };
}

function allowedOrigin(request: Request, env: Env): string {
  const origin = request.headers.get("Origin");
  if (!origin) return "";
  const allowed = (env.ALLOWED_ORIGINS ?? DEFAULT_ALLOWED_ORIGINS)
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  return allowed.includes("*") || allowed.includes(origin) ? origin : "";
}

function headers(request: Request, env: Env): Headers {
  const result = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    Vary: "Origin",
  });
  const origin = allowedOrigin(request, env);
  if (origin) {
    result.set("Access-Control-Allow-Origin", origin);
    result.set("Access-Control-Allow-Headers", "Content-Type");
    result.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  }
  return result;
}

function json(request: Request, env: Env, body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: headers(request, env) });
}

function isRequest(value: unknown): value is EnrichmentRequest {
  if (!value || typeof value !== "object") return false;
  const request = value as Record<string, unknown>;
  return (
    typeof request.prompt === "string" &&
    request.prompt.length > 0 &&
    request.prompt.length <= MAX_PROMPT_LENGTH &&
    typeof request.responseSchema === "object" &&
    request.responseSchema !== null &&
    JSON.stringify(request.responseSchema).length <= MAX_SCHEMA_LENGTH &&
    (request.model === undefined || isModel(request.model))
  );
}

function toGeminiSchema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(toGeminiSchema);
  if (!value || typeof value !== "object") return value;

  const result: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    // These constraints belong to the browser-side validation contract but
    // are not accepted by GenerateContent's responseSchema subset.
    if (key === "additionalProperties" || key === "maxLength") continue;
    result[key] = toGeminiSchema(child);
  }
  return result;
}

async function generate(
  request: EnrichmentRequest,
  env: Env,
): Promise<{ text: string; model: string }> {
  const model = isModel(request.model) ? request.model : DEFAULT_MODEL;
  const settings: { maxOutputTokens: number; temperature?: number; thinkingLevel?: string } = MODELS[model];
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
  const call = (withThinking: boolean): Promise<Response> =>
    fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": env.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: request.prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: toGeminiSchema(request.responseSchema),
          maxOutputTokens: settings.maxOutputTokens,
          ...(settings.temperature === undefined ? {} : { temperature: settings.temperature }),
          ...(withThinking && settings.thinkingLevel
            ? { thinkingConfig: { thinkingLevel: settings.thinkingLevel } }
            : {}),
        },
      }),
      signal: controller.signal,
    });
  try {
    let response = await call(true);
    let data = (await response.json()) as GeminiResponse;
    // Google documents the thinking level for its Interactions API only: should
    // generateContent refuse the field, answer at the model's default level.
    if (response.status === 400 && settings.thinkingLevel && /thinking/iu.test(data.error?.message ?? "")) {
      response = await call(false);
      data = (await response.json()) as GeminiResponse;
    }
    if (!response.ok) {
      throw new Error(data.error?.message ?? `Gemini HTTP ${response.status}.`);
    }
    const text = data.candidates?.[0]?.content?.parts
      ?.filter((part) => !part.thought)
      .map((part) => part.text ?? "")
      .join("")
      .trim();
    if (!text) throw new Error("Gemini n’a renvoyé aucun texte.");
    return { text, model };
  } finally {
    clearTimeout(timeout);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // Without this, any site or script that knows the address spends the
    // Gemini quota. A browser cannot forge Origin; a script outside one can:
    // this is not authentication, a Cloudflare rate limit bounds the rest.
    if (!allowedOrigin(request, env)) {
      return json(request, env, { error: "Origine non autorisée." }, 403);
    }
    if (request.method === "OPTIONS") return json(request, env, {});
    if (request.method !== "POST") {
      return json(request, env, { error: "Méthode non autorisée." }, 405);
    }
    if (!env.GEMINI_API_KEY) {
      return json(request, env, { error: "GEMINI_API_KEY est absent du Worker." }, 500);
    }

    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return json(request, env, { error: "Corps JSON invalide." }, 400);
    }
    if (!isRequest(payload)) {
      return json(request, env, { error: "Requête d’enrichissement invalide." }, 400);
    }

    try {
      return json(request, env, await generate(payload, env));
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return json(request, env, { error: `Gemini a dépassé ${GEMINI_TIMEOUT_MS / 1000} secondes.` }, 504);
      }
      console.error("Gemini enrichment failed", error);
      return json(
        request,
        env,
        { error: error instanceof Error ? error.message : "Erreur Gemini." },
        502,
      );
    }
  },
};
