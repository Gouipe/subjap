import {
  ANKI_PRODUCTION_BLUE_FLAG,
  ANKI_PRODUCTION_REQUEST_TAG,
  MIGAKU_COMPREHENSION_TEMPLATE_NAME,
} from "./anki-presentation";

export const MIGAKU_MODEL_NAME = "Migaku Memory";
export const MIGAKU_IMPORT_MODEL_NAME = "Migaku Memory Import";
export const PRODUCTION_FIELD = "Production";

type Invoke = <T>(action: string, params: Record<string, unknown>) => Promise<T>;
type RequestCard = { cardId: number; note: number };
type RequestNote = { noteId: number; fields: Record<string, { value: string }> };

const blueRequests = [
  `flag:${ANKI_PRODUCTION_BLUE_FLAG}`,
  `"card:${MIGAKU_COMPREHENSION_TEMPLATE_NAME}"`,
  `("note:${MIGAKU_MODEL_NAME}" or "note:${MIGAKU_IMPORT_MODEL_NAME}")`,
].join(" ");

/** Desktop tags belong to notes, while AnkiMobile flags belong to individual cards. */
export async function processProductionRequests(invoke: Invoke, settle: () => Promise<Set<number>>) {
  const tagged = await invoke<number[]>("findNotes", { query: `tag:${ANKI_PRODUCTION_REQUEST_TAG}` });
  const cards = await invoke<number[]>("findCards", { query: blueRequests });
  const flagged = cards.length ? await invoke<RequestCard[]>("cardsInfo", { cards }) : [];
  const noteIds = [...new Set([...tagged, ...flagged.map((card) => card.note)])];
  if (noteIds.length) {
    const notes = await invoke<RequestNote[]>("notesInfo", { notes: noteIds });
    const actions = notes
      .filter(({ fields }) => fields[PRODUCTION_FIELD]?.value.trim() === "")
      .map(({ noteId }) => ({
        action: "updateNoteFields",
        version: 6,
        params: { note: { id: noteId, fields: { [PRODUCTION_FIELD]: "active" } } },
      }));
    if (actions.length) await invoke("multi", { actions });
  }

  // A multi request can partially fail. Only acknowledge observed sister cards.
  const confirmed = await settle();
  const notes = tagged.filter((id) => confirmed.has(id));
  if (notes.length) await invoke("removeTags", { notes, tags: ANKI_PRODUCTION_REQUEST_TAG });
  const completed = flagged.filter(({ note }) => confirmed.has(note));
  if (!completed.length) return;

  // A sync or manual edit may have replaced the blue flag during processing.
  const stillBlue = new Set(await invoke<number[]>("findCards", { query: blueRequests }));
  for (const { cardId } of completed) {
    if (!stillBlue.has(cardId)) continue;
    const result = await invoke<unknown[]>("setSpecificValueOfCard", {
      card: cardId, keys: ["flags"], newValues: [0],
    });
    if (result[0] !== true) console.warn("[SubJap] Could not clear production flag", cardId, result);
  }
}
