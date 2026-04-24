export type RadarDetailSnapshot = {
  numeroControlePncp: string;
  procurementNumber: string | null;
  caseName: string;
  agency: string;
  uf: string | null;
  city: string | null;
  modality: string | null;
  objectSummary: string;
  estimatedValue: number | null;
  publishedAt: string | null;
  openingAt: string | null;
  closingAt: string | null;
  status: string | null;
  pncpUrl: string;
  processUrl: string | null;
  analysisStatus?: "NOT_ANALYZED" | "PROCESSING" | "ANALYZED";
  analysisId?: string | null;
};

const RADAR_DETAIL_CACHE_KEY = "licitacheck:radar-detail-snapshot";

export function writeRadarDetailSnapshot(snapshot: RadarDetailSnapshot) {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.sessionStorage.setItem(RADAR_DETAIL_CACHE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore cache write failures.
  }
}

export function readRadarDetailSnapshot(numeroControlePncp: string) {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.sessionStorage.getItem(RADAR_DETAIL_CACHE_KEY);
    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw) as Partial<RadarDetailSnapshot> | null;
    if (!parsed || parsed.numeroControlePncp !== numeroControlePncp) {
      return null;
    }

    return {
      numeroControlePncp: String(parsed.numeroControlePncp ?? ""),
      procurementNumber: typeof parsed.procurementNumber === "string" ? parsed.procurementNumber : null,
      caseName: typeof parsed.caseName === "string" ? parsed.caseName : "Edital",
      agency: typeof parsed.agency === "string" ? parsed.agency : "Órgão não informado",
      uf: typeof parsed.uf === "string" ? parsed.uf : null,
      city: typeof parsed.city === "string" ? parsed.city : null,
      modality: typeof parsed.modality === "string" ? parsed.modality : null,
      objectSummary: typeof parsed.objectSummary === "string" ? parsed.objectSummary : "",
      estimatedValue: typeof parsed.estimatedValue === "number" ? parsed.estimatedValue : null,
      publishedAt: typeof parsed.publishedAt === "string" ? parsed.publishedAt : null,
      openingAt: typeof parsed.openingAt === "string" ? parsed.openingAt : null,
      closingAt: typeof parsed.closingAt === "string" ? parsed.closingAt : null,
      status: typeof parsed.status === "string" ? parsed.status : null,
      pncpUrl: typeof parsed.pncpUrl === "string" ? parsed.pncpUrl : "",
      processUrl: typeof parsed.processUrl === "string" ? parsed.processUrl : null,
      analysisStatus:
        parsed.analysisStatus === "PROCESSING" ||
        parsed.analysisStatus === "ANALYZED" ||
        parsed.analysisStatus === "NOT_ANALYZED"
          ? parsed.analysisStatus
          : "NOT_ANALYZED",
      analysisId: typeof parsed.analysisId === "string" ? parsed.analysisId : null
    } satisfies RadarDetailSnapshot;
  } catch {
    return null;
  }
}
