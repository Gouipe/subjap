// ---------------------------------------------------------------------------
// SubJap — Overlay module barrel export
// ---------------------------------------------------------------------------

export { OverlayRenderer, createPlaceholderOverlay } from "./renderer";
export {
  WordPopover,
  getPopover,
  showPopover,
  hidePopover,
  destroyPopover,
  setPopoverMiningUnready,
  setPopoverWordExplanation,
  visiblePopoverToken,
  explainPopoverWord,
} from "./popover";
