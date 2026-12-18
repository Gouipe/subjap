// USD par million de jetons, tarif standard hors remise de cache.
export const rates = {
  "gpt-6.2-sol": [2, 10],
  "gemini-3.5-flash-lite": [0.3, 2.5],
  "gemini-helium": [1.5, 7.5],
};
export const models = {
  production: null,
  "sol-low": {
    provider: "openai",
    apiModel: "gpt-6.2-sol",
    reasoningEffort: "low",
    maxOutputTokens: 16384,
  },
  ...Object.fromEntries(
    ["minimal", "low", "medium", "high", "xhigh"].map((level) => [
      "helium-" + level,
      {
        provider: "gemini",
        apiModel: "gemini-helium",
        thinkingLevel: level.toUpperCase(),
        maxOutputTokens: 16384,
      },
    ]),
  ),
};
