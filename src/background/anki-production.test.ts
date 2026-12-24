import { expect, it, vi } from "vitest";
import { processProductionRequests } from "./anki-production";
import { MIGAKU_AUDIO_CONTROLS_FRAGMENT, MIGAKU_PRODUCTION_ACTIVATION_FRAGMENT } from "./anki-presentation";

it.each([
  ["iPhone", true, true],
  ["iPhone", false, false],
  ["Desktop", true, false],
])("prépare la relecture de phrase sur %s (lecture native disponible : %s)", (userAgent, available, tactile) => {
  const script = MIGAKU_AUDIO_CONTROLS_FRAGMENT.match(/<script[^>]*>([\s\S]*?)<\/script>/)![1]!;
  const audio = { classList: { add: vi.fn() } };
  const replay = { classList: { add: vi.fn() }, setAttribute: vi.fn() };
  const sentence = { contains: () => false, appendChild: vi.fn(), classList: { add: vi.fn() } };
  const control = {
    closest: () => null,
    matches: (selector: string) => selector === ".audio-phrase",
    querySelector: (selector: string) => selector === ".audio" ? audio : available ? replay : null,
    classList: { add: vi.fn() },
    setAttribute: vi.fn(),
    removeAttribute: vi.fn(),
    insertAdjacentHTML: vi.fn(),
  };
  const elements: Record<string, unknown> = {
    ".back-card": { closest: () => null, classList: { add: vi.fn() } },
    ".back-card .back-sentence": sentence,
    ".back-card .audio-control.audio-phrase": control,
  };
  const document = {
    querySelectorAll: (selector: string) => selector === ".audio-control" ? [control] : [],
    querySelector: (selector: string) => elements[selector] ?? null,
    createElement: () => ({ setAttribute: vi.fn() }),
    addEventListener: vi.fn(),
  };
  new Function("document", "navigator", "window", "setTimeout", script)(document, { userAgent }, {}, vi.fn());
  expect(sentence.appendChild).toHaveBeenCalledWith(control);
  if (tactile) {
    expect(sentence.classList.add).toHaveBeenCalledWith("sentence-replay");
    expect(replay.classList.add).toHaveBeenCalledWith("tappable");
    expect(control.insertAdjacentHTML).toHaveBeenCalledWith("beforeend", expect.stringContaining("sentence-speaker"));
  } else {
    expect(sentence.classList.add).not.toHaveBeenCalled();
    expect(control.insertAdjacentHTML).not.toHaveBeenCalled();
  }
  expect(control.setAttribute).toHaveBeenCalledWith("aria-keyshortcuts", "Q");
  expect(control.setAttribute).toHaveBeenCalledWith("title", "Rejouer la phrase");
  if (userAgent === "iPhone") {
    expect(control.classList.add).toHaveBeenCalledWith("audio-mobile", "tappable");
    expect(audio.classList.add).toHaveBeenCalledWith("tappable");
  }
});

it.each([
  ["iphone", "", "⚐ Marqueur 4 → Oral", false],
  ["ipad", "flag4", "◷ Oral demandé", false],
  ["win", "flag4", "Production orale demandée", false],
  ["win", "flag2", "", true],
])("affiche la bonne action sur %s avec le drapeau %s", (platform, flag, label, button) => {
  const script = MIGAKU_PRODUCTION_ACTIVATION_FRAGMENT.match(/<script>([\s\S]*?)<\/script>/)![1]!;
  const block = { querySelector: () => null, replaceChildren: vi.fn() };
  const control = {
    closest: (selector: string) => selector === ".production-activation" || selector.includes("." + platform) ? block : null,
    addEventListener: vi.fn(),
  };
  const document = { getElementById: () => control, createElement: () => ({}) };
  new Function("document", "navigator", script.replace("{{CardFlag}}", flag))(document, { userAgent: "" });
  if (button) expect(block.replaceChildren).not.toHaveBeenCalled();
  else expect(block.replaceChildren).toHaveBeenCalledWith(expect.objectContaining({ textContent: expect.stringContaining(label) }));
  expect(control.addEventListener).toHaveBeenCalledTimes(button ? 1 : 0);
});

it("affiche la carte orale créée dans la fiche du mot sur iPhone", () => {
  const script = MIGAKU_AUDIO_CONTROLS_FRAGMENT.match(/<script[^>]*>([\s\S]*?)<\/script>/)![1]!;
  const status = { textContent: "Production orale activée" };
  const activation = { querySelector: (selector: string) => selector === ".oral-created" ? status : null };
  const sheet = { contains: () => false, appendChild: vi.fn() };
  const elements: Record<string, unknown> = {
    ".back-card": { closest: () => null, classList: { add: vi.fn() } },
    ".production-activation": activation,
    ".back-layout .word-sheet": sheet,
  };
  const document = {
    querySelector: (selector: string) => elements[selector] ?? null,
    querySelectorAll: () => [],
    addEventListener: vi.fn(),
  };
  new Function("document", "navigator", "window", "setTimeout", script)(
    document, { userAgent: "iPhone" }, {}, (run: () => void) => run(),
  );
  expect(sheet.appendChild).toHaveBeenCalledWith(activation);
  expect(status.textContent).toBe("✓ Carte orale créée");
});

it("regroupe les demandes mobile et ordinateur et conserve les demandes sans sœur", async () => {
  const invoke = vi.fn()
    .mockResolvedValueOnce([11, 12])
    .mockResolvedValueOnce([51, 52, 53])
    .mockResolvedValueOnce([{ cardId: 51, note: 11 }, { cardId: 52, note: 12 }, { cardId: 53, note: 13 }])
    .mockResolvedValueOnce([
      { noteId: 11, fields: { Production: { value: "" } } },
      { noteId: 12, fields: { Production: { value: "" } } },
      { noteId: 13, fields: { Production: { value: "active" } } },
    ])
    .mockResolvedValueOnce([null, { error: "échec" }])
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce([51, 52]) // La carte 53 a changé de couleur.
    .mockResolvedValueOnce([true]);
  await processProductionRequests(invoke, async () => new Set([11, 13]));
  expect(invoke).toHaveBeenCalledWith("findCards", {
    query: 'flag:4 "card:Compréhension" ("note:Migaku Memory" or "note:Migaku Memory Import")',
  });
  expect(invoke).toHaveBeenCalledWith("notesInfo", { notes: [11, 12, 13] });
  expect(invoke).toHaveBeenCalledWith("multi", {
    actions: [11, 12].map((id) => ({
      action: "updateNoteFields", version: 6,
      params: { note: { id, fields: { Production: "active" } } },
    })),
  });
  expect(invoke).toHaveBeenCalledWith("removeTags", { notes: [11], tags: "subjap::production-demandee" });
  expect(invoke.mock.calls.filter(([action]) => action === "setSpecificValueOfCard")).toEqual([
    ["setSpecificValueOfCard", { card: 51, keys: ["flags"], newValues: [0] }],
  ]);
});

it("reprend une demande bleue déjà activée sans recréer la carte", async () => {
  const invoke = vi.fn()
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([51])
    .mockResolvedValueOnce([{ cardId: 51, note: 11 }])
    .mockResolvedValueOnce([{ noteId: 11, fields: { Production: { value: "active" } } }])
    .mockResolvedValueOnce([51])
    .mockResolvedValueOnce([true]);
  await processProductionRequests(invoke, async () => new Set([11]));
  expect(invoke.mock.calls.map(([action]) => action)).toEqual([
    "findNotes", "findCards", "cardsInfo", "notesInfo", "findCards", "setSpecificValueOfCard",
  ]);
});
