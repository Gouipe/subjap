import { describe, expect, it } from "vitest";
import type { Token } from "@/core/types";
import { WordPopover } from "./popover";

const token: Token = {
  surface: "ケンカ",
  lemma: "ケンカ",
  reading: "けんか",
  partOfSpeech: ["名詞"],
};

describe("WordPopover", () => {
  it("shows a fallback when no dictionary entry is available", () => {
    const popover = new WordPopover({
      onToggleKnown: () => undefined,
      onToggleIgnored: () => undefined,
      onMine: () => undefined,
    });
    document.body.appendChild(popover.getElement());

    popover.show({ anchor: popover.getElement(), token, entry: null });

    expect(
      popover.getElement().querySelector(".subjap-popover__defs")?.textContent,
    ).toBe("Aucune définition dans le dictionnaire");

    popover.destroy();
  });

  it("shows the dictionary form and its reading without redundant labels", () => {
    const inflectedToken: Token = {
      surface: "取れた",
      dictionaryForm: "取れる",
      lemma: "取れる",
      reading: "とれた",
      partOfSpeech: ["動詞"],
    };
    const popover = new WordPopover({
      onToggleKnown: () => undefined,
      onToggleIgnored: () => undefined,
      onMine: () => undefined,
    });
    document.body.appendChild(popover.getElement());

    popover.show({
      anchor: popover.getElement(),
      token: inflectedToken,
      entry: {
        headword: "取れる",
        reading: "トレル",
        partOfSpeech: ["動詞"],
        senses: [{ glosses: ["to come off"] }],
        common: true,
      },
    });

    expect(
      popover.getElement().querySelector(".subjap-popover__surface")?.textContent,
    ).toBe("取れる");
    expect(
      popover.getElement().querySelector(".subjap-popover__dictionary"),
    ).toBeNull();
    expect(
      popover.getElement().querySelector(".subjap-popover__reading")?.textContent,
    ).toBe("とれる");

    popover.destroy();
  });

  it("preserves both ranks across state changes and clears stale ranks on reopening", () => {
    const popover = new WordPopover({
      onToggleKnown: () => undefined,
      onToggleIgnored: () => undefined,
      onMine: () => undefined,
    });
    const anchor = popover.getElement();
    document.body.appendChild(anchor);
    const ranks = () => anchor.querySelector(".subjap-popover__rank")?.textContent;
    popover.show({
      anchor, token, wordStatus: "known", ankiNoteCount: 2, ankiYoung: true,
      frequencyRanks: { anime: 1, conversation: 12_345 },
    });
    const expected = "Anime 1ᵉʳ · Conversation 12\u202f345ᵉ";
    expect(ranks()).toBe(expected);
    expect(anchor.querySelector(".subjap-popover__mined")?.textContent).toBe("Déjà miné ×2 · en cours");
    for (const [selector, pressed] of [
      [".subjap-btn--toggle-known", "false"],
      [".subjap-btn--toggle-ignored", "true"],
    ] as const) {
      const button = anchor.querySelector<HTMLButtonElement>(selector);
      button?.click();
      expect(button?.getAttribute("aria-pressed")).toBe(pressed);
      expect(ranks()).toBe(expected);
    }
    popover.hide();
    popover.show({ anchor, token, frequencyRanks: { conversation: 25, conversationBase: "話" } });
    expect(ranks()).toBe("Anime — · Conversation 25ᵉ (話)");
    popover.show({ anchor, token, frequencyRanks: { anime: 2, animeBase: "話", conversation: 25 } });
    expect(ranks()).toBe("Anime 2ᵉ (話) · Conversation 25ᵉ");
    popover.show({ anchor, token, frequencyRanks: { anime: 601, animeJiten: true } });
    expect(ranks()).toBe("Anime 601ᵉ (Jiten) · Conversation —");
    popover.show({ anchor, token, frequencyRanks: { anime: 2, conversation: 0, conversationBase: "話" } });
    expect(ranks()).toBe("Anime 2ᵉ · Conversation —");
    popover.show({ anchor, token, frequencyRanks: { anime: NaN, conversation: -1 } });
    expect(ranks()).toBe("");
    popover.show({ anchor, token });
    expect(ranks()).toBe("");
    popover.destroy();
  });

  it("hides immediately before the mining callback starts", () => {
    let callbackPopover: WordPopover | null = null;
    const popover = new WordPopover({
      onToggleKnown: () => undefined,
      onToggleIgnored: () => undefined,
      onMine: () => {
        expect(callbackPopover?.getElement().style.display).toBe("none");
      },
    });
    callbackPopover = popover;
    document.body.appendChild(popover.getElement());

    popover.show({ anchor: popover.getElement(), token, entry: null });
    popover.getElement().querySelector<HTMLButtonElement>(".subjap-btn--mine")?.click();

    expect(popover.getElement().classList.contains("subjap-popover--visible")).toBe(false);
    popover.destroy();
  });
});
