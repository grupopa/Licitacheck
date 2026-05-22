import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";

import { radarSearchSchema } from "@/lib/validators";
import { requireFastCurrentUserForApi } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  createRequestCacheKey,
  createRouteMemoryCache,
  getSharedRouteCache,
  setSharedRouteCache
} from "@/server/http/route-cache";
import { createRouteTimer, logSlowApiRoute } from "@/server/http/timing";
import {
  applyRadarPersonalizationToOpportunities,
  buildRadarPersonalizationSummary,
  resolveRadarPersonalizationContext,
  type RadarPersonalizationContext
} from "@/server/services/radar/radar-personalization-service";
import { enrichRadarOpportunity } from "@/server/services/radar/radar-opportunity-enrichment-service";
import {
  buildRadarOpportunityDecision,
  type RadarOpportunityDecisionAction
} from "@/server/services/radar/radar-opportunity-fit-service";
import { createRadarSearchLog } from "@/server/services/radar/radar-search-log-service";
import {
  prefetchTopRadarOpportunities,
  resolveRadarAnalysisStatesForControls,
  searchRadarOpportunities,
  type RadarSearchSource
} from "@/server/services/radar/radar-opportunity-service";
import { semanticSearchRadarOpportunities } from "@/server/services/embeddings/radar-embedding-pipeline";
import { computeProfileVectorFitScores } from "@/server/services/embeddings/profile-embedding-pipeline";

function parseBooleanQuery(value: string | null) {
  if (value == null) {
    return undefined;
  }

  const normalized = value.trim().toLowerCase();
  if (["0", "false", "nao", "não", "off", "no"].includes(normalized)) {
    return false;
  }

  if (["1", "true", "sim", "on", "yes"].includes(normalized)) {
    return true;
  }

  return undefined;
}

const RADAR_DEFAULT_DAYS_BACK = 7;
const RADAR_OPTIONAL_LIST_STEP_TIMEOUT_MS = 800;
const radarOpportunitiesRouteCacheTtlMs = 1000 * 60 * 5;
const radarOpportunitiesPersistentCacheTtlMs = 1000 * 60 * 15;
const radarOpportunitiesRouteCache = createRouteMemoryCache<unknown>({
  maxEntries: 160
});
const radarOpportunitiesRouteCacheScope = "radar-opportunities:v5";
const radarOpportunitiesPersistentCachePrefix = "route:radar-opportunities:v5:";

type SelectedCatalogSearch = {
  type: "CATMAT" | "CATSER";
  code: number;
  description: string;
  equivalentTerms: string[];
};

function compareNullableNumberAsc(left: number | null | undefined, right: number | null | undefined) {
  const safeLeft = typeof left === "number" && Number.isFinite(left) ? left : Number.POSITIVE_INFINITY;
  const safeRight = typeof right === "number" && Number.isFinite(right) ? right : Number.POSITIVE_INFINITY;
  return safeLeft - safeRight;
}

function buildNoopRadarRerank<T extends { numeroControlePncp: string }>(items: T[]) {
  return {
    source: "none" as const,
    applied: false,
    topSignals: [],
    items,
    scoreById: {} as Record<string, number>,
    justificationById: {} as Record<string, string>
  };
}

function normalizeListSearchText(value: string | null | undefined) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function extractDeterministicRankingTerms(query: string | null | undefined) {
  return [
    ...new Set(
      normalizeListSearchText(query)
        .split(/\s+/g)
        .map((term) => term.trim())
        .filter((term) => term.length >= 3)
    )
  ].slice(0, 20);
}

