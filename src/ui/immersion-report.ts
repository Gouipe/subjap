import { useEffect, useState } from "react";
import { sendMessage } from "@/core/messaging";
import { REMINDER_KEY, reminderDue, readyForReview, type Progress } from "@/core/immersion-report";

async function downloadReport(): Promise<Progress> {
  const report = await sendMessage("immersion:export", {});
  const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = "subjap-immersion-" + report.exportedAt.slice(0, 10) + ".json";
    link.click();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
  return report.progress;
}

export function useImmersionReport(surface: "options" | "popup") {
  const [reminder, setReminder] = useState<number | null>(null);
  const [progress, setProgress] = useState<Progress>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let revision = 0;
    async function refresh() {
      const current = ++revision;
      try {
        const value = (await chrome.storage.local.get(REMINDER_KEY))[REMINDER_KEY];
        if (current !== revision) return;
        setReminder(typeof value === "number" ? value : null);
        if (surface === "popup" && !reminderDue(value)) return;
        const next = await sendMessage("immersion:progress", {});
        if (current === revision) setProgress(next);
      } catch {
        if (current === revision) setError("Impossible de lire le bilan d’immersion.");
      }
    }
    function changed(changes: Record<string, chrome.storage.StorageChange>, area: string) {
      if (area === "local" && REMINDER_KEY in changes) void refresh();
    }
    void refresh();
    chrome.storage.onChanged.addListener(changed);
    if (surface === "options") window.addEventListener("focus", refresh);
    return () => {
      revision++;
      chrome.storage.onChanged.removeListener(changed);
      window.removeEventListener("focus", refresh);
    };
  }, [surface]);

  async function act(action: "enable" | "disable" | "later" | "export") {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (action === "export") {
        const next = await downloadReport();
        setProgress(next);
        setNotice("Téléchargement du bilan demandé.");
        if (!readyForReview(next)) return;
      }
      const value = action === "later" ? Date.now() + 7 * 86_400_000 : action === "enable" ? 0 : null;
      if (value === null) await chrome.storage.local.remove(REMINDER_KEY);
      else await chrome.storage.local.set({ [REMINDER_KEY]: value });
      setReminder(value);
    } catch {
      setError("Action impossible. Réessayez depuis les options de SubJap.");
    } finally {
      setBusy(false);
    }
  }

  return { reminder, progress, busy, error, notice, act };
}
