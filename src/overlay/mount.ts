const surfaces = new Set<HTMLElement>();
/** Surfaces whose clicks are already kept from the player. */
const isolated = new WeakSet<HTMLElement>();
let listening = false;

/**
 * Players such as Artplayer listen for clicks on the whole document and, on
 * one outside their own frame, consider themselves unfocused: Space then stops
 * playing or pausing until the video is clicked. SubJap's surfaces sit outside
 * that frame, so their clicks stop here, once SubJap's own handlers (on the
 * surface itself, or capturing on the document) have run.
 */
function keepClicksFromPlayer(element: HTMLElement): void {
  if (isolated.has(element)) return;
  isolated.add(element);
  for (const type of ["click", "contextmenu"]) {
    element.addEventListener(type, (event) => event.stopPropagation());
  }
}

/** Stay above the player normally, and inside the browser's fullscreen layer. */
export function mountVideoSurface(element: HTMLElement): void {
  keepClicksFromPlayer(element);
  const parent = document.fullscreenElement instanceof HTMLElement &&
    !(document.fullscreenElement instanceof HTMLVideoElement)
    ? document.fullscreenElement : document.body;
  if (element.parentElement !== parent) parent.appendChild(element);
  surfaces.add(element);
  if (listening) return;
  listening = true;
  document.addEventListener("fullscreenchange", () => {
    for (const surface of surfaces) {
      if (surface.isConnected) mountVideoSurface(surface);
      else surfaces.delete(surface);
    }
  });
}

export function forgetVideoSurface(element: HTMLElement): void {
  surfaces.delete(element);
}
