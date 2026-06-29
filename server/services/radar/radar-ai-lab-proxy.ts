import {
  searchRadarOpportunities as searchRadarOpportunitiesViaAiLab,
  type RadarOpportunity as AiLabRadarOpportunity,
  type RadarSearchOutput as AiLabRadarSearchOutput,
} from "@/server/integrations/ai-lab";
import { derivePortalNameFromUrl } from "@/server/services/radar/opportunity-portal";

type SelectedCatalogSearch = {
  type: "CATMAT" | "CATSER";
  code: number;
  description: string;
  equivalentTerms: string[];
};

export type AiLabRadarSearchContext = {
  query?: string | null;
  uf?: string | null;
  ufs?: string[] | null;
  city?: string | null;
  modality?: string | null;
  modalities?: string[] | null;
  somenteAbertas: boolean;
  closingSoon: boolean;
  daysBack: number;
  page: number;
  pageSize: number;
  selectedCatalog?: SelectedCatalogSearch | null;
};

export async function fetchAiLabRadarOpportunitiesAcrossPages(
  input: AiLabRadarSearchContext & { maxItems: number }
) {
  const pageSize = Math.min(Math.max(input.pageSize, 1), 100);
  const maxItems = Math.max(1, input.maxItems);
  const query = buildCatalogExpandedQuery(input.query, input.selectedCatalog ?? null);
  const collected: AiLabRadarOpportunity[] = [];
  let total = 0;
  // Removed: lastSyncAt, freshness, stats - not in RadarSearchOutput contract

  for (let page = 1; collected.length < maxItems; page += 1) {
    const pageResult = await searchRadarOpportunitiesViaAiLab({
      uf: input.ufs?.[0] ?? input.uf ?? undefined,
      limit: pageSize,
      offset: (page - 1) * pageSize
    });

    total = typeof pageResult.total === "number" ? pageResult.total : total;

    const pageItems = pageResult.editais ?? [];
    collected.push(...pageItems);

    if (
      pageItems.length < pageSize ||
      (total > 0 && collected.length >= total) ||
      collected.length >= maxItems
    ) {
      break;
    }
  }

  return {
    items: collected.slice(0, maxItems),
    total,
  };
}

type RadarOpportunityConfidence = "HIGH" | "MEDIUM" | "LOW";
type RadarOpportunitySource = "PNCP" | "DOU" | "DOE_SP" | "DOE_MG" | "LICITANET" | "PORTAL";
type RadarDecisionAction = "PRIORIZAR" | "ANALISAR" | "MONITORAR";

function normalizeSource(value: string | null | undefined): RadarOpportunitySource {
  const normalized = String(value ?? "").trim().toUpperCase();
  if (normalized === "DOU") return "DOU";
  if (normalized === "DOE_SP" || normalized === "DOE SP") return "DOE_SP";
  if (normalized === "DOE_MG" || normalized === "DOE MG" || normalized === "COMPRASMG") return "DOE_MG";
  if (normalized === "LICITANET") return "LICITANET";
  if (normalized === "PORTAL" || normalized === "OUTRO PORTAL") return "PORTAL";
  return "PNCP";
}

function normalizeConfidence(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }

  const normalized = value <= 1 ? value * 100 : value;
  return Math.max(0, Math.min(100, Math.round(normalized)));
}

function normalizeRelevanceScore(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }

  return Math.max(0, Math.min(10, Number(value.toFixed(2))));
}

function resolveDecisionConfidence(item: AiLabRadarOpportunity) {
  const confidence = item.confidence;
  const relevance = item.relevanceScore;

  // confidence vem em escala 0-1. Quando NÃO está saturado (<1), é o sinal
  // mais confiável: escala direto para 0-100.
  if (typeof confidence === "number" && Number.isFinite(confidence) && confidence < 1) {
    return Math.max(0, Math.min(100, Math.round(confidence * 100)));
  }

  // confidence saturado (==1) é não-informativo: cai para relevanceScore
  // (escala 0-10) quando disponível.
  if (typeof relevance === "number" && Number.isFinite(relevance)) {
    return Math.max(0, Math.min(100, Math.round(relevance * 10)));
  }

  // só sobrou confidence saturado/ausente: usa o que houver.
  if (typeof confidence === "number" && Number.isFinite(confidence)) {
    return Math.max(0, Math.min(100, Math.round(confidence * 100)));
  }

  return null;
}

