import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";

import { radarSearchSchema } from "@/lib/validators";
import { requireFastCurrentUserForApi } from "@/server/auth/session";
import { prisma } from "@/server/infra/database/db";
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
  searchRadarOpportunities,
  resolveModalityIdsFromText,
  type RadarSearchSource
} from "@/server/services/radar/radar-opportunity-service";
import { fetchPncpPurchaseItems } from "@/server/services/radar/radar-detail-service";
import { resolveRadarAnalysisStatesForControls } from "@/server/services/radar/radar-analysis-pipeline";
import {
  searchRadarItemsByCatalogCode,
  searchRadarItemsByKeywords,
  fetchRadarIndexByControlNumbers,
} from "@/server/services/radar/radar-item-search";
import { parseNumeroControlePncp } from "@/server/services/radar/radar-search-helpers";
import { mapIndexedOpportunityToRadarCard } from "@/server/services/radar/radar-card-mapping";
import { normalizeSearchText } from "@/server/services/radar/opportunity-normalization";
import { normalizePncpItemToRadarItem, upsertPncpRadarOpportunityItems } from "@/server/services/radar/opportunity-item-normalization";
import { semanticSearchRadarOpportunities } from "@/server/services/embeddings/radar-embedding-pipeline";
import { computeProfileVectorFitScores } from "@/server/services/embeddings/profile-embedding-pipeline";
import { searchCatalogSuggestions } from "@/server/services/catalog/catalog-service";
import {
  inferCatalogCodeFromDescription,
  expandQueryForPncpSearch,
  type CatalogInferenceResult
} from "@/server/services/catalog/catalog-inference-service";
import { checkRateLimit, getClientIdentifier, rateLimitResponse } from "@/server/infra/security/api-rate-limit";

// Cache leve de "user tem CNPJ cadastrado" pra usar como fallback quando
// `resolveRadarPersonalizationContext` é skipada por timeout (800ms).
// Sem isso, `personalizationContext=null` zera `hasProfileSignals` e
// `buildRadarOpportunityDecision` retorna SEM_PERFIL — confiança 0 mesmo
// pra usuário com perfil completo.
const userHasBusinessProfileCache = new Map<string, { value: boolean; expiresAt: number }>();
const USER_HAS_BUSINESS_PROFILE_CACHE_TTL_MS = 60_000;

async function resolveUserHasBusinessProfile(userId: string): Promise<boolean> {
  const cached = userHasBusinessProfileCache.get(userId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }
  try {
    const profile = await prisma.userBusinessProfile.findUnique({
      where: { userId },
      select: { cnpj: true }
    });
    const has = Boolean(profile?.cnpj);
    userHasBusinessProfileCache.set(userId, {
      value: has,
      expiresAt: Date.now() + USER_HAS_BUSINESS_PROFILE_CACHE_TTL_MS
    });
    return has;
  } catch {
    return false;
  }
}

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

const RADAR_DEFAULT_DAYS_BACK = 0;
const RADAR_OPTIONAL_LIST_STEP_TIMEOUT_MS = 800;
const radarOpportunitiesRouteCacheTtlMs = 1000 * 60 * 5;
const radarOpportunitiesPersistentCacheTtlMs = 1000 * 60 * 15;
const radarOpportunitiesRouteCache = createRouteMemoryCache<unknown>({
  maxEntries: 160
});
const radarOpportunitiesRouteCacheScope = "radar-opportunities:v7";
const radarOpportunitiesPersistentCachePrefix = "route:radar-opportunities:v7:";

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

const genericCatalogTerms = new Set([
  "aquisicao",
  "contratacao",
  "execucao",
  "fornecimento",
  "prestacao",
  "servico",
  "servicos",
  "material",
  "materiais",
  "obra",
  "obras",
  "civil",
  "civis",
  "engenharia",
  "especializada",
  "empresa",
  "item",
  "grupo",
  "unidade",
  "publica",
  "publico"
]);

function extractDistinctiveCatalogTerms(value: string | null | undefined) {
  return extractDeterministicRankingTerms(value).filter(
    (term) => term.length >= 4 && !genericCatalogTerms.has(term)
  );
}

