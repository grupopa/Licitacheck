export type RadarDetailSnapshot = {
  numeroControlePncp: string;
  source: "PNCP" | "DOU" | "DOE_SP" | "DOE_MG" | "QUERIDO_DIARIO" | "LICITANET" | "PORTAL"
    | "SC" | "AL" | "DF" | "MA" | "PI" | "SE" | "TO" | "MT" | "RO" | "MG" | "BA" | "PA" | "PE" | "PB"
    | "AM" | "RS" | "AC" | "AP" | "CE" | "ES" | "GO" | "MS" | "PR" | "RJ" | "RN" | "RR" | "SP"
    | "LICITARDIGITAL";
  confidence: "HIGH" | "MEDIUM" | "LOW";
  procurementNumber: string | null;
  publicBiddingLabel: string | null;
  publicBiddingNumber: string | null;
  publicBiddingYear: string | null;
  publicBiddingModality: string | null;
  publicBiddingType: string | null;
  publicBiddingIdentitySource: string | null;
  publicBiddingIdentityConfidence: string | null;
  pncpControlNumber: string | null;
  pncpVisibleTitle: string | null;
  caseName: string;
  agency: string;
  uf: string | null;
  city: string | null;
  modality: string | null;
  objectRaw?: string | null;
  objectClean?: string | null;
  objectSummary: string;
  objectCategory?: string | null;
  objectSubtype?: string | null;
  objectRemovedPrefix?: string | null;
  estimatedValue: number | null;
  publishedAt: string | null;
  openingAt: string | null;
  closingAt: string | null;
  status: string | null;
  pncpUrl: string;
  sourceUrl: string | null;
  sourceRawText: string | null;
  externalProcessNumber: string | null;
  externalPortalName: string | null;
  editalAvailable: boolean;
  possibleDuplicateOf: string | null;
  duplicateCandidate: boolean;
  duplicateReason: string | null;
  duplicateScore: number | null;
  portalStatus: "NONE" | "PENDING" | "ENRICHED" | "CANDIDATE" | "FAILED" | "DISABLED";
  portalSourceName: string | null;
  portalSourceUrl: string | null;
  portalRawMetadata: unknown;
  portalEnrichedAt: string | null;
  enrichmentCandidate: unknown;
  enrichmentError: string | null;
  normalizedItemCount: number;
  normalizedItemsEstimatedTotalValue: number | null;
  normalizedItemsQuality: "HIGH" | "MEDIUM" | "LOW" | null;
  processingStage: "BASIC" | "ENRICHING" | "ENRICHED" | "ANALYZED";
  lastProcessedAt: string | null;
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
      source:
        parsed.source === "DOU" ||
        parsed.source === "DOE_SP" ||
        parsed.source === "DOE_MG" ||
        parsed.source === "QUERIDO_DIARIO" ||
        parsed.source === "LICITANET" ||
        parsed.source === "PORTAL" ||
        parsed.source === "SC" ||
        parsed.source === "AL" ||
        parsed.source === "DF" ||
        parsed.source === "MA" ||
        parsed.source === "PI" ||
        parsed.source === "SE" ||
        parsed.source === "TO" ||
        parsed.source === "MT" ||
        parsed.source === "RO" ||
        parsed.source === "MG" ||
        parsed.source === "BA" ||
        parsed.source === "PA" ||
        parsed.source === "PE" ||
        parsed.source === "PB" ||
        parsed.source === "AM" ||
        parsed.source === "RS" ||
        parsed.source === "AC" ||
        parsed.source === "AP" ||
        parsed.source === "CE" ||
        parsed.source === "ES" ||
        parsed.source === "GO" ||
        parsed.source === "MS" ||
        parsed.source === "PR" ||
        parsed.source === "RJ" ||
        parsed.source === "RN" ||
        parsed.source === "RR" ||
        parsed.source === "SP" ||
        parsed.source === "LICITARDIGITAL"
          ? parsed.source
          : "PNCP",
      confidence:
        parsed.confidence === "MEDIUM" || parsed.confidence === "LOW"
          ? parsed.confidence
          : "HIGH",
      procurementNumber: typeof parsed.procurementNumber === "string" ? parsed.procurementNumber : null,
      publicBiddingLabel: typeof parsed.publicBiddingLabel === "string" ? parsed.publicBiddingLabel : null,
      publicBiddingNumber: typeof parsed.publicBiddingNumber === "string" ? parsed.publicBiddingNumber : null,
      publicBiddingYear: typeof parsed.publicBiddingYear === "string" ? parsed.publicBiddingYear : null,
      publicBiddingModality: typeof parsed.publicBiddingModality === "string" ? parsed.publicBiddingModality : null,
      publicBiddingType: typeof parsed.publicBiddingType === "string" ? parsed.publicBiddingType : null,
      publicBiddingIdentitySource:
        typeof parsed.publicBiddingIdentitySource === "string" ? parsed.publicBiddingIdentitySource : null,
      publicBiddingIdentityConfidence:
        typeof parsed.publicBiddingIdentityConfidence === "string" ? parsed.publicBiddingIdentityConfidence : null,
      pncpControlNumber: typeof parsed.pncpControlNumber === "string" ? parsed.pncpControlNumber : null,
      pncpVisibleTitle: typeof parsed.pncpVisibleTitle === "string" ? parsed.pncpVisibleTitle : null,
      caseName: typeof parsed.caseName === "string" ? parsed.caseName : "Edital",
      agency: typeof parsed.agency === "string" ? parsed.agency : "Órgão não informado",
      uf: typeof parsed.uf === "string" ? parsed.uf : null,
      city: typeof parsed.city === "string" ? parsed.city : null,
      modality: typeof parsed.modality === "string" ? parsed.modality : null,
      objectRaw: typeof parsed.objectRaw === "string" ? parsed.objectRaw : null,
      objectClean: typeof parsed.objectClean === "string" ? parsed.objectClean : null,
      objectSummary: typeof parsed.objectSummary === "string" ? parsed.objectSummary : "",
      objectCategory: typeof parsed.objectCategory === "string" ? parsed.objectCategory : null,
      objectSubtype: typeof parsed.objectSubtype === "string" ? parsed.objectSubtype : null,
      objectRemovedPrefix: typeof parsed.objectRemovedPrefix === "string" ? parsed.objectRemovedPrefix : null,
      estimatedValue: typeof parsed.estimatedValue === "number" ? parsed.estimatedValue : null,
      publishedAt: typeof parsed.publishedAt === "string" ? parsed.publishedAt : null,
      openingAt: typeof parsed.openingAt === "string" ? parsed.openingAt : null,
      closingAt: typeof parsed.closingAt === "string" ? parsed.closingAt : null,
      status: typeof parsed.status === "string" ? parsed.status : null,
      pncpUrl: typeof parsed.pncpUrl === "string" ? parsed.pncpUrl : "",
      sourceUrl: typeof parsed.sourceUrl === "string" ? parsed.sourceUrl : null,
      sourceRawText: typeof parsed.sourceRawText === "string" ? parsed.sourceRawText : null,
      externalProcessNumber:
        typeof parsed.externalProcessNumber === "string" ? parsed.externalProcessNumber : null,
      externalPortalName:
        typeof parsed.externalPortalName === "string" ? parsed.externalPortalName : null,
      editalAvailable: typeof parsed.editalAvailable === "boolean" ? parsed.editalAvailable : true,
      possibleDuplicateOf:
        typeof parsed.possibleDuplicateOf === "string" ? parsed.possibleDuplicateOf : null,
      duplicateCandidate:
        typeof parsed.duplicateCandidate === "boolean" ? parsed.duplicateCandidate : false,
      duplicateReason: typeof parsed.duplicateReason === "string" ? parsed.duplicateReason : null,
      duplicateScore: typeof parsed.duplicateScore === "number" ? parsed.duplicateScore : null,
      portalStatus:
        parsed.portalStatus === "PENDING" ||
        parsed.portalStatus === "ENRICHED" ||
        parsed.portalStatus === "CANDIDATE" ||
        parsed.portalStatus === "FAILED" ||
        parsed.portalStatus === "DISABLED"
          ? parsed.portalStatus
          : "NONE",
      portalSourceName: typeof parsed.portalSourceName === "string" ? parsed.portalSourceName : null,
      portalSourceUrl: typeof parsed.portalSourceUrl === "string" ? parsed.portalSourceUrl : null,
      portalRawMetadata: parsed.portalRawMetadata ?? null,
      portalEnrichedAt: typeof parsed.portalEnrichedAt === "string" ? parsed.portalEnrichedAt : null,
      enrichmentCandidate: parsed.enrichmentCandidate ?? null,
      enrichmentError: typeof parsed.enrichmentError === "string" ? parsed.enrichmentError : null,
      normalizedItemCount: typeof parsed.normalizedItemCount === "number" ? parsed.normalizedItemCount : 0,
      normalizedItemsEstimatedTotalValue:
        typeof parsed.normalizedItemsEstimatedTotalValue === "number" ? parsed.normalizedItemsEstimatedTotalValue : null,
      normalizedItemsQuality:
        parsed.normalizedItemsQuality === "HIGH" ||
        parsed.normalizedItemsQuality === "MEDIUM" ||
        parsed.normalizedItemsQuality === "LOW"
          ? parsed.normalizedItemsQuality
          : null,
      processingStage:
        parsed.processingStage === "ENRICHING" ||
        parsed.processingStage === "ENRICHED" ||
        parsed.processingStage === "ANALYZED"
          ? parsed.processingStage
          : "BASIC",
      lastProcessedAt: typeof parsed.lastProcessedAt === "string" ? parsed.lastProcessedAt : null,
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
