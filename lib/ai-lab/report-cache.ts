const AI_LAB_REPORT_CACHE_PREFIX = "licitacheck:ai-lab-report:";

function storageKey(analysisId: string) {
  return `${AI_LAB_REPORT_CACHE_PREFIX}${analysisId.trim()}`;
}

export function writeCachedAiLabReport(analysisId: string, report: unknown) {
  if (typeof window === "undefined" || !analysisId.trim()) {
    return;
  }

  try {
    window.sessionStorage.setItem(storageKey(analysisId), JSON.stringify(report));
  } catch {
    // Ignore storage failures; the live poll will still work.
  }
}

export function readCachedAiLabReport<T = Record<string, unknown>>(analysisId: string): T | null {
  if (typeof window === "undefined" || !analysisId.trim()) {
    return null;
  }

  try {
    const raw = window.sessionStorage.getItem(storageKey(analysisId));
    if (!raw) {
      return null;
    }

    window.sessionStorage.removeItem(storageKey(analysisId));
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}
