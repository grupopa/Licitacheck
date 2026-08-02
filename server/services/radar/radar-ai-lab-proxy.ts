import {
  searchRadarOpportunities as searchRadarOpportunitiesViaAiLab,
  type RadarOpportunity as AiLabRadarOpportunity,
  type RadarSearchOutput as AiLabRadarSearchOutput,
} from "@/server/integrations/ai-lab";
import { derivePortalNameFromUrl } from "@/server/services/radar/opportunity-portal";
import {
  createRouteMemoryCache,
  getSharedRouteCache,
  setSharedRouteCache,
  isSharedRouteCacheConfigured,
} from "@/server/http/route-cache";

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

/**
 * Cache em memória (L1) para respostas do AI Lab
 * TTL de 5 minutos para reduzir chamadas desnecessárias
 * Cache mais longo = menos chamadas ao AI Lab = resposta mais rápida
 */
const aiLabMemoryCache = createRouteMemoryCache<AiLabRadarSearchOutput>({ maxEntries: 100 });
const AI_LAB_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutos (era 30s)
const AI_LAB_CACHE_KEY_PREFIX = "radar:ai-lab";

function getCacheKey(query: string | null | undefined, params: {
  uf?: string | null;
  somenteAbertas: boolean;
  daysBack: number;
  limit: number;
  offset: number;
}): string {
  return JSON.stringify({
    q: (query ?? "").toLowerCase().trim(),
    uf: (params.uf ?? "").toUpperCase(),
    open: params.somenteAbertas,
    days: params.daysBack,
    lim: params.limit,
    off: params.offset
  });
}

/**
 * Busca cache em memória (L1) primeiro, depois Redis (L2)
 */
async function getCachedAiLabResult(cacheKey: string): Promise<AiLabRadarSearchOutput | null> {
  // L1: Memória (instantâneo)
  const memoryHit = aiLabMemoryCache.get(cacheKey);
  if (memoryHit) {
    return memoryHit;
  }

  // L2: Redis (se disponível)
  if (isSharedRouteCacheConfigured()) {
    const redisHit = await getSharedRouteCache<AiLabRadarSearchOutput>({
      memoryCache: aiLabMemoryCache,
      key: `${AI_LAB_CACHE_KEY_PREFIX}:${cacheKey}`
    });

    if (redisHit) {
      return redisHit.value;
    }
  }

  return null;
}

/**
 * Salva no cache em memória (L1) e Redis (L2) em paralelo
 */
async function setCachedAiLabResult(cacheKey: string, data: AiLabRadarSearchOutput): Promise<void> {
  // Evitar cache de respostas vazias
  if (!data.editais || data.editais.length === 0) return;

  // L1: Memória
  aiLabMemoryCache.set(cacheKey, data, AI_LAB_CACHE_TTL_MS);

  // L2: Redis (se disponível)
  if (isSharedRouteCacheConfigured()) {
    await setSharedRouteCache({
      memoryCache: aiLabMemoryCache,
      key: `${AI_LAB_CACHE_KEY_PREFIX}:${cacheKey}`,
      value: data,
      ttlMs: AI_LAB_CACHE_TTL_MS
    });
  }
}

