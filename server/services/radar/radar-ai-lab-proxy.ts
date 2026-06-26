import {
  searchRadarOpportunities as searchRadarOpportunitiesViaAiLab,
  type RadarOpportunity as AiLabRadarOpportunity,
  type RadarSearchOutput as AiLabRadarSearchOutput,
} from "@/server/integrations/ai-lab";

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
  let lastSyncAt: string | null = null;
  let freshness: AiLabRadarSearchOutput["freshness"] | null = null;
  let stats: AiLabRadarSearchOutput["stats"] | null = null;

  for (let page = 1; collected.length < maxItems; page += 1) {
    const pageResult = await searchRadarOpportunitiesViaAiLab({
      query,
      uf: input.ufs?.[0] ?? input.uf ?? undefined,
      city: input.city ?? undefined,
      modality: input.modalities?.[0] ?? input.modality ?? undefined,
      somenteAbertas: input.somenteAbertas,
      closingSoon: input.closingSoon,
      daysBack: input.daysBack,
      page,
      pageSize
    });

    total = typeof pageResult.total === "number" ? pageResult.total : total;
    lastSyncAt = pageResult.lastSyncAt ?? lastSyncAt;
    freshness = pageResult.freshness ?? freshness;
    stats = pageResult.stats ?? stats;

    const pageItems = pageResult.items ?? pageResult.editais ?? [];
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
    lastSyncAt,
    freshness,
    stats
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
  const confidence = normalizeConfidence(item.confidence);
  const relevanceScore = normalizeRelevanceScore(item.relevanceScore);

  if (relevanceScore != null && confidence != null && confidence >= 99) {
    return Math.round(relevanceScore * 10);
  }

  if (confidence != null) {
    return confidence;
  }

  if (relevanceScore != null) {
    return Math.round(relevanceScore * 10);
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
  return (
    item.estimatedValue ??
    item.valorEstimado ??
    item.valorTotalEstimado ??
    null
  );
}

function readOpportunityControlNumber(item: AiLabRadarOpportunity) {
  return (
    item.numeroControlePncp ??
    item.numeroControlePNCP ??
    item.numero_controle_pncp ??
    item.externalId ??
    item.id
  );
}

function buildObjectSummary(item: AiLabRadarOpportunity) {
  const raw = [
    item.object ?? item.objeto,
    item.objetoCompra,
    item.numero,
    item.externalId
  ]
    .filter((value) => typeof value === "string" && value.trim().length > 0)
    .join(" - ");

  return raw.trim() || "Objeto não informado";
}

function mapOpportunity(item: AiLabRadarOpportunity) {
  const control = readOpportunityControlNumber(item);
  const controlNumber = String(control ?? "").trim() || String(item.id);
  const decisionConfidence = resolveDecisionConfidence(item);
  const confidenceLabel = confidenceBucket(decisionConfidence);
  const decisionAction = decisionActionFromConfidence(decisionConfidence);
  const relevanceScore = normalizeRelevanceScore(item.relevanceScore);
  const aiRelevanceScore =
    relevanceScore != null
      ? relevanceScore
      : decisionConfidence != null
        ? Number((decisionConfidence / 10).toFixed(2))
        : null;
  const objectSummary = buildObjectSummary(item);
  const source = normalizeSource(item.source);
  const openingAt = parseDateTime(item.openingAt ?? item.dataAberturaProposta ?? null);
  const closingAt = parseDateTime(item.closingAt ?? item.dataEncerramentoProposta ?? null);
  const publishedAt = parseDateTime(item.publishedAt ?? item.dataPublicacao ?? null);
  const status = String(item.status ?? "").trim().toUpperCase() || (closingAt && new Date(closingAt).getTime() < Date.now() ? "CLOSED_EXPIRED" : "OPEN");
  const documentLinks = Array.isArray(item.documentLinks) ? item.documentLinks : [];
  const editalAvailable =
    typeof item.editalAvailable === "boolean"
      ? item.editalAvailable
      : documentLinks.length > 0 || Boolean(item.linkEdital);
  const sourceUrl = item.linkSistemaOrigem ?? item.linkProcesso ?? item.linkEdital ?? null;

  return {
    numeroControlePncp: controlNumber,
    source,
    confidence: confidenceLabel,
    procurementNumber: item.numero ?? null,
    publicBiddingLabel: item.numero ?? item.externalId ?? null,
    publicBiddingNumber: item.numero ?? null,
    publicBiddingYear: publishedAt ? String(new Date(publishedAt).getFullYear()) : null,
    publicBiddingModality: item.modality ?? item.modalidade ?? null,
    publicBiddingType: item.modality ?? item.modalidade ?? null,
    publicBiddingIdentitySource: item.source ?? source,
    publicBiddingIdentityConfidence: decisionConfidence != null ? String(decisionConfidence) : null,
    pncpControlNumber: item.numeroControlePncp ?? item.numeroControlePNCP ?? null,
    pncpVisibleTitle: objectSummary,
    caseName: objectSummary,
    agency: item.agency ?? item.orgao ?? item.razaoSocialOrgao ?? "Órgão não informado",
    uf: item.uf ?? null,
    city: item.city ?? item.municipio ?? null,
    modality: item.modality ?? item.modalidade ?? null,
    objectRaw: item.object ?? item.objeto ?? item.objetoCompra ?? null,
    objectClean: item.object ?? item.objeto ?? item.objetoCompra ?? objectSummary,
    objectSummary,
    estimatedValue: readOpportunityValue(item),
    publishedAt,
    openingAt,
    closingAt,
    status,
    pncpUrl: item.linkProcesso ?? item.linkSistemaOrigem ?? item.linkEdital ?? "",
    sourceUrl,
    sourceRawText: item.objeto ?? item.object ?? item.objetoCompra ?? null,
    documentLinks,
    editalAvailable,
    externalProcessNumber: item.externalId ?? controlNumber ?? null,
    duplicateCandidate: false,
    possibleDuplicateOf: null,
    duplicateReason: null,
    duplicateScore: null,
    portalStatus: editalAvailable ? "ENRICHED" : "NONE",
    portalSourceName: null,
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
  const aiLabResponse: AiLabRadarSearchOutput = await searchRadarOpportunitiesViaAiLab({
    query,
    uf: input.ufs?.[0] ?? input.uf ?? undefined,
    city: input.city ?? undefined,
    modality: input.modalities?.[0] ?? input.modality ?? undefined,
    somenteAbertas: input.somenteAbertas,
    closingSoon: input.closingSoon,
    daysBack: input.daysBack,
    page: input.page,
    pageSize: input.pageSize
  });

  const items = (aiLabResponse.items ?? aiLabResponse.editais ?? []).map(mapOpportunity);
  const stats = summarizeOpportunityStats(
    items,
    aiLabResponse.stats?.totalEstimatedValue ?? null,
    aiLabResponse.stats?.openCount ?? null,
    aiLabResponse.stats?.closingSoonCount ?? null,
    aiLabResponse.stats?.highValueCount ?? null,
    aiLabResponse.stats?.sources
  );

  return {
    items,
    total: typeof aiLabResponse.total === "number" ? aiLabResponse.total : items.length,
    page: aiLabResponse.page ?? input.page,
    pageSize: aiLabResponse.pageSize ?? input.pageSize,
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
    lastSyncAt: aiLabResponse.lastSyncAt ?? null,
    freshness: aiLabResponse.freshness ?? null
  };
}