function normalizeCatalogCodeQuery(value: string | null | undefined) {
  const normalized = String(value ?? "").trim();
  return /^\d{3,12}$/.test(normalized) ? normalized : null;
}

async function resolveSelectedCatalogFromQuery(query: string | null | undefined) {
  if (!query) {
    return null;
  }

  // Primeiro tenta encontrar código numérico exato
  const code = normalizeCatalogCodeQuery(query);
  if (code) {
    const suggestions = await searchCatalogSuggestions(code, 8);
    const exactMatches = suggestions.filter((suggestion) => String(suggestion.code) === code);

    if (exactMatches.length > 0) {
      // Se há múltiplos tipos (CATMAT e CATSER), usar ambos
      // Pega o primeiro (pode ser qualquer um) mas inclui termos de todos
      const allTerms = exactMatches.flatMap(s => s.equivalentTerms ?? []);
      
      // Remove duplicatas e adiciona descrição de cada um
      const uniqueTerms = [...new Set(allTerms)];
      
      // Se tem múltiplos tipos, adiciona as descrições também como termos
      if (exactMatches.length > 1) {
        exactMatches.forEach(m => {
          const descTerms = (m.description || "")
            .toLowerCase()
            .split(/[,;\-\s]+/)
            .filter(t => t.length >= 4);
          uniqueTerms.push(...descTerms);
        });
      }

      // Ordena por score e pega o melhor match
      exactMatches.sort((left, right) => right.score - left.score);
      const bestMatch = exactMatches[0];

      return {
        type: bestMatch.type,
        code: bestMatch.code,
        description: bestMatch.description,
        equivalentTerms: [...new Set(uniqueTerms)].slice(0, 20)
      } satisfies SelectedCatalogSearch;
    }
  }

  // NÃO inferir catálogo a partir de texto livre - apenas códigos numéricos explícitos
  return null;
}

function hasCatalogTextEvidence(text: string, value: string | null | undefined) {
  const distinctiveTerms = extractDistinctiveCatalogTerms(value);
  if (distinctiveTerms.length === 0) {
    return { matched: false, hits: 0 };
  }

  const hits = distinctiveTerms.filter((term) => text.includes(term)).length;
  const requiredHits = Math.min(2, distinctiveTerms.length);
  return {
    matched: hits >= requiredHits,
    hits
  };
}