export async function fetchAiLabRadarOpportunitiesAcrossPages(
  input: AiLabRadarSearchContext & { maxItems: number }
) {
  const pageSize = Math.min(Math.max(input.pageSize, 1), 100);
  const maxItems = Math.max(1, input.maxItems);
  const query = buildCatalogExpandedQuery(input.query, input.selectedCatalog ?? null);
  
  // OTIMIZAÇÃO: Se maxItems é pequeno (ex: 30 para primeira página),
  // buscar apenas 1 página. Evita overhead de múltiplas chamadas.
  if (maxItems <= pageSize) {
    const pageResult = await searchRadarOpportunitiesViaAiLab({
      query: query ?? undefined,
      uf: input.ufs?.[0] ?? input.uf ?? undefined,
      somenteAbertas: input.somenteAbertas,
      daysBack: input.daysBack,
      limit: pageSize,
      offset: 0
    });
    
    return {
      items: (pageResult.editais ?? []).slice(0, maxItems),
      total: typeof pageResult.total === "number" ? pageResult.total : 0,
    };
  }

  // Para maxItems > pageSize, calcular quantas páginas precisamos
  const pagesNeeded = Math.min(Math.ceil(maxItems / pageSize), 5); // Max 5 páginas
  
  // OTIMIZAÇÃO: Buscar páginas em paralelo com limite de concorrência
  const CONCURRENCY_LIMIT = 3;
  const collected: AiLabRadarOpportunity[] = [];
  let total = 0;

  for (let i = 0; i < pagesNeeded; i += CONCURRENCY_LIMIT) {
    const batch = Array.from(
      { length: Math.min(CONCURRENCY_LIMIT, pagesNeeded - i) },
      (_, idx) => i + idx + 1
    );

    const batchResults = await Promise.allSettled(
      batch.map((page) =>
        searchRadarOpportunitiesViaAiLab({
          query: query ?? undefined,
          uf: input.ufs?.[0] ?? input.uf ?? undefined,
          somenteAbertas: input.somenteAbertas,
          daysBack: input.daysBack,
          limit: pageSize,
          offset: (page - 1) * pageSize
        })
      )
    );

    for (const result of batchResults) {
      if (result.status === "fulfilled") {
        const pageResult = result.value;
        total = typeof pageResult.total === "number" ? pageResult.total : total;
        const pageItems = pageResult.editais ?? [];
        collected.push(...pageItems);

        // Parar se já temos itens suficientes ou se não há mais páginas
        if (
          pageItems.length < pageSize ||
          (total > 0 && collected.length >= total) ||
          collected.length >= maxItems
        ) {
          break;
        }
      }
    }

    // Parar se já temos itens suficientes
    if (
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
type RadarOpportunitySource = "PNCP" | "DOU" | "DOE_SP" | "DOE_MG" | "LICITANET" | "PORTAL"
  | "SC" | "AL" | "DF" | "MA" | "PI" | "SE" | "TO" | "MT" | "RO" | "MG" | "BA"
  | "PA" | "PE" | "PB" | "AM" | "RS" | "AC" | "AP" | "CE" | "ES" | "GO"
  | "MS" | "PR" | "RJ" | "RN" | "RR" | "SP" | "LICITARDIGITAL";
type RadarDecisionAction = "PRIORIZAR" | "ANALISAR" | "MONITORAR";

const STATE_SOURCES = new Set([
  "AC","AL","AM","AP","BA","CE","DF","ES","GO","MA","MG","MS","MT","PA","PB","PE","PI","PR","RJ","RN","RO","RR","RS","SC","SE","SP","TO"
]);

/**
 * Verifica se uma oportunidade do AI Lab está ativa.
 *
 * IMPORTANTE: O AI Lab já filtra oportunidades abertas quando solicitado.
 * Apenas marcamos como inativa se o status for explicitamente "CLOSED_EXPIRED"
 * para evitar filtrar oportunidades válidas baseando-se apenas em datas.
 *
 * Motivo: Algumas oportunidades têm data de abertura no passado mas prazo para
 * proposta ainda no futuro. Filtrar por datas pode remover oportunidades válidas.
 */
function isActiveAiLabOpportunity(item: {
  closingAt?: string | null;
  openingAt?: string | null;
  status?: string | null;
  dataEncerramentoProposta?: string | null;
  dataAberturaProposta?: string | null;
}) {
  // Se o status é explicitamente expirado, não incluir
  const status = String(item.status ?? "").trim().toUpperCase();
  if (status === "CLOSED_EXPIRED" || status === "CANCELLED" || status === "REVOGED") {
    return false;
  }

  // O AI Lab já filtra por "somente abertas", então não precisamos
  // filtrar novamente por datas. Isso evita remover licitações que
  // têm data de abertura no passado mas ainda estão com prazo aberto.

  // Retornar true para todas as outras (assumimos que o AI Lab filtrou corretamente)
  return true;
}

function normalizeSource(value: string | null | undefined): RadarOpportunitySource {
  const normalized = String(value ?? "").trim().toUpperCase();
  if (normalized === "DOU") return "DOU";
  if (normalized === "DOE_SP" || normalized === "DOE SP") return "DOE_SP";
  if (normalized === "DOE_MG" || normalized === "DOE MG") return "DOE_MG";
  if (normalized === "COMPRASMG") return "MG";
  if (normalized === "LICITANET") return "LICITANET";
  if (normalized === "LICITARDIGITAL") return "LICITARDIGITAL";
  if (normalized === "PORTAL" || normalized === "OUTRO PORTAL") return "PORTAL";
  if (STATE_SOURCES.has(normalized)) return normalized as RadarOpportunitySource;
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

  // Detecta se confidence veio em escala 0-100 ao invés de 0-1 (inconsistência do AI Lab)
  const normalizedConfidence =
    typeof confidence === "number" && Number.isFinite(confidence)
      ? confidence > 1 && confidence <= 100
        ? confidence / 100  // veio em 0-100, normaliza para 0-1
        : confidence
      : null;

  // confidence em escala 0-1. Quando NÃO está saturado (<1), é o sinal
  // mais confiável: escala direto para 0-100.
  if (normalizedConfidence != null && normalizedConfidence < 1) {
    return Math.max(0, Math.min(100, Math.round(normalizedConfidence * 100)));
  }

  // confidence saturado (==1) é não-informativo: cai para relevanceScore
  // (escala 0-10) quando disponível. Teto de 92 — confiança 100% exige
  // múltiplos sinais cruzados (perfil + AI + histórico).
  if (typeof relevance === "number" && Number.isFinite(relevance)) {
    const scaled = Math.round(relevance * 10);
    return Math.max(0, Math.min(92, scaled));
  }

  // só sobrou confidence saturado/ausente: cap em 92% (não temos sinal confiável)
  if (normalizedConfidence != null) {
    return Math.max(0, Math.min(92, Math.round(normalizedConfidence * 100)));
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

  // Extrair apenas termos significativos da descrição do catálogo
  // Remove stopwords e termos genéricos de licitação
  const stopwords = new Set([
    "de", "do", "da", "dos", "das", "em", "para", "por", "com", "sem",
    "sobre", "uma", "uns", "umas", "que", "ou", "nao", "tipo",
    "temporaria", "temporario", "cessao", "direitos", "aquisicao",
    "contratacao", "prestacao", "servico", "servicos", "material",
    "materiais", "fornecimento", "execucao", "objeto"
  ]);

  const descriptionTerms = (catalog.description || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[\s,;\-\/]+/)
    .filter(t => t.length >= 4 && !stopwords.has(t));

  // Combina: query original + termos únicos da descrição + termos equivalentes
  const allTerms = [
    ...(query ? [query.trim()] : []),
    ...descriptionTerms,
    ...catalog.equivalentTerms.slice(0, 8)
  ].filter(Boolean);

  // Remove duplicatas mantendo a ordem
  const uniqueTerms = [...new Set(allTerms)].slice(0, 8);

  return uniqueTerms.join(", ");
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
  // Filtrar ComprasBa sem objeto (dados corrompidos)
  const source = normalizeSource(item.source);
  if ((source === "BA" || source === "PORTAL") && !item.objeto?.trim()) {
    return null;
  }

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
    cnpj: item.cnpj ?? null,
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

  // OTIMIZAÇÃO: Contar todas como abertas já que o AI Lab já filtra por "somenteAbertas"
  // Não precisamos recalcular aqui baseado em datas, que causa bugs visuais
  const openCount = openCountFromApi ?? items.length;

  const withValueCount = items.filter((item) => typeof item.estimatedValue === "number" && Number.isFinite(item.estimatedValue) && item.estimatedValue > 0).length;
  const closingSoonCount = closingSoonFromApi ?? items.filter((item) => {
    // Considera "fechando em breve" se o prazo final é nos próximos 48h
    const deadline = item.closingAt;
    if (!deadline) return false;
    const timestamp = new Date(deadline).getTime();
    return Number.isFinite(timestamp) && timestamp >= now && timestamp <= soonLimit;
  }).length;
  const highValueCount = highValueCountFromApi ?? items.filter((item) => {
    const value = item.estimatedValue ?? 0;
    return typeof value === "number" && Number.isFinite(value) && value >= 1_000_000;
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

  // Cache check para queries simples (sem multi-query)
  const queryGroups = (query ?? "")
    .split(",")
    .map((g) => g.trim())
    .filter((g) => g.length >= 2);

  let allItems: ReturnType<typeof mapOpportunity>[] = [];
  let totalFromApi = 0;
  let bySourceFromApi: AiLabRadarSearchOutput["bySource"] | undefined = undefined;

  if (queryGroups.length <= 1) {
    // Query simples - verificar cache primeiro
    const cacheKey = getCacheKey(query, {
      uf: input.ufs?.[0] ?? input.uf,
      somenteAbertas: input.somenteAbertas,
      daysBack: input.daysBack,
      limit: input.pageSize,
      offset
    });

    const cachedResult = await getCachedAiLabResult(cacheKey);
    if (cachedResult) {
      // Cache hit - retornar dados em cache já mapeados
      allItems = (cachedResult.editais ?? [])
        .map(mapOpportunity)
        .filter((item) => (input.somenteAbertas ? isActiveAiLabOpportunity(item) : true));
      totalFromApi = typeof cachedResult.total === "number" ? cachedResult.total : allItems.length;
      bySourceFromApi = cachedResult.bySource;
    } else {
      // Cache miss - buscar na API
      const aiLabResponse: AiLabRadarSearchOutput = await searchRadarOpportunitiesViaAiLab({
        query: query,
        uf: input.ufs?.[0] ?? input.uf ?? undefined,
        somenteAbertas: input.somenteAbertas,
        source: undefined,
        minRelevance: undefined,
        limit: input.pageSize,
        offset
      });

      // Salvar no cache
      await setCachedAiLabResult(cacheKey, aiLabResponse);

      allItems = (aiLabResponse.editais ?? [])
        .map(mapOpportunity)
        .filter((item) => (input.somenteAbertas ? isActiveAiLabOpportunity(item) : true));
      totalFromApi = typeof aiLabResponse.total === "number" ? aiLabResponse.total : allItems.length;
      bySourceFromApi = aiLabResponse.bySource;
    }
  } else {
    // Multi-query: busca cada grupo em paralelo e combina resultados
    const perGroupLimit = Math.max(10, Math.ceil(input.pageSize / queryGroups.length));
    const seenControls = new Set<string>();

    // Buscar todas as queries em paralelo com cache
    const groupPromises = queryGroups.map(async (group) => {
      const groupCacheKey = getCacheKey(group, {
        uf: input.ufs?.[0] ?? input.uf,
        somenteAbertas: input.somenteAbertas,
        daysBack: input.daysBack,
        limit: perGroupLimit,
        offset: 0
      });

      const cachedGroupResult = await getCachedAiLabResult(groupCacheKey);
      if (cachedGroupResult) {
        return cachedGroupResult;
      }

      const result = await searchRadarOpportunitiesViaAiLab({
        query: group,
        uf: input.ufs?.[0] ?? input.uf ?? undefined,
        somenteAbertas: input.somenteAbertas,
        source: undefined,
        minRelevance: undefined,
        limit: perGroupLimit,
        offset: 0
      });

      // Salvar no cache em background (não bloqueia)
      void setCachedAiLabResult(groupCacheKey, result);
      return result;
    });

    const results = await Promise.allSettled(groupPromises);

    for (const result of results) {
      if (result.status !== "fulfilled") continue;
      const response = result.value;
      totalFromApi += typeof response.total === "number" ? response.total : 0;

      const mapped = (response.editais ?? [])
        .map(mapOpportunity)
        .filter((item) => (input.somenteAbertas ? isActiveAiLabOpportunity(item) : true));

      for (const item of mapped) {
        const control = item.numeroControlePncp;
        if (!seenControls.has(control)) {
          seenControls.add(control);
          allItems.push(item);
        }
      }
    }

    // Limita ao pageSize
    allItems = allItems.slice(0, input.pageSize);
  }

  const stats = summarizeOpportunityStats(
    allItems,
    null,
    null,
    null,
    null,
    bySourceFromApi
  );

  return {
    items: allItems,
    total: totalFromApi > 0 ? totalFromApi : allItems.length,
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
