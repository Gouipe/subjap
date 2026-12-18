type GeminiSettings = {
  provider: "gemini";
  apiModel: string;
  maxOutputTokens: number;
  temperature?: number;
  thinkingLevel?: string;
};
type OpenAISettings = {
  provider: "openai";
  apiModel: string;
  maxOutputTokens: number;
  reasoningEffort?: string;
};
type ModelSettings = GeminiSettings | OpenAISettings;

const SOL_SETTINGS: OpenAISettings = {
  provider: "openai",
  apiModel: "gpt-6.2-sol",
  maxOutputTokens: 16_384,
  reasoningEffort: "medium",
};

/**
 * Models the extension may ask for. Keep the old Hydrogen name as an alias so
 * already-installed SubJap copies switch providers when this Worker is deployed.
 */
const MODELS = {
  // Kanji, synonyms and association: tightly framed, the cheap model suffices.
  "gemini-3.5-flash-lite": {
    provider: "gemini",
    apiModel: "gemini-3.5-flash-lite",
    maxOutputTokens: 900,
    temperature: 0.2,
  },
  "gemini-4-hydrogen": SOL_SETTINGS,
  "gpt-6.2-sol": SOL_SETTINGS,
} satisfies Record<string, ModelSettings>;
type AiModel = keyof typeof MODELS;
const DEFAULT_MODEL: AiModel = "gemini-3.5-flash-lite";
const MAX_PROMPT_LENGTH = 20_000;
const MAX_SCHEMA_LENGTH = 20_000;
const GEMINI_TIMEOUT_MS = 25_000;
const OPENAI_TIMEOUT_MS = 25_000;
/** SubJap's extension ID is pinned by the key of its manifest. */
const DEFAULT_ALLOWED_ORIGINS = "chrome-extension://cahpadjckhokgbglcanpijmloignnecd";

interface Env {
  GEMINI_API_KEY?: string;
  OPENAI_API_KEY?: string;
  ALLOWED_ORIGINS?: string;
}

interface EnrichmentRequest {
  prompt: string;
  responseSchema: Record<string, unknown>;
  /** One of MODELS; the default when absent. */
  model?: string;
}

function isModel(value: unknown): value is AiModel {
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

function toOpenAISchema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(toOpenAISchema);
  if (!value || typeof value !== "object") return value;

  const result: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    // The browser validates string lengths after parsing; omitting this keeps
    // provider-specific schema constraints out of the upstream contract.
    if (key === "maxLength") continue;
    result[key] = toOpenAISchema(child);
  }
  return result;
}

interface OpenAIResponse {
  output?: Array<{
    content?: Array<{ type?: string; text?: string; refusal?: string }>;
  }>;
  status?: string;
  incomplete_details?: { reason?: string };
  error?: { message?: string };
}

async function generateOpenAI(
  request: EnrichmentRequest,
  settings: OpenAISettings,
  env: Env,
  transport: typeof fetch,
): Promise<{ text: string; model: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), OPENAI_TIMEOUT_MS);
  try {
    const response = await transport("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: settings.apiModel,
        input: request.prompt,
        reasoning: settings.reasoningEffort ? { effort: settings.reasoningEffort } : undefined,
        max_output_tokens: settings.maxOutputTokens,
        store: false,
        text: {
          format: {
            type: "json_schema",
            name: "subjap_explanation",
            strict: true,
            schema: toOpenAISchema(request.responseSchema),
          },
        },
      }),
      signal: controller.signal,
    });
    const data = (await response.json()) as OpenAIResponse;
    if (!response.ok) {
      throw new Error(data.error?.message ?? `OpenAI HTTP ${response.status}.`);
    }
    const content = data.output?.flatMap((item) => item.content ?? []) ?? [];
    const refusal = content.find((part) => part.type === "refusal")?.refusal;
    if (refusal) throw new Error(`OpenAI a refusé la demande : ${refusal}`);
    if (data.status === "incomplete") {
      throw new Error(`Réponse OpenAI incomplète (${data.incomplete_details?.reason ?? "raison inconnue"}).`);
    }
    const text = content
      .filter((part) => part.type === "output_text")
      .map((part) => part.text ?? "")
      .join("")
      .trim();
    if (!text) throw new Error("OpenAI n’a renvoyé aucun texte.");
    return { text, model: settings.apiModel };
  } finally {
    clearTimeout(timeout);
  }
}

export function productionSettings(model?: string): ModelSettings {
  return MODELS[isModel(model) ? model : DEFAULT_MODEL];
}

export async function generate(
  request: EnrichmentRequest,
  env: Env,
  settings: ModelSettings = productionSettings(request.model),
  transport: typeof fetch = fetch,
): Promise<{ text: string; model: string }> {
  if (settings.provider === "openai") return generateOpenAI(request, settings, env, transport);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
  const call = (): Promise<Response> =>
    transport(`https://generativelanguage.googleapis.com/v1beta/models/${settings.apiModel}:generateContent`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": env.GEMINI_API_KEY!,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: request.prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: toGeminiSchema(request.responseSchema),
          maxOutputTokens: settings.maxOutputTokens,
          thinkingConfig: settings.thinkingLevel ? { thinkingLevel: settings.thinkingLevel } : undefined,
          ...(settings.temperature === undefined ? {} : { temperature: settings.temperature }),
        },
      }),
      signal: controller.signal,
    });
  try {
    const response = await call();
    let data = (await response.json()) as GeminiResponse;
    if (!response.ok) {
      throw new Error(data.error?.message ?? `Gemini HTTP ${response.status}.`);
    }
    const text = data.candidates?.[0]?.content?.parts
      ?.filter((part) => !part.thought)
      .map((part) => part.text ?? "")
      .join("")
      .trim();
    if (!text) throw new Error("Gemini n’a renvoyé aucun texte.");
    return { text, model: settings.apiModel };
  } finally {
    clearTimeout(timeout);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // Without this, any site or script that knows the address spends the
    // model API budget. A browser cannot forge Origin; a script outside one can:
    // this is not authentication, a Cloudflare rate limit bounds the rest.
    if (!allowedOrigin(request, env)) {
      return json(request, env, { error: "Origine non autorisée." }, 403);
    }
    if (request.method === "OPTIONS") return json(request, env, {});
    if (request.method !== "POST") {
      return json(request, env, { error: "Méthode non autorisée." }, 405);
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

    const model = isModel(payload.model) ? payload.model : DEFAULT_MODEL;
    const settings = MODELS[model];
    if (settings.provider === "openai" && !env.OPENAI_API_KEY) {
      return json(request, env, { error: "OPENAI_API_KEY est absent du Worker." }, 500);
    }
    if (settings.provider === "gemini" && !env.GEMINI_API_KEY) {
      return json(request, env, { error: "GEMINI_API_KEY est absent du Worker." }, 500);
    }

    try {
      return json(request, env, await generate(payload, env));
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        const timeoutMs = settings.provider === "openai" ? OPENAI_TIMEOUT_MS : GEMINI_TIMEOUT_MS;
        const provider = settings.provider === "openai" ? "OpenAI" : "Gemini";
        return json(request, env, { error: `${provider} a dépassé ${timeoutMs / 1000} secondes.` }, 504);
      }
      console.error(`${settings.provider} enrichment failed`, error);
      return json(
        request,
        env,
        { error: error instanceof Error ? error.message : "Erreur IA." },
        502,
      );
    }
  },
};