function confidenceBucket(value: number | null): RadarOpportunityConfidence {
  if (value == null) return "LOW";
  if (value >= 75) return "HIGH";
  if (value >= 45) return "MEDIUM";
  return "LOW";
}

function decisionActionFromConfidence(value: number | null): RadarDecisionAction {
  if (value == null) return "MONITORAR";
  if (value >= 75) return "PRIORIZAR";
  if (value >= 50) return "ANALISAR";
  return "MONITORAR";
}

function parseDateTime(value: string | null | undefined): string | null {
  if (!value) return null;
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

function buildCatalogExpandedQuery(
  query: string | null | undefined,
  catalog: SelectedCatalogSearch | null
) {
  if (!catalog) {
    return query?.trim() || undefined;
  }

  const groups = [
    query,
    String(catalog.code),
    catalog.description,
    catalog.equivalentTerms.slice(0, 8).join(" ")
  ]
    .map((value) => String(value ?? "").trim())
    .filter(Boolean);

  return [...new Set(groups)].join(", ");
}

function readOpportunityValue(item: AiLabRadarOpportunity) {
  return item.valorTotalEstimado ?? null;
}

function readOpportunityControlNumber(item: AiLabRadarOpportunity) {
  return item.numeroControlePNCP ?? item.id;
}

function buildObjectSummary(item: AiLabRadarOpportunity) {
  return item.objeto?.trim() || "Objeto não informado";
}

function resolveRelevanceScore(item: AiLabRadarOpportunity): number | null {
  // Try relevanceScore first, then confidence (both are 0-1 scale)
  const score = item.relevanceScore ?? item.confidence ?? null;
  return normalizeRelevanceScore(score);
}

function mapOpportunity(item: AiLabRadarOpportunity) {
  const control = readOpportunityControlNumber(item);
  const controlNumber = String(control ?? "").trim() || String(item.id);
  const decisionConfidence = resolveDecisionConfidence(item);
  const confidenceLabel = confidenceBucket(decisionConfidence);
  const decisionAction = decisionActionFromConfidence(decisionConfidence);
  const relevanceScore = resolveRelevanceScore(item);
  const aiRelevanceScore =
    relevanceScore != null
      ? relevanceScore
      : decisionConfidence != null
        ? Number((decisionConfidence / 10).toFixed(2))
        : null;
  const objectSummary = buildObjectSummary(item);
  // Nome de exibição: objeto + número + identificador externo, quando houver.
  const caseName =
    [item.objeto?.trim(), item.numero, item.externalId]
      .map((value) => (value == null ? "" : String(value).trim()))
      .filter(Boolean)
      .join(" - ") || objectSummary;
  const source = normalizeSource(item.source);
  const openingAt = parseDateTime(item.dataAberturaProposta);
  const closingAt = parseDateTime(item.dataEncerramentoProposta ?? null);
  const publishedAt = parseDateTime(item.dataPublicacao);
  const status = closingAt && new Date(closingAt).getTime() < Date.now() ? "CLOSED_EXPIRED" : "OPEN";
  const sourceUrl = item.linkProcesso ?? item.linkSistemaOrigem ?? null;
  const editalUrl = item.linkEdital ?? null;
  // OTIMIZAÇÃO: Extrair nome do portal da URL (ex: BLL, ComprasRJ, ComprasMG)
  const derivedPortalName = derivePortalNameFromUrl(sourceUrl);

  return {
    numeroControlePncp: controlNumber,
    source,
    confidence: confidenceLabel,
    procurementNumber: null,
    publicBiddingLabel: null,
    publicBiddingNumber: null,
    publicBiddingYear: publishedAt ? String(new Date(publishedAt).getFullYear()) : null,
    publicBiddingModality: item.modalidade ?? null,
    publicBiddingType: item.modalidade ?? null,
    publicBiddingIdentitySource: item.source ?? source,
    publicBiddingIdentityConfidence: decisionConfidence != null ? String(decisionConfidence) : null,
    pncpControlNumber: item.numeroControlePNCP ?? null,
    pncpVisibleTitle: caseName,
    caseName,
    agency: item.orgao ?? "Órgão não informado",
    uf: item.uf ?? null,
    city: item.municipio ?? null,
    modality: item.modalidade ?? null,
    objectRaw: item.objeto ?? null,
    objectClean: item.objeto ?? objectSummary,
    objectSummary,
    estimatedValue: readOpportunityValue(item),
    publishedAt,
    openingAt,
    closingAt,
    status,
    pncpUrl: item.linkProcesso ?? item.linkSistemaOrigem ?? "",
    sourceUrl,
    sourceRawText: item.objeto ?? null,
    documentLinks: editalUrl ? [editalUrl] : [],
    editalAvailable: Boolean(editalUrl ?? sourceUrl),
    externalProcessNumber: controlNumber ?? null,
    duplicateCandidate: false,
    possibleDuplicateOf: null,
    duplicateReason: null,
    duplicateScore: null,
    portalStatus: "NONE",
    portalSourceName: derivedPortalName,
    portalSourceUrl: sourceUrl,
    portalRawMetadata: null,
    portalEnrichedAt: null,
    enrichmentCandidate: null,
    enrichmentError: null,
    normalizedItemCount: 0,
    normalizedItemsEstimatedTotalValue: null,
    normalizedItemsQuality: null,
    processingStage: "BASIC",
    lastProcessedAt: null,
    processUrl: sourceUrl,
    catalogMatchSource: null,
    catalogMatchCode: null,
    catalogMatchReason: null,
    decisionConfidence,
    decisionAction,
    decisionReasons: decisionConfidence != null ? ["Confiança informada pelo AI Lab."] : [],
    profileFitScore: decisionConfidence,
    profileFitTier:
      decisionConfidence != null && decisionConfidence >= 75
        ? "HIGH"
        : decisionConfidence != null && decisionConfidence >= 45
          ? "MEDIUM"
          : "LOW",
    aiRelevanceScore,
    aiRelevanceJustification: decisionConfidence != null ? "Confiança informada pelo AI Lab." : null,
    analysisStatus: "NOT_ANALYZED",
    analysisId: null
  };
}

function summarizeDecisionSignals(
  items: Array<{ decisionConfidence?: number | null; decisionAction?: RadarDecisionAction | null }>
) {
  let totalConfidence = 0;
  let confidenceCount = 0;
  let highConfidenceCount = 0;
  const actionDistribution: Record<RadarDecisionAction, number> = {
    PRIORIZAR: 0,
    ANALISAR: 0,
    MONITORAR: 0
  };

  for (const item of items) {
    if (typeof item.decisionConfidence === "number" && Number.isFinite(item.decisionConfidence)) {
      totalConfidence += Math.max(0, Math.min(100, item.decisionConfidence));
      confidenceCount += 1;
      if (item.decisionConfidence >= 75) {
        highConfidenceCount += 1;
      }
    }

    if (item.decisionAction) {
      actionDistribution[item.decisionAction] += 1;
    }
  }

  return {
    averageConfidence:
      confidenceCount > 0 ? Number((totalConfidence / confidenceCount).toFixed(2)) : null,
    highConfidenceCount,
    actionDistribution
  };
}

function summarizeOpportunityStats(
  items: Array<{
    estimatedValue?: number | null;
    openingAt?: string | null;
    closingAt?: string | null;
    decisionConfidence?: number | null;
    decisionAction?: RadarDecisionAction | null;
  }>,
  totalEstimatedValueFromApi?: number | null,
  openCountFromApi?: number | null,
  closingSoonFromApi?: number | null,
  highValueCountFromApi?: number | null,
  sourcesFromApi?: Record<string, number> | undefined
) {
  const now = Date.now();
  const soonLimit = now + 48 * 60 * 60 * 1000;
  const withValueCount = items.filter((item) => typeof item.estimatedValue === "number" && Number.isFinite(item.estimatedValue) && item.estimatedValue > 0).length;
  const openCount = openCountFromApi ?? items.filter((item) => {
    const deadline = item.closingAt ?? item.openingAt;
    if (!deadline) return true;
    const timestamp = new Date(deadline).getTime();
    return Number.isFinite(timestamp) && timestamp >= now;
  }).length;
  const closingSoonCount = closingSoonFromApi ?? items.filter((item) => {
    const deadline = item.closingAt ?? item.openingAt;
    if (!deadline) return false;
    const timestamp = new Date(deadline).getTime();
    return Number.isFinite(timestamp) && timestamp >= now && timestamp <= soonLimit;
  }).length;
  const highValueCount = highValueCountFromApi ?? items.filter((item) => {
    const value = item.estimatedValue ?? 0;
    return typeof value === "number" && Number.isFinite(value) && value >= 100_000_000;
  }).length;
  const totalEstimatedValue = totalEstimatedValueFromApi ?? items.reduce((sum, item) => {
    const value = item.estimatedValue ?? 0;
    return sum + (typeof value === "number" && Number.isFinite(value) ? value : 0);
  }, 0);
  const decisionSummary = summarizeDecisionSignals(items);

  return {
    openCount,
    closingSoonCount,
    highValueCount,
    withValueCount,
    totalEstimatedValue,
    prioritizeCount: items.filter((item) => item.decisionAction === "PRIORIZAR").length,
    avgDecisionConfidence: decisionSummary.averageConfidence,
    highConfidenceCount: decisionSummary.highConfidenceCount,
    actionDistribution: decisionSummary.actionDistribution,
    sources: sourcesFromApi ?? {}
  };
}

export async function searchRadarOpportunitiesFromAiLab(
  input: AiLabRadarSearchContext
) {
  const query = buildCatalogExpandedQuery(input.query, input.selectedCatalog ?? null);
  const offset = Math.max(0, (input.page - 1) * input.pageSize);
  const aiLabResponse: AiLabRadarSearchOutput = await searchRadarOpportunitiesViaAiLab({
    query: query,
    uf: input.ufs?.[0] ?? input.uf ?? undefined,
    source: undefined,
    minRelevance: undefined,
    limit: input.pageSize,
    offset
  });

  const items = (aiLabResponse.editais ?? []).map(mapOpportunity);
  // RadarSearchOutput não expõe `stats` (só `bySource`); os agregados são
  // recalculados localmente por summarizeOpportunityStats a partir dos items.
  const stats = summarizeOpportunityStats(
    items,
    null,
    null,
    null,
    null,
    aiLabResponse.bySource
  );

  return {
    items,
    total: typeof aiLabResponse.total === "number" ? aiLabResponse.total : items.length,
    page: input.page,
    pageSize: input.pageSize,
    stats,
    selectedCatalog: input.selectedCatalog
      ? {
          type: input.selectedCatalog.type,
          code: input.selectedCatalog.code,
          description: input.selectedCatalog.description,
          groupCode: null,
          groupName: null,
          classCode: null,
          className: null,
          score: 0,
          equivalentTerms: input.selectedCatalog.equivalentTerms
        }
      : null,
    expandedCatalogQuery: input.selectedCatalog ? query ?? null : null,
    personalization: null,
    ai: null,
    lastSyncAt: null,
    freshness: null
  };
}