function buildCatalogExpandedQuery(
  query: string | null | undefined,
  catalog: SelectedCatalogSearch | null
) {
  if (!catalog) {
    return query ?? undefined;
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

function scoreCatalogEvidence(
  item: {
    numeroControlePncp: string;
    caseName?: string | null;
    objectRaw?: string | null;
    objectClean?: string | null;
    objectSummary?: string | null;
    sourceRawText?: string | null;
  },
  catalog: SelectedCatalogSearch | null,
  originalQuery: string | null | undefined
) {
  const text = normalizeListSearchText(
    [
      item.numeroControlePncp,
      item.caseName,
      item.objectRaw,
      item.objectClean,
      item.objectSummary,
      item.sourceRawText
    ]
      .filter(Boolean)
      .join(" ")
  );

  if (catalog) {
    const code = String(catalog.code);
    if (code && text.includes(code)) {
      return {
        catalogMatchSource: catalog.type,
        catalogMatchCode: code,
        catalogMatchReason: "codigo exato",
        catalogEvidenceScore: 100
      };
    }

    const descriptionTerms = extractDeterministicRankingTerms(catalog.description);
    const descriptionHits = descriptionTerms.filter((term) => text.includes(term)).length;
    if (descriptionTerms.length > 0 && descriptionHits >= Math.min(2, descriptionTerms.length)) {
      return {
        catalogMatchSource: catalog.type,
        catalogMatchCode: code,
        catalogMatchReason: "descricao oficial",
        catalogEvidenceScore: 80 + descriptionHits
      };
    }

    const equivalentTerms = catalog.equivalentTerms
      .flatMap((term) => extractDeterministicRankingTerms(term))
      .slice(0, 20);
    const equivalentHits = equivalentTerms.filter((term) => text.includes(term)).length;
    if (equivalentHits > 0) {
      return {
        catalogMatchSource: catalog.type,
        catalogMatchCode: code,
        catalogMatchReason: "termo equivalente",
        catalogEvidenceScore: 60 + equivalentHits
      };
    }
  }

  const keywordHits = extractDeterministicRankingTerms(originalQuery).filter((term) =>
    text.includes(term)
  ).length;
  if (keywordHits > 0) {
    return {
      catalogMatchSource: "KEYWORD" as const,
      catalogMatchCode: null,
      catalogMatchReason: "palavra-chave",
      catalogEvidenceScore: 30 + keywordHits
    };
  }

  return {
    catalogMatchSource: null,
    catalogMatchCode: null,
    catalogMatchReason: null,
    catalogEvidenceScore: 0
  };
}

function scoreRadarOpportunityDeterministically<T extends {
  caseName?: string | null;
  objectSummary?: string | null;
  agency?: string | null;
  city?: string | null;
  uf?: string | null;
  modality?: string | null;
  openingAt?: string | null;
}>(item: T, terms: string[]) {
  if (terms.length === 0) {
    return 0;
  }

  const objectText = normalizeListSearchText(item.objectSummary);
  const titleText = normalizeListSearchText(item.caseName);
  const modalityText = normalizeListSearchText(item.modality);
  const searchableText = normalizeListSearchText(
    [item.caseName, item.objectSummary, item.agency, item.city, item.uf, item.modality]
      .filter(Boolean)
      .join(" ")
  );
  let score = 0;

  for (const term of terms) {
    if (objectText.includes(term)) {
      score += 2.2;
      continue;
    }

    if (titleText.includes(term)) {
      score += 1.8;
      continue;
    }

    if (modalityText.includes(term)) {
      score += 1.4;
      continue;
    }

    if (searchableText.includes(term)) {
      score += 1;
    }
  }

  if (item.openingAt) {
    const openingTs = new Date(item.openingAt).getTime();
    if (Number.isFinite(openingTs) && openingTs >= Date.now()) {
      score += 0.8;
    }
  }

  return Math.max(0, Math.min(10, Number(score.toFixed(2))));
}

function buildDeterministicRadarRerank<T extends {
  numeroControlePncp: string;
  caseName?: string | null;
  objectSummary?: string | null;
  agency?: string | null;
  city?: string | null;
  uf?: string | null;
  modality?: string | null;
  openingAt?: string | null;
}>(query: string | null | undefined, items: T[]) {
  const terms = extractDeterministicRankingTerms(query);
  if (terms.length === 0 || items.length <= 1) {
    return buildNoopRadarRerank(items);
  }

  const scores = new Map(
    items.map((item) => [
      item.numeroControlePncp,
      scoreRadarOpportunityDeterministically(item, terms)
    ] as const)
  );
  const sortedItems = [...items].sort((left, right) => {
    const rightScore = scores.get(right.numeroControlePncp) ?? 0;
    const leftScore = scores.get(left.numeroControlePncp) ?? 0;
    if (rightScore !== leftScore) {
      return rightScore - leftScore;
    }

    return parseOpportunityOpeningTimestamp(left.openingAt) - parseOpportunityOpeningTimestamp(right.openingAt);
  });
  const scoreById = Object.fromEntries(scores.entries());

  return {
    source: "deterministic" as const,
    applied: true,
    topSignals: sortedItems.slice(0, 3).map((item) => {
      const score = scores.get(item.numeroControlePncp) ?? 0;
      return `${item.caseName ?? item.numeroControlePncp} (${score.toFixed(1)}/10)`;
    }),
    items: sortedItems,
    scoreById,
    justificationById: {} as Record<string, string>
  };
}

async function runOptionalRadarListStep<T>(
  createPromise: () => Promise<T>,
  fallback: T
): Promise<{ value: T; skipped: boolean }> {
  let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
  const work = createPromise();
  const guardedWork = work
    .then((value) => ({ value, skipped: false }))
    .catch(() => ({ value: fallback, skipped: true }));
  const timeout = new Promise<{ value: T; skipped: boolean }>((resolve) => {
    timeoutHandle = setTimeout(
      () => resolve({ value: fallback, skipped: true }),
      RADAR_OPTIONAL_LIST_STEP_TIMEOUT_MS
    );
  });
  const result = await Promise.race([guardedWork, timeout]);
  if (timeoutHandle) {
    clearTimeout(timeoutHandle);
  }
  void work.catch(() => undefined);

  return result;
}

function isExplicitRadarPersonalizationRequested(searchParams: URLSearchParams) {
  return (
    parseBooleanQuery(searchParams.get("personalization")) ??
    parseBooleanQuery(searchParams.get("personalize")) ??
    false
  );
}

function isExplicitDeterministicRerankRequested(searchParams: URLSearchParams) {
  const explicitBoolean =
    parseBooleanQuery(searchParams.get("deterministicRerank")) ??
    parseBooleanQuery(searchParams.get("deterministic_rerank")) ??
    parseBooleanQuery(searchParams.get("rerank"));
  if (typeof explicitBoolean === "boolean") {
    return explicitBoolean;
  }

  return searchParams.get("rerank")?.trim().toLowerCase() === "deterministic";
}

function isSemanticRerankRequested(searchParams: URLSearchParams) {
  return (
    parseBooleanQuery(searchParams.get("semantic")) === true ||
    searchParams.get("rerank")?.trim().toLowerCase() === "semantic"
  );
}

function buildSemanticRadarRerank<T extends { numeroControlePncp: string; caseName?: string | null }>(
  semanticOrder: string[],
  items: T[]
) {
  if (semanticOrder.length === 0 || items.length <= 1) {
    return buildNoopRadarRerank(items);
  }

  const positionById = new Map<string, number>();
  for (let i = 0; i < semanticOrder.length; i++) {
    positionById.set(semanticOrder[i], i);
  }

  const sortedItems = [...items].sort((left, right) => {
    const leftPos = positionById.get(left.numeroControlePncp) ?? Number.POSITIVE_INFINITY;
    const rightPos = positionById.get(right.numeroControlePncp) ?? Number.POSITIVE_INFINITY;
    return leftPos - rightPos;
  });

  const maxPos = semanticOrder.length;
  const scoreById: Record<string, number> = {};
  for (const item of items) {
    const pos = positionById.get(item.numeroControlePncp);
    if (pos !== undefined) {
      scoreById[item.numeroControlePncp] = Number(
        Math.max(0, 10 - (pos / maxPos) * 10).toFixed(2)
      );
    }
  }

  return {
    source: "semantic" as const,
    applied: true,
    topSignals: sortedItems.slice(0, 3).map((item) => {
      const score = scoreById[item.numeroControlePncp] ?? 0;
      return `${item.caseName ?? item.numeroControlePncp} (${score.toFixed(1)}/10)`;
    }),
    items: sortedItems,
    scoreById,
    justificationById: {} as Record<string, string>
  };
}

async function readPersistentRadarRouteCache(cacheKey: string) {
  try {
    const record = await prisma.radarSearchCache.findUnique({
      where: {
        cacheKey
      },
      select: {
        payload: true,
        expiresAt: true
      }
    });

    if (!record || record.expiresAt <= new Date()) {
      return null;
    }

    return record.payload;
  } catch {
    return null;
  }
}

async function writePersistentRadarRouteCache(input: {
  cacheKey: string;
  payload: unknown;
  ufScope: string;
  modalityScope: string;
  daysBack: number;
  itemCount: number;
}) {
  try {
    const expiresAt = new Date(Date.now() + radarOpportunitiesPersistentCacheTtlMs);
    await prisma.radarSearchCache.upsert({
      where: {
        cacheKey: input.cacheKey
      },
      create: {
        cacheKey: input.cacheKey,
        ufScope: input.ufScope,
        modalityScope: input.modalityScope,
        daysBack: input.daysBack,
        itemCount: input.itemCount,
        payload: input.payload as Prisma.InputJsonValue,
        expiresAt
      },
      update: {
        ufScope: input.ufScope,
        modalityScope: input.modalityScope,
        daysBack: input.daysBack,
        itemCount: input.itemCount,
        payload: input.payload as Prisma.InputJsonValue,
        expiresAt
      }
    });
  } catch {
    // Best-effort performance cache.
  }
}

function compareNullableNumberDesc(left: number | null | undefined, right: number | null | undefined) {
  const safeLeft = typeof left === "number" && Number.isFinite(left) ? left : Number.NEGATIVE_INFINITY;
  const safeRight = typeof right === "number" && Number.isFinite(right) ? right : Number.NEGATIVE_INFINITY;
  return safeRight - safeLeft;
}

function readOptionalNumberField(source: unknown, key: string) {
  if (!source || typeof source !== "object") {
    return null;
  }

  const raw = (source as Record<string, unknown>)[key];
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return null;
  }

  return raw;
}

function readOptionalDateTimeField(source: unknown, key: string) {
  if (!source || typeof source !== "object") {
    return null;
  }

  const raw = (source as Record<string, unknown>)[key];
  if (typeof raw === "string") {
    return raw;
  }

  if (raw instanceof Date && Number.isFinite(raw.getTime())) {
    return raw.toISOString();
  }

  return null;
}

function readOptionalStringArrayField(source: unknown, key: string) {
  if (!source || typeof source !== "object") {
    return [];
  }

  const raw = (source as Record<string, unknown>)[key];
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter(Boolean);
}

function parseOpportunityOpeningTimestamp(value: string | null | undefined) {
  if (!value) {
    return Number.POSITIVE_INFINITY;
  }

  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : Number.POSITIVE_INFINITY;
}

function dedupeRadarOpportunitiesByControl<T extends { numeroControlePncp: string }>(items: T[]) {
  const seen = new Set<string>();
  const deduped: T[] = [];

  for (const item of items) {
    const key = item.numeroControlePncp.trim();

    if (!key || seen.has(key)) {
      continue;
    }

    seen.add(key);
    deduped.push(item);
  }

  return deduped;
}

function summarizeRadarDecisionSignals(
  items: Array<{
    decisionConfidence?: number | null;
    decisionAction?: RadarOpportunityDecisionAction | null;
    decisionAudit?: {
      layers?: {
        baseline?: number;
        fit?: number;
        ai?: number;
        history?: number;
        distance?: number;
        timing?: number;
      } | null;
    } | null;
  }>
) {
  let totalConfidence = 0;
  let confidenceCount = 0;
  let highConfidenceCount = 0;
  let layerCount = 0;
  let fitLayerSum = 0;
  let aiLayerSum = 0;
  let historyLayerSum = 0;
  let distanceLayerSum = 0;
  let timingLayerSum = 0;
  const actionDistribution: Record<RadarOpportunityDecisionAction, number> = {
    PRIORIZAR: 0,
    ANALISAR: 0,
    MONITORAR: 0
  };

  for (const item of items) {
    if (typeof item.decisionConfidence === "number" && Number.isFinite(item.decisionConfidence)) {
      const normalizedConfidence = Math.max(0, Math.min(1, item.decisionConfidence));
      totalConfidence += normalizedConfidence;
      confidenceCount += 1;
      if (normalizedConfidence >= 0.75) {
        highConfidenceCount += 1;
      }
    }

    if (item.decisionAction) {
      actionDistribution[item.decisionAction] += 1;
    }

    if (item.decisionAudit?.layers) {
      const layers = item.decisionAudit.layers;
      if (
        typeof layers.fit === "number" &&
        typeof layers.ai === "number" &&
        typeof layers.history === "number" &&
        typeof layers.distance === "number" &&
        typeof layers.timing === "number"
      ) {
        fitLayerSum += layers.fit;
        aiLayerSum += layers.ai;
        historyLayerSum += layers.history;
        distanceLayerSum += layers.distance;
        timingLayerSum += layers.timing;
        layerCount += 1;
      }
    }
  }

  return {
    averageConfidence:
      confidenceCount > 0 ? Number((totalConfidence / confidenceCount).toFixed(2)) : null,
    highConfidenceCount,
    actionDistribution,
    layerAverages:
      layerCount > 0
        ? {
            fit: Number((fitLayerSum / layerCount).toFixed(2)),
            ai: Number((aiLayerSum / layerCount).toFixed(2)),
            history: Number((historyLayerSum / layerCount).toFixed(2)),
            distance: Number((distanceLayerSum / layerCount).toFixed(2)),
            timing: Number((timingLayerSum / layerCount).toFixed(2))
          }
        : null
  };
}

/**
 * Blends keyword-based profileFitScore with a vector cosine similarity score.
 * - If keyword score exists: vector adds up to 30 points boost (30% weight).
 * - If keyword score is null: vector becomes primary at 75% weight (reflects lower
 *   confidence when CNAE/keyword signals are unavailable).
 */
function blendProfileFitScore(
  keywordScore: number | null,
  vectorScore: number | null
): number | null {
  if (vectorScore === null) {
    return keywordScore;
  }

  if (keywordScore === null) {
    return Math.round(vectorScore * 0.75);
  }

  return Math.min(100, Math.round(keywordScore + vectorScore * 0.3));
}

export async function GET(request: Request) {
  const timer = createRouteTimer();
  const startedAt = timer.startedAt;
  let userId: string | null = null;
  let source: RadarSearchSource = "pncp-live";
  let payloadForLog: {
    query?: string;
    uf?: string;
    ufs?: string[];
    city?: string;
    modality?: string;
    modalities?: string[];
    somenteAbertas: boolean;
    daysBack: number;
    page: number;
    pageSize: number;
  } | null = null;

  try {
    const user = await requireFastCurrentUserForApi(request);
    userId = user.id;
    timer.mark("auth");

    const { searchParams } = new URL(request.url);
    const rawUfs = [
      ...searchParams.getAll("uf"),
      ...(searchParams.get("ufs") ?? "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean)
    ];
    const rawModalities = [
      ...searchParams.getAll("modality"),
      ...(searchParams.get("modalities") ?? "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean)
    ];

    const payload = radarSearchSchema.parse({
      query: searchParams.get("query") ?? undefined,
      uf: searchParams.get("uf") ?? undefined,
      ufs: rawUfs.length > 0 ? rawUfs : undefined,
      city: searchParams.get("city") ?? undefined,
      modality: searchParams.get("modality") ?? undefined,
      modalities: rawModalities.length > 0 ? rawModalities : undefined,
      codigoModoDisputa: searchParams.get("codigoModoDisputa") ?? undefined,
      cnpj: searchParams.get("cnpj") ?? undefined,
      codigoUnidadeAdministrativa:
        searchParams.get("codigoUnidadeAdministrativa") ?? undefined,
      idUsuario: searchParams.get("idUsuario") ?? undefined,
      catalogCode: searchParams.get("catalogCode") ?? undefined,
      catalogType: searchParams.get("catalogType") ?? undefined,
      catalogDescription: searchParams.get("catalogDescription") ?? undefined,
      catalogTerms:
        searchParams
          .getAll("catalogTerms")
          .flatMap((value) => value.split(","))
          .map((value) => value.trim())
          .filter(Boolean),
      somenteAbertas: parseBooleanQuery(searchParams.get("somenteAbertas")),
      daysBack: searchParams.get("daysBack") ?? String(RADAR_DEFAULT_DAYS_BACK),
      page: searchParams.get("page") ?? undefined,
      pageSize: searchParams.get("pageSize") ?? undefined
    });
    const selectedCatalog: SelectedCatalogSearch | null =
      payload.catalogCode && payload.catalogType && payload.catalogDescription
        ? {
            type: payload.catalogType,
            code: Number(payload.catalogCode),
            description: payload.catalogDescription,
            equivalentTerms: payload.catalogTerms ?? []
          }
        : null;
    timer.mark("parse");

    const personalizationRequested = isExplicitRadarPersonalizationRequested(searchParams);
    const deterministicRerankRequested = isExplicitDeterministicRerankRequested(searchParams);
    const semanticRerankRequested = isSemanticRerankRequested(searchParams);
    payloadForLog = payload;
    const routeCacheKey = createRequestCacheKey({
      scope: radarOpportunitiesRouteCacheScope,
      userId: user.id,
      url: request.url
    });
    const persistentRouteCacheKey = `${radarOpportunitiesPersistentCachePrefix}${routeCacheKey}`;
    const [cachedResponse, persistentCachedResponse] = await Promise.all([
      getSharedRouteCache({
        memoryCache: radarOpportunitiesRouteCache,
        key: routeCacheKey
      }),
      readPersistentRadarRouteCache(persistentRouteCacheKey)
    ]);
    timer.mark("persistent_cache");
    if (cachedResponse) {
      void createRadarSearchLog({
        userId,
        query: payload.query ?? null,
        ufScope:
          payload.ufs && payload.ufs.length > 0
            ? payload.ufs.join(",")
            : payload.uf ?? null,
        city: payload.city ?? null,
        modalityScope:
          payload.modalities && payload.modalities.length > 0
            ? payload.modalities.join(",")
            : payload.modality ?? null,
        onlyOpen: payload.somenteAbertas,
        daysBack: payload.daysBack,
        page: payload.page,
        pageSize: payload.pageSize,
        source:
          cachedResponse.layer === "redis"
            ? "route-shared-cache"
            : "route-memory-cache",
        success: true,
        totalResults:
          typeof cachedResponse.value === "object" &&
          cachedResponse.value !== null &&
          "total" in cachedResponse.value &&
          typeof cachedResponse.value.total === "number"
            ? cachedResponse.value.total
            : null,
        returnedResults:
          typeof cachedResponse.value === "object" &&
          cachedResponse.value !== null &&
          "items" in cachedResponse.value &&
          Array.isArray(cachedResponse.value.items)
            ? cachedResponse.value.items.length
            : null,
        durationMs: Date.now() - startedAt
      });

      logSlowApiRoute("GET /api/radar/opportunities", startedAt, {
        cacheHit: true,
        cacheLayer: cachedResponse.layer,
        timing: timer.snapshot()
      });

      return NextResponse.json(cachedResponse.value, {
        headers: {
          "Cache-Control": "private, max-age=120, stale-while-revalidate=300",
          "X-LicitaCheck-Cache": cachedResponse.layer === "redis" ? "shared-hit" : "hit"
        }
      });
    }
    if (persistentCachedResponse) {
      void setSharedRouteCache({
        memoryCache: radarOpportunitiesRouteCache,
        key: routeCacheKey,
        value: persistentCachedResponse,
        ttlMs: radarOpportunitiesRouteCacheTtlMs
      });
      void createRadarSearchLog({
        userId,
        query: payload.query ?? null,
        ufScope:
          payload.ufs && payload.ufs.length > 0
            ? payload.ufs.join(",")
            : payload.uf ?? null,
        city: payload.city ?? null,
        modalityScope:
          payload.modalities && payload.modalities.length > 0
            ? payload.modalities.join(",")
            : payload.modality ?? null,
        onlyOpen: payload.somenteAbertas,
        daysBack: payload.daysBack,
        page: payload.page,
        pageSize: payload.pageSize,
        source: "route-persistent-cache",
        success: true,
        totalResults:
          typeof persistentCachedResponse === "object" &&
          persistentCachedResponse !== null &&
          "total" in persistentCachedResponse &&
          typeof persistentCachedResponse.total === "number"
            ? persistentCachedResponse.total
            : null,
        returnedResults:
          typeof persistentCachedResponse === "object" &&
          persistentCachedResponse !== null &&
          "items" in persistentCachedResponse &&
          Array.isArray(persistentCachedResponse.items)
            ? persistentCachedResponse.items.length
            : null,
        durationMs: Date.now() - startedAt
      });

      logSlowApiRoute("GET /api/radar/opportunities", startedAt, {
        cacheHit: true,
        cacheLayer: "persistent",
        timing: timer.snapshot()
      });

      return NextResponse.json(persistentCachedResponse, {
        headers: {
          "Cache-Control": "private, max-age=120, stale-while-revalidate=300",
          "X-LicitaCheck-Cache": "persistent-hit"
        }
      });
    }

    const expandedCatalogQuery = buildCatalogExpandedQuery(payload.query, selectedCatalog);
    const effectivePayload = selectedCatalog
      ? {
          ...payload,
          query: expandedCatalogQuery
        }
      : payload;

    payloadForLog = effectivePayload;

    const result = await searchRadarOpportunities(effectivePayload, {
      onDiagnostics: (diagnostics) => {
        source = diagnostics.source;
      }
    });
    timer.mark("search");

    const activeQuery = effectivePayload.query ?? payload.query ?? null;
    const resultControlNumbers = result.items.map((item) => item.numeroControlePncp);

    // Run all four optional enrichments in parallel — each has an 800ms timeout guard.
    // analysisState uses result.items control numbers (pre-rerank) to avoid depending on
    // vectorFit output; the merge is by control number so order doesn't matter here.
    const [personalizationResult, semanticResult, vectorFitResult, analysisStateResultEarly] =
      await Promise.all([
        personalizationRequested
          ? runOptionalRadarListStep<RadarPersonalizationContext | null>(
              () => resolveRadarPersonalizationContext({ userId: user.id, effectivePayload }),
              null
            )
          : Promise.resolve<{ value: RadarPersonalizationContext | null; skipped: boolean }>({
              value: null,
              skipped: false
            }),
        semanticRerankRequested && activeQuery
          ? runOptionalRadarListStep(
              () =>
                semanticSearchRadarOpportunities({
                  query: activeQuery,
                  uf: effectivePayload.ufs?.[0] ?? effectivePayload.uf ?? null,
                  modalidadeNormalized:
                    effectivePayload.modalities?.[0] ?? effectivePayload.modality ?? null,
                  limit: 120
                }),
              [] as string[]
            )
          : Promise.resolve<{ value: string[]; skipped: boolean }>({ value: [], skipped: false }),
        runOptionalRadarListStep(
          () => computeProfileVectorFitScores(user.id, resultControlNumbers),
          {} as Record<string, number>
        ),
        runOptionalRadarListStep(
          () => resolveRadarAnalysisStatesForControls({ userId: user.id, numeroControlePncp: resultControlNumbers }),
          {}
        )
      ]);
    timer.mark("enrichments_parallel");

    const personalizationContext = personalizationResult.value;
    const vectorFitByControl = vectorFitResult.value;

    const rerankResult =
      semanticRerankRequested && semanticResult.value.length > 0
        ? buildSemanticRadarRerank(semanticResult.value, result.items)
        : deterministicRerankRequested || selectedCatalog
          ? buildDeterministicRadarRerank(activeQuery, result.items)
          : buildNoopRadarRerank(result.items);
    timer.mark("deterministic_rerank");

    const rankedItems = rerankResult.applied ? rerankResult.items : result.items;
    const responseItems = personalizationContext
      ? applyRadarPersonalizationToOpportunities(rankedItems, personalizationContext)
      : rankedItems;
    const enrichedResponseItems = responseItems.map((item) => {
      const rawAiRelevanceScore = rerankResult.scoreById[item.numeroControlePncp];
      const aiRelevanceScore =
        typeof rawAiRelevanceScore === "number" && Number.isFinite(rawAiRelevanceScore)
          ? Number(rawAiRelevanceScore.toFixed(2))
          : null;
      const rawAiJustification = rerankResult.justificationById[item.numeroControlePncp];
      const aiRelevanceJustification =
        typeof rawAiJustification === "string" && rawAiJustification.trim().length > 0
          ? rawAiJustification.trim()
          : null;
      const vectorFitScore = vectorFitByControl[item.numeroControlePncp] ?? null;
      const blendedFitScore = blendProfileFitScore(item.profileFitScore ?? null, vectorFitScore);
      const decision = buildRadarOpportunityDecision({
        fitScore: blendedFitScore,
        fitReasons: item.profileFitReasons ?? [],
        aiRelevanceScore,
        aiJustification: aiRelevanceJustification,
        historyScore: readOptionalNumberField(item, "historySignalScore"),
        historyReasons: readOptionalStringArrayField(item, "historySignalReasons"),
        distanceFromReferenceKm: item.distanceFromReferenceKm ?? null,
        openingAt: item.openingAt,
        hasProfileSignals:
          (personalizationContext?.fitContext.hasSignals ?? false) || vectorFitScore !== null
      });
      const enrichment = enrichRadarOpportunity({
        agency: item.agency,
        modality: item.modality,
        uf: item.uf ?? null,
        city: item.city ?? null,
        estimatedValue: readOptionalNumberField(item, "estimatedValue"),
        openingAt: item.openingAt,
        closingAt: readOptionalDateTimeField(item, "closingAt"),
        status: item.status,
        decisionAction: decision.action,
        decisionConfidence: decision.confidence,
        decisionReasons: decision.reasons,
        aiRelevanceScore,
        aiRelevanceJustification,
        profileFitScore: blendedFitScore
      });

      const catalogEvidence = scoreCatalogEvidence(item, selectedCatalog, payload.query);

      return {
        ...item,
        aiRelevanceScore,
        aiRelevanceJustification,
        decisionConfidence: decision.confidence,
        decisionAction: decision.action,
        decisionReasons: decision.reasons,
        decisionAudit: decision.audit,
        catalogMatchSource: catalogEvidence.catalogMatchSource,
        catalogMatchCode: catalogEvidence.catalogMatchCode,
        catalogMatchReason: catalogEvidence.catalogMatchReason,
        catalogEvidenceScore: catalogEvidence.catalogEvidenceScore,
        ...enrichment
      };
    });
    const shouldPrioritizePersonalization =
      Boolean(personalizationContext?.fitContext.hasSignals) &&
      !effectivePayload.query &&
      !payload.query;
    const orderedResponseItems = selectedCatalog
      ? [...enrichedResponseItems].sort((left, right) => {
          const byCatalog = compareNullableNumberDesc(
            readOptionalNumberField(left, "catalogEvidenceScore"),
            readOptionalNumberField(right, "catalogEvidenceScore")
          );
          if (byCatalog !== 0) {
            return byCatalog;
          }

          const byAiRelevance = compareNullableNumberDesc(left.aiRelevanceScore, right.aiRelevanceScore);
          if (byAiRelevance !== 0) {
            return byAiRelevance;
          }

          return parseOpportunityOpeningTimestamp(left.openingAt) - parseOpportunityOpeningTimestamp(right.openingAt);
        })
      : shouldPrioritizePersonalization
      ? [...enrichedResponseItems].sort((left, right) => {
          const byDecision = compareNullableNumberDesc(
            left.decisionConfidence,
            right.decisionConfidence
          );
          if (byDecision !== 0) {
            return byDecision;
          }

          const leftFit = typeof left.profileFitScore === "number" ? left.profileFitScore : 0;
          const rightFit = typeof right.profileFitScore === "number" ? right.profileFitScore : 0;
          if (rightFit !== leftFit) {
            return rightFit - leftFit;
          }

          const byAiRelevance = compareNullableNumberDesc(left.aiRelevanceScore, right.aiRelevanceScore);
          if (byAiRelevance !== 0) {
            return byAiRelevance;
          }

          const distanceCompare = compareNullableNumberAsc(
            left.distanceFromReferenceKm,
            right.distanceFromReferenceKm
          );
          if (distanceCompare !== 0) {
            return distanceCompare;
          }

          return parseOpportunityOpeningTimestamp(left.openingAt) - parseOpportunityOpeningTimestamp(right.openingAt);
        })
      : enrichedResponseItems;
    const uniqueOrderedResponseItems = dedupeRadarOpportunitiesByControl(orderedResponseItems);
    const analysisStates = analysisStateResultEarly.value;
    timer.mark("analysis_state");
    const responseItemsWithAnalysisState = uniqueOrderedResponseItems.map((item) => {
      const analysisState = analysisStates[item.numeroControlePncp];

      if (!analysisState) {
        return {
          ...item,
          analysisStatus: "NOT_ANALYZED" as const,
          analysisId: null
        };
      }

      return {
        ...item,
        analysisStatus: analysisState.status,
        analysisId: analysisState.analysisId
      };
    });
    const decisionSummary = summarizeRadarDecisionSignals(responseItemsWithAnalysisState);
    const rerankedItemsCount = Object.keys(rerankResult.scoreById).length;
    const rerankCoverage =
      rerankResult.applied && responseItemsWithAnalysisState.length > 0
        ? Number((rerankedItemsCount / responseItemsWithAnalysisState.length).toFixed(2))
        : null;
    const responsePayload = {
      ...result,
      items: responseItemsWithAnalysisState,
      selectedCatalog: selectedCatalog
        ? {
            type: selectedCatalog.type,
            code: selectedCatalog.code,
            description: selectedCatalog.description,
            groupCode: null,
            groupName: null,
            classCode: null,
            className: null,
            score: 0,
            equivalentTerms: selectedCatalog.equivalentTerms
          }
        : null,
      expandedCatalogQuery: selectedCatalog ? activeQuery : null,
      personalization: personalizationContext
        ? buildRadarPersonalizationSummary(personalizationContext)
        : null,
      ai: {
        interpretation: null,
        rerank: rerankResult.applied
          ? {
              source: rerankResult.source,
              topSignals: rerankResult.topSignals.slice(0, 3),
              coverage: rerankCoverage
            }
          : null,
        orchestration: {
          strategy:
            rerankResult.applied && personalizationContext?.fitContext.hasSignals
              ? "hybrid-ai-fit"
              : rerankResult.applied
                ? "rerank-focused"
                : personalizationContext?.fitContext.hasSignals
                  ? "fit-personalized"
                  : "baseline",
          averageConfidence: decisionSummary.averageConfidence,
          highConfidenceCount: decisionSummary.highConfidenceCount,
          actionDistribution: decisionSummary.actionDistribution,
          decisionModel: "decision-layer-v3",
          historyEnabled: personalizationContext?.historyContext.hasSignals ?? false,
          historySampleSize: personalizationContext?.historyContext.sampleSize ?? 0,
          layerAverages: decisionSummary.layerAverages
        }
      }
    };

    void Promise.resolve()
      .then(() =>
        prefetchTopRadarOpportunities({
          items: responseItemsWithAnalysisState,
          limit: 8
        })
      )
      .catch(() => undefined);

    void createRadarSearchLog({
      userId,
      query: effectivePayload.query ?? null,
      ufScope:
        effectivePayload.ufs && effectivePayload.ufs.length > 0
          ? effectivePayload.ufs.join(",")
          : effectivePayload.uf ?? null,
      city: effectivePayload.city ?? null,
      modalityScope:
        effectivePayload.modalities && effectivePayload.modalities.length > 0
          ? effectivePayload.modalities.join(",")
          : effectivePayload.modality ?? null,
      onlyOpen: effectivePayload.somenteAbertas,
      daysBack: effectivePayload.daysBack,
      page: effectivePayload.page,
      pageSize: effectivePayload.pageSize,
      source: semanticRerankRequested && semanticResult.value.length > 0
        ? `${source}:semantic-rerank`
        : deterministicRerankRequested
          ? `${source}:deterministic-rerank`
          : `${source}:ai-disabled-listing`,
      success: true,
      totalResults: result.total,
      returnedResults: responseItemsWithAnalysisState.length,
      durationMs: Date.now() - startedAt
    });

    void setSharedRouteCache({
      memoryCache: radarOpportunitiesRouteCache,
      key: routeCacheKey,
      value: responsePayload,
      ttlMs: radarOpportunitiesRouteCacheTtlMs
    });
    void writePersistentRadarRouteCache({
      cacheKey: persistentRouteCacheKey,
      payload: responsePayload,
      ufScope:
        effectivePayload.ufs && effectivePayload.ufs.length > 0
          ? effectivePayload.ufs.join(",")
          : effectivePayload.uf ?? "ALL",
      modalityScope:
        effectivePayload.modalities && effectivePayload.modalities.length > 0
          ? effectivePayload.modalities.join(",")
          : effectivePayload.modality ?? "ALL",
      daysBack: effectivePayload.daysBack,
      itemCount: responseItemsWithAnalysisState.length
    });
    logSlowApiRoute("GET /api/radar/opportunities", startedAt, {
      cacheHit: false,
      source:
        semanticRerankRequested && semanticResult.value.length > 0
          ? `${source}:semantic-rerank`
          : deterministicRerankRequested
            ? `${source}:deterministic-rerank`
            : `${source}:ai-disabled-listing`,
      optionalSkipped: {
        personalization: personalizationRequested && personalizationResult.skipped,
        analysisState: analysisStateResultEarly.skipped,
        semantic: semanticRerankRequested && semanticResult.skipped
      },
      timing: timer.snapshot()
    });

    return NextResponse.json(responsePayload, {
      headers: {
        "Cache-Control": "private, max-age=120, stale-while-revalidate=300",
        "X-LicitaCheck-Cache": "miss"
      }
    });
  } catch (error) {
    void createRadarSearchLog({
      userId,
      query: payloadForLog?.query ?? null,
      ufScope:
        payloadForLog?.ufs && payloadForLog.ufs.length > 0
          ? payloadForLog.ufs.join(",")
          : payloadForLog?.uf ?? null,
      city: payloadForLog?.city ?? null,
      modalityScope:
        payloadForLog?.modalities && payloadForLog.modalities.length > 0
          ? payloadForLog.modalities.join(",")
          : payloadForLog?.modality ?? null,
      onlyOpen: payloadForLog?.somenteAbertas ?? true,
      daysBack: payloadForLog?.daysBack ?? null,
      page: payloadForLog?.page ?? null,
      pageSize: payloadForLog?.pageSize ?? null,
      source,
      success: false,
      durationMs: Date.now() - startedAt,
      errorCode: error instanceof AppError ? error.code : "RADAR_SEARCH_ERROR",
      errorMessage: error instanceof Error ? error.message : "Erro desconhecido"
    });

    return handleApiRouteError({
      error,
      route: "GET /api/radar/opportunities",
      fallbackMessage: "Falha ao consultar licitacoes no Radar."
    });
  }
}
