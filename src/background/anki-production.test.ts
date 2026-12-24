import { expect, it, vi } from "vitest";
import { processProductionRequests } from "./anki-production";
import {
  markProductionBack,
  MIGAKU_AUDIO_CONTROLS_FRAGMENT,
  MIGAKU_BACK_TEMPLATE,
  MIGAKU_FRONT_TEMPLATE,
  MIGAKU_PRODUCTION_ACTIVATION_FRAGMENT,
  MIGAKU_PRODUCTION_BACK_TEMPLATE,
  MIGAKU_PRODUCTION_FRONT_TEMPLATE,
} from "./anki-presentation";

it("réserve les surfaces violettes aux deux faces de production d’une même note", () => {
  expect(MIGAKU_PRODUCTION_FRONT_TEMPLATE).toContain('class="production-card production-front"');
  expect(MIGAKU_PRODUCTION_BACK_TEMPLATE).toContain('class="card-shell back-card back-layout production-back"');
  expect(MIGAKU_FRONT_TEMPLATE).not.toContain("production-front");
  expect(MIGAKU_BACK_TEMPLATE).not.toContain("production-back");
});

it("met à jour le verso existant une seule fois sans perdre les personnalisations", () => {
  const before = '<div class="card-shell back-card back-layout perso">{{Mot}}</div>{{tts ja_JP:Mot}}';
  const after = markProductionBack(before);
  expect(after).toBe(before.replace("perso", "perso production-back"));
  expect(markProductionBack(after)).toBe(after);
});

it.each([
  ["iPhone", true, true],
  ["iPhone", false, false],
  ["iPad", true, true],
  ["Desktop", true, false],
])("prépare la relecture de phrase sur %s (lecture native disponible : %s)", (userAgent, available, tactile) => {
  const script = MIGAKU_AUDIO_CONTROLS_FRAGMENT.match(/<script[^>]*>([\s\S]*?)<\/script>/)![1]!;
  const audio = { classList: { add: vi.fn() } };
  const replay = { classList: { add: vi.fn() }, setAttribute: vi.fn() };
  const sentence = {
    contains: () => false, appendChild: vi.fn(), classList: { add: vi.fn() },
    childNodes: ["妥協", "しましょう！"], insertAdjacentHTML: vi.fn(),
  };
  const copy = { append: vi.fn() };
  const back = { closest: () => null, classList: { add: vi.fn() } };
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
    ".back-card": back,
    ".back-card .back-sentence": sentence,
    ".back-card .audio-control.audio-phrase": control,
  };
  const document = {
    querySelectorAll: (selector: string) => selector === ".audio-control" ? [control] : [],
    querySelector: (selector: string) => elements[selector] ?? null,
    createElement: () => copy,
    addEventListener: vi.fn(),
  };
  new Function("document", "navigator", "window", "setTimeout", script)(document, { userAgent }, {}, vi.fn());
  expect(sentence.appendChild).toHaveBeenCalledWith(control);
  if (tactile) {
    expect(sentence.classList.add).toHaveBeenCalledWith("sentence-replay");
    expect(replay.classList.add).toHaveBeenCalledWith("tappable");
    const speakerHost = userAgent === "iPhone" ? sentence : control;
    expect(speakerHost.insertAdjacentHTML).toHaveBeenCalledWith("beforeend", expect.stringContaining("sentence-speaker"));
  } else {
    expect(sentence.classList.add).not.toHaveBeenCalled();
    expect(control.insertAdjacentHTML).not.toHaveBeenCalled();
  }
  if (userAgent === "iPhone" && tactile) {
    expect(copy.append).toHaveBeenCalledWith(...sentence.childNodes);
    expect(sentence.appendChild).toHaveBeenNthCalledWith(1, copy);
  } else {
    expect(copy.append).not.toHaveBeenCalled();
  }
  expect(control.setAttribute).toHaveBeenCalledWith("aria-keyshortcuts", "Q");
  expect(control.setAttribute).toHaveBeenCalledWith("title", "Rejouer la phrase");
  if (userAgent === "iPhone") {
    expect(back.classList.add).toHaveBeenCalledWith("iphone-review");
    expect(control.classList.add).toHaveBeenCalledWith("audio-mobile", "tappable");
    expect(audio.classList.add).toHaveBeenCalledWith("tappable");
  } else {
    expect(back.classList.add).not.toHaveBeenCalledWith("iphone-review");
  }
});

it.each([
  ["iphone", "", "", false],
  ["ipad", "", "⚐ Marqueur 4 → Oral", false],
  ["iphone", "flag4", "", false],
  ["ipad", "flag4", "◷ Oral demandé", false],
  ["win", "flag4", "Production orale demandée", false],
  ["win", "flag2", "", true],
])("affiche la bonne action sur %s avec le drapeau %s", (platform, flag, label, button) => {
  const script = MIGAKU_PRODUCTION_ACTIVATION_FRAGMENT.match(/<script>([\s\S]*?)<\/script>/)![1]!;
  const block = { querySelector: () => null, replaceChildren: vi.fn(), remove: vi.fn() };
  const control = {
    closest: (selector: string) => selector === ".production-activation" || selector.includes("." + platform) ? block : null,
    addEventListener: vi.fn(),
  };
  const document = { getElementById: () => control, createElement: () => ({}) };
  new Function("document", "navigator", script.replace("{{CardFlag}}", flag))(document, { userAgent: "" });
  expect(block.remove).toHaveBeenCalledTimes(platform === "iphone" ? 1 : 0);
  if (!label) expect(block.replaceChildren).not.toHaveBeenCalled();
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
  expect(status.textContent).toBe("✓ Oral");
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