function hasExactToken(text: string, token: string) {
  if (!token) {
    return false;
  }

  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^0-9])${escaped}([^0-9]|$)`).test(text);
}

function hasCatalogCodeContext(text: string, catalog: SelectedCatalogSearch) {
  const code = String(catalog.code);
  if (!hasExactToken(text, code)) {
    return false;
  }

  const type = catalog.type.toLowerCase();
  const escapedCode = code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return (
    new RegExp(`\\b(${type}|catmat|catser|catalogo|codigo)\\b\\s.{0,24}\\b${escapedCode}\\b`).test(text) ||
    new RegExp(`\\b${escapedCode}\\b\\s.{0,24}\\b(${type}|catmat|catser|catalogo|codigo)\\b`).test(text)
  );
}

function buildCatalogExpandedQuery(
  query: string | null | undefined,
  catalog: SelectedCatalogSearch | null
) {
  if (!catalog) {
    return query ?? undefined;
  }

  // Extrair apenas termos significativos da descrição do catálogo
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

type CatalogEvidence = {
  catalogMatchSource: "CATMAT" | "CATSER" | "KEYWORD" | null;
  catalogMatchCode: string | null;
  catalogMatchReason: string | null;
  catalogEvidenceScore: number;
};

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
    if (code && hasCatalogCodeContext(text, catalog)) {
      return {
        catalogMatchSource: catalog.type,
        catalogMatchCode: code,
        catalogMatchReason: "codigo exato",
        catalogEvidenceScore: 100
      };
    }

    const descriptionEvidence = hasCatalogTextEvidence(text, catalog.description);
    if (descriptionEvidence.matched) {
      return {
        catalogMatchSource: catalog.type,
        catalogMatchCode: code,
        catalogMatchReason: "descricao oficial",
        catalogEvidenceScore: 80 + descriptionEvidence.hits
      };
    }

    const equivalentTerms = catalog.equivalentTerms
      .flatMap((term) => extractDistinctiveCatalogTerms(term))
      .slice(0, 20);
    const equivalentHits = equivalentTerms.filter((term) => text.includes(term)).length;
    if (equivalentHits >= 2) {
      return {
        catalogMatchSource: catalog.type,
        catalogMatchCode: code,
        catalogMatchReason: "termo equivalente",
        catalogEvidenceScore: 60 + equivalentHits
      };
    }

    return {
      catalogMatchSource: null,
      catalogMatchCode: null,
      catalogMatchReason: null,
      catalogEvidenceScore: 0
    };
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

function readCatalogCandidateValues(record: unknown) {
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    return [] as string[];
  }

  const raw = record as Record<string, unknown>;
  const directKeys = [
    "catalogCode",
    "codigoCatalogo",
    "codigoItemCatalogo",
    "codigoMaterialServico",
    "codigoMaterial",
    "codigoServico",
    "catmat",
    "catser"
  ];

  const values: string[] = [];
  for (const key of directKeys) {
    const value = raw[key];
    if (typeof value === "string" || typeof value === "number") {
      values.push(String(value));
    }
  }

  for (const value of Object.values(raw)) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      continue;
    }

    values.push(...readCatalogCandidateValues(value));
  }

  return values;
}

function scoreCatalogEvidenceFromPncpItems(
  items: unknown[],
  catalog: SelectedCatalogSearch
): CatalogEvidence {
  const code = String(catalog.code);

  for (const item of items) {
    const candidateValues = readCatalogCandidateValues(item)
      .map((value) => value.replace(/\D/g, ""))
      .filter(Boolean);

    if (candidateValues.some((value) => value === code)) {
      return {
        catalogMatchSource: catalog.type,
        catalogMatchCode: code,
        catalogMatchReason: "codigo do item PNCP",
        catalogEvidenceScore: 120
      };
    }
  }

  const itemsText = normalizeListSearchText(
    items
      .map((item) => {
        if (!item || typeof item !== "object" || Array.isArray(item)) {
          return "";
        }

        const record = item as Record<string, unknown>;
        return [
          record.descricao,
          record.informacaoComplementar,
          record.nomeMaterial,
          record.nomeServico,
          record.descricaoItem,
          record.descricaoMaterialServico
        ]
          .filter((value) => typeof value === "string" || typeof value === "number")
          .join(" ");
      })
      .join(" ")
  );

  const descriptionEvidence = hasCatalogTextEvidence(itemsText, catalog.description);
  if (descriptionEvidence.matched) {
    return {
      catalogMatchSource: catalog.type,
      catalogMatchCode: code,
      catalogMatchReason: "descricao em item PNCP",
      catalogEvidenceScore: 90 + descriptionEvidence.hits
    };
  }

  const equivalentTerms = catalog.equivalentTerms
    .flatMap((term) => extractDistinctiveCatalogTerms(term))
    .slice(0, 20);
  const equivalentHits = equivalentTerms.filter((term) => itemsText.includes(term)).length;
  if (equivalentHits > 0) {
    return {
      catalogMatchSource: catalog.type,
      catalogMatchCode: code,
      catalogMatchReason: "termo equivalente em item PNCP",
      catalogEvidenceScore: 70 + equivalentHits
    };
  }

  return {
    catalogMatchSource: null,
    catalogMatchCode: null,
    catalogMatchReason: null,
    catalogEvidenceScore: 0
  };
}

async function resolveCatalogEvidenceWithPncpItems(
  item: {
    numeroControlePncp: string;
  },
  catalog: SelectedCatalogSearch,
  fallback: CatalogEvidence
) {
  if (fallback.catalogEvidenceScore >= 100) {
    return fallback;
  }

  const parsedControl = parseNumeroControlePncp(item.numeroControlePncp);
  if (!parsedControl) {
    return fallback;
  }

  const pncpItems = await fetchPncpPurchaseItems(parsedControl);
  if (pncpItems.length === 0) {
    return fallback;
  }

  const itemEvidence = scoreCatalogEvidenceFromPncpItems(pncpItems, catalog);

  // Persist PNCP items to RadarOpportunityItem so future catalog searches
  // can find them without re-fetching from PNCP. Uses correct
  // normalizePncpItemToRadarItem mapping (materialOuServico → CATMAT/CATSER).
  if (itemEvidence.catalogEvidenceScore > 0) {
    const existingCount = await prisma.radarOpportunityItem.count({
      where: { opportunityId: item.numeroControlePncp, source: "PNCP" }
    }).catch(() => 1);
    if (existingCount === 0) {
      const normalized = pncpItems
        .map((raw, idx) => normalizePncpItemToRadarItem(raw, item.numeroControlePncp, idx))
        .filter((n): n is NonNullable<typeof n> => n !== null);
      if (normalized.length > 0) {
        try {
          await upsertPncpRadarOpportunityItems(normalized);
        } catch {
          // Non-critical: item persistence is a best-effort optimization.
        }
      }
    }
  }

  return itemEvidence.catalogEvidenceScore > fallback.catalogEvidenceScore
    ? itemEvidence
    : fallback;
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
  // Params dedicados ao rerank determinístico (true/false explícito)
  const dedicatedBoolean =
    parseBooleanQuery(searchParams.get("deterministicRerank")) ??
    parseBooleanQuery(searchParams.get("deterministic_rerank"));
  if (typeof dedicatedBoolean === "boolean") {
    return dedicatedBoolean;
  }

  // O param genérico ?rerank aceita valores nomeados; não interpreta "true"/"false"
  // como determinístico pois isso conflita com semantic e causa ambiguidade.
  const rerankValue = searchParams.get("rerank")?.trim().toLowerCase();
  return rerankValue === "deterministic";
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
    MONITORAR: 0,
    SEM_PERFIL: 0
  };

  for (const item of items) {
    if (typeof item.decisionConfidence === "number" && Number.isFinite(item.decisionConfidence)) {
      const normalizedConfidence = Math.max(0, Math.min(100, item.decisionConfidence));
      totalConfidence += normalizedConfidence;
      confidenceCount += 1;
      if (normalizedConfidence >= 75) {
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

    // Rate limiting
    const identifier = getClientIdentifier(request, user.id);
    const rateLimit = checkRateLimit(identifier, "radar");
    if (!rateLimit.allowed) {
      return rateLimitResponse(rateLimit);
    }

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
    const rawCnaeSegments = [
      ...searchParams.getAll("cnaeSegments"),
      ...(searchParams.get("cnaeSegments") ?? "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean)
    ];
    const dedupedCnaeSegments = Array.from(new Set(rawCnaeSegments));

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
      cnaeSegments: dedupedCnaeSegments.length > 0 ? dedupedCnaeSegments : undefined,
      somenteAbertas: parseBooleanQuery(searchParams.get("somenteAbertas")),
      closingSoon: parseBooleanQuery(searchParams.get("closingSoon")) ?? false,
      daysBack: searchParams.get("daysBack") ?? String(RADAR_DEFAULT_DAYS_BACK),
      page: searchParams.get("page") ?? undefined,
      pageSize: searchParams.get("pageSize") ?? undefined
    });
    const selectedCatalogFromParams: SelectedCatalogSearch | null =
      payload.catalogCode && payload.catalogType && payload.catalogDescription
        ? {
            type: payload.catalogType,
            code: Number(payload.catalogCode),
            description: payload.catalogDescription,
            equivalentTerms: payload.catalogTerms ?? []
          }
        : null;
    timer.mark("parse");

    const selectedCatalogFromQuery = selectedCatalogFromParams
      ? null
      : await resolveSelectedCatalogFromQuery(payload.query);
    const selectedCatalog = selectedCatalogFromParams ?? selectedCatalogFromQuery;

    const personalizationRequested = isExplicitRadarPersonalizationRequested(searchParams);
    const deterministicRerankRequested = isExplicitDeterministicRerankRequested(searchParams);
    const semanticRerankRequested = isSemanticRerankRequested(searchParams);
    payloadForLog = payload;
    const cacheRequestUrl = selectedCatalog
      ? (() => {
          const cachedUrl = new URL(request.url);
          cachedUrl.searchParams.set("catalogType", selectedCatalog.type);
          cachedUrl.searchParams.set("catalogCode", String(selectedCatalog.code));
          cachedUrl.searchParams.set("catalogDescription", selectedCatalog.description);
          for (const term of selectedCatalog.equivalentTerms.slice(0, 12)) {
            cachedUrl.searchParams.append("catalogTerms", term);
          }
          cachedUrl.searchParams.set("deterministicRerank", "1");
          return cachedUrl.toString();
        })()
      : request.url;

    const routeCacheKey = createRequestCacheKey({
      scope: radarOpportunitiesRouteCacheScope,
      userId: user.id,
      url: cacheRequestUrl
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

    // ── Item-based catalog search integration ──────────────────────────
    // When the user selected a CATMAT/CATSER code, also query
    // RadarOpportunityItem directly. This finds opportunities where a
    // catalog code appears only inside items — a scenario the primary
    // object-level keyword/index search cannot cover.
    let itemSearchMergeMeta: {
      searched: boolean;
      extraFound: number;
      extraMerged: number;
    } = { searched: false, extraFound: 0, extraMerged: 0 };
    if (selectedCatalog) {
      const effectiveUfs = effectivePayload.ufs?.length
        ? effectivePayload.ufs
        : effectivePayload.uf
          ? [effectivePayload.uf]
          : [];
      const modalityToken = effectivePayload.modality ?? effectivePayload.modalities?.[0];
      const effectiveModalityIds = modalityToken
        ? resolveModalityIdsFromText(modalityToken)
        : [];
      try {
        const itemControlNumbers = await searchRadarItemsByCatalogCode({
          catalogCode: String(selectedCatalog.code),
          catalogType: selectedCatalog.type,
          catalogDescription: selectedCatalog.description,
          catalogTerms: selectedCatalog.equivalentTerms,
          somenteAbertas: effectivePayload.somenteAbertas !== false,
          selectedUfs: effectiveUfs,
          selectedModalityIds: effectiveModalityIds,
          daysBack: effectivePayload.daysBack,
          limit: 200
        });
        itemSearchMergeMeta = {
          searched: true,
          extraFound: itemControlNumbers.length,
          extraMerged: 0
        };
        const existingControls = new Set(
          result.items.map((i) => i.numeroControlePncp)
        );
        const missingControls = itemControlNumbers.filter(
          (ctrl) => !existingControls.has(ctrl)
        );
        if (missingControls.length > 0) {
          const extraRows = await fetchRadarIndexByControlNumbers(missingControls);
          const extraCards = extraRows.map((row) =>
            mapIndexedOpportunityToRadarCard(row)
          );
          result.items = [...result.items, ...extraCards];
          result.total = result.total + extraCards.length;
          itemSearchMergeMeta.extraMerged = extraCards.length;
        }
      } catch {
        // Non-fatal: keep original results only.
      }
    }

    // ── Keyword fallback to RadarOpportunityItem ─────────────────────
    // When the primary index/PNCP search returns 0 or very few results,
    // also search item descriptions directly. This catches opportunities
    // where the keyword appears only inside items (e.g. "scanner",
    // "notebook", "nobreak", "licenca", or catalog descriptions).
    const KEYWORD_FALLBACK_THRESHOLD = 5;
    const phraseMatchedControlNumbers = new Set<string>();
    let itemKeywordSearchMeta: {
      searched: boolean;
      extraFound: number;
      extraMerged: number;
      phraseMatched?: boolean;
    } = { searched: false, extraFound: 0, extraMerged: 0 };

    // Busca nos itens quando: resultados poucos E (tem query OU tem catálogo selecionado)
    const hasSearchableQuery = Boolean(payload.query ?? effectivePayload.query);
    const shouldSearchItems = result.total < KEYWORD_FALLBACK_THRESHOLD && (hasSearchableQuery || selectedCatalog);

    if (shouldSearchItems) {
      // Se tem catálogo, usa termos da descrição do catálogo; senão usa a query
      const rawTokenSource = selectedCatalog
        ? (selectedCatalog.description + " " + selectedCatalog.equivalentTerms.join(" "))
        : (payload.query ?? effectivePayload.query ?? "");
      const keywordTokens = rawTokenSource
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 4)
        .slice(0, 10);
      if (keywordTokens.length > 0) {
        const effectiveUfs = effectivePayload.ufs?.length
          ? effectivePayload.ufs
          : effectivePayload.uf
            ? [effectivePayload.uf]
            : [];
        const modalityToken = effectivePayload.modality ?? effectivePayload.modalities?.[0];
        const effectiveModalityIds = modalityToken
          ? resolveModalityIdsFromText(modalityToken)
          : [];
        try {
          const itemKeywordMatches = await searchRadarItemsByKeywords({
            tokens: keywordTokens,
            somenteAbertas: effectivePayload.somenteAbertas !== false,
            selectedUfs: effectiveUfs,
            selectedModalityIds: effectiveModalityIds,
            daysBack: effectivePayload.daysBack,
            limit: 200
          });
          const itemControlNumbers = itemKeywordMatches.map((m) => m.opportunityId);
          itemKeywordSearchMeta = {
            searched: true,
            extraFound: itemControlNumbers.length,
            extraMerged: 0,
            phraseMatched: itemKeywordMatches.some((m) => m.matchedAsPhrase)
          };
          for (const match of itemKeywordMatches) {
            if (match.matchedAsPhrase) {
              phraseMatchedControlNumbers.add(match.opportunityId);
            }
          }
          const existingControls = new Set(
            result.items.map((i) => i.numeroControlePncp)
          );
          const missingControls = itemControlNumbers.filter(
            (ctrl) => !existingControls.has(ctrl)
          );
          if (missingControls.length > 0) {
            const extraRows = await fetchRadarIndexByControlNumbers(missingControls);
            const extraCards = extraRows.map((row) =>
              mapIndexedOpportunityToRadarCard(row)
            );
            result.items = [...result.items, ...extraCards];
            result.total = result.total + extraCards.length;
            itemKeywordSearchMeta.extraMerged = extraCards.length;
          }
        } catch {
          // Non-fatal.
        }
      }
    }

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

    // Resolve fallback do "user tem CNPJ" via cache — usado quando
    // personalizationContext=null (skip por timeout). Sem isso, decisions
    // retornam SEM_PERFIL e confiança zera pra usuário legítimo.
    const userHasBusinessProfileFromCache = personalizationContext
      ? personalizationContext.hasBusinessProfile
      : await resolveUserHasBusinessProfile(user.id);

    // Enriquece cada item com decisão, fit, catálogo etc.
    // Quando há selectedCatalog, cada item pode fazer uma query externa ao PNCP
    // (resolveCatalogEvidenceWithPncpItems). Para evitar N+1 ilimitado, processamos
    // em batches de 5 itens concorrentes — suficiente para não travar a resposta e
    // não estourar conexões do PNCP.
    const CATALOG_EVIDENCE_CONCURRENCY = 5;
    async function enrichSingleItem(item: (typeof responseItems)[number]) {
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
        // Apenas um CNPJ cadastrado habilita análise real de aderência.
        // Preferências de busca (keywords/UF) não são perfil de negócio.
        // Fallback: quando personalization skipou por timeout, personalizationContext=null
        // e hasBusinessProfile vira false. Usa cache direto de UserBusinessProfile pra
        // não zerar a confiança de usuário legítimo.
        hasProfileSignals:
          (personalizationContext?.hasBusinessProfile ?? userHasBusinessProfileFromCache) ||
          vectorFitScore !== null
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
        decisionConfidence: Math.round(decision.confidence * 100),
        decisionReasons: decision.reasons,
        aiRelevanceScore,
        aiRelevanceJustification,
        profileFitScore: blendedFitScore
      });

      const baseCatalogEvidence = scoreCatalogEvidence(item, selectedCatalog, payload.query);
      const catalogEvidenceResult = selectedCatalog
        ? await runOptionalRadarListStep(
            () => resolveCatalogEvidenceWithPncpItems(item, selectedCatalog, baseCatalogEvidence),
            baseCatalogEvidence
          )
        : { value: baseCatalogEvidence };
      const catalogEvidence = catalogEvidenceResult.value;

      return {
        ...item,
        aiRelevanceScore,
        aiRelevanceJustification,
        decisionConfidence: Math.round(decision.confidence * 100),
        decisionAction: decision.action,
        decisionReasons: decision.reasons,
        decisionAudit: decision.audit,
        catalogMatchSource: catalogEvidence.catalogMatchSource,
        catalogMatchCode: catalogEvidence.catalogMatchCode,
        catalogMatchReason: catalogEvidence.catalogMatchReason,
        catalogEvidenceScore: catalogEvidence.catalogEvidenceScore,
        matchedAsPhrase: phraseMatchedControlNumbers.has(item.numeroControlePncp),
        ...enrichment
      };
    }

    // Processa em batches para limitar concorrência de queries externas ao PNCP
    const enrichedResponseItems: Awaited<ReturnType<typeof enrichSingleItem>>[] = [];
    for (let i = 0; i < responseItems.length; i += CATALOG_EVIDENCE_CONCURRENCY) {
      const batch = responseItems.slice(i, i + CATALOG_EVIDENCE_CONCURRENCY);
      const batchResults = await Promise.all(batch.map(enrichSingleItem));
      enrichedResponseItems.push(...batchResults);
    }
    const shouldPrioritizePersonalization =
      Boolean(personalizationContext?.fitContext.hasSignals) &&
      !effectivePayload.query &&
      !payload.query;
    const catalogFilteredResponseItems = selectedCatalog
      ? enrichedResponseItems.filter((item) => (readOptionalNumberField(item, "catalogEvidenceScore") ?? 0) > 0)
      : enrichedResponseItems;
    const orderedResponseItems = selectedCatalog
      ? [...catalogFilteredResponseItems].sort((left, right) => {
          const sourceOrder = { PNCP: 0, DOU: 1 };
          const leftSourcePriority = (sourceOrder as Record<string, number>)[left.source] ?? 2;
          const rightSourcePriority = (sourceOrder as Record<string, number>)[right.source] ?? 2;
          if (leftSourcePriority !== rightSourcePriority) {
            return leftSourcePriority - rightSourcePriority;
          }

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
          const sourceOrder = { PNCP: 0, DOU: 1 };
          const leftSourcePriority = (sourceOrder as Record<string, number>)[left.source] ?? 2;
          const rightSourcePriority = (sourceOrder as Record<string, number>)[right.source] ?? 2;
          if (leftSourcePriority !== rightSourcePriority) {
            return leftSourcePriority - rightSourcePriority;
          }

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
      rerankResult.applied && rerankedItemsCount > 0 && responseItemsWithAnalysisState.length > 0
        ? Number((rerankedItemsCount / responseItemsWithAnalysisState.length).toFixed(2))
        : null;
    const responsePayload = {
      ...result,
      stats: {
        ...result.stats,
        avgDecisionConfidence: decisionSummary.averageConfidence,
        highConfidenceCount: decisionSummary.highConfidenceCount,
        prioritizeCount: decisionSummary.actionDistribution.PRIORIZAR,
        actionDistribution: decisionSummary.actionDistribution
      },
      total: selectedCatalog ? responseItemsWithAnalysisState.length : result.total,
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
        },
        itemSearch: selectedCatalog
          ? itemSearchMergeMeta
          : itemKeywordSearchMeta.searched
            ? itemKeywordSearchMeta
            : null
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
