import { encounterBatch } from "@/core/immersion";
import { sendMessage } from "@/core/messaging";
import type { RenderedCue } from "@/core/types";

const MIN_VISIBLE_MS = 350;

// Only observe lines with studied words. Nothing runs on the playback clock.
export function observeEncounter(
  line: HTMLElement,
  cue: RenderedCue,
  markYoung: boolean,
  blurred: boolean,
): (() => void) | undefined {
  if (!cue.spans.some(span => span.studiedKey) || typeof IntersectionObserver === "undefined") return;
  const batch = encounterBatch(cue, markYoung);
  if (!batch) return;

  let inView = false;
  let timer: number | undefined;
  const observer = new IntersectionObserver(entries => {
    inView = (entries.at(-1)?.intersectionRatio ?? 0) >= 0.5;
    update();
  }, { threshold: 0.5 });

  function readable(): boolean {
    return inView && !document.hidden && line.isConnected && (!blurred || line.matches(":hover"));
  }

  function update(): void {
    if (!readable()) {
      window.clearTimeout(timer);
      timer = undefined;
    } else if (timer === undefined) {
      timer = window.setTimeout(() => {
        timer = undefined;
        if (!readable()) return;
        stop();
        void sendMessage("immersion:record", batch!).catch(error =>
          console.warn("[SubJap] Rencontres non enregistrées", error));
      }, MIN_VISIBLE_MS);
    }
  }

  function stop(): void {
    window.clearTimeout(timer);
    observer.disconnect();
    document.removeEventListener("visibilitychange", update);
    line.removeEventListener("mouseenter", update);
    line.removeEventListener("mouseleave", update);
    inView = false;
  }

  document.addEventListener("visibilitychange", update);
  if (blurred) {
    line.addEventListener("mouseenter", update);
    line.addEventListener("mouseleave", update);
  }
  observer.observe(line);
  return stop;
}
