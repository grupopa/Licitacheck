import crypto from "node:crypto";
import { searchItemsByKeyword } from "@/server/services/radar/item-enrichment-service";
/**
 * Radar Search Orchestrator — Search execution and result aggregation.
 *
 * Extracted from radar-opportunity-service.ts (M5C).
 * Contains all search-related logic: PNCP search, index search,
 * semantic search, LLM query expansion, and live supplement.
 */

import {
  mkdtemp,
  rm
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  Prisma
} from "@prisma/client";

import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";
import { haversineDistanceKm } from "@/lib/brazil-state-centers";
import { findCityNamesWithinRadiusKm } from "@/lib/municipality-coordinates";
import {
  readSearchCache,
  writeSearchCache,
  getSearchCacheSize,
  readPrefetchCache,
  writePrefetchCache,
  getPrefetchInflight,
  setPrefetchInflight,
  deletePrefetchInflight,
  readCityCodeCache,
  writeCityCodeCache,
  readStatsCache,
  writeStatsCache,
} from "@/server/application/radar/cache/radar-cache-service";
import { resolveCityIbgeCode } from "@/server/infra/providers/ibge/ibge-provider";
import {
  fetchJson
} from "@/server/infra/providers/shared/http-client";
import {
  isTerminalRadarOpportunityStatus,
  terminalRadarOpportunityStatusTokens
} from "@/server/services/radar/radar-opportunity-status-service";
import {
  findMunicipalitiesWithinRadiusKm,
  resolveMunicipalityCoordinates
} from "@/lib/municipality-coordinates";
import {
  delay,
  sanitizePublicStatus,
  formatPncpDate,
  parsePncpDateTime
} from "@/server/services/radar/radar-utils";
import {
  defaultModalityIds,
  radarPageFetchSize,
  radarPagesPerScopeOpenDefault,
  radarPagesPerScopeOpenFocused,
  radarPagesPerScopeOpenWithKeyword,
  radarPagesPerScopePublishedDefault,
  radarPagesPerScopePublishedFocused,
  radarPagesPerScopePublishedWithKeyword,
  radarMaxUfScopesWithExpandedPages,
  radarRequestBatchSize,
  radarRequestTimeoutMs,
  radarRateLimitRetryAttempts,
  radarRateLimitBackoffMs,
  radarRateLimitBackoffMaxMs,
  radarSearchCacheTtlMs,
  radarPersistentCacheOpenTtlMs,
  radarPersistentCachePublishedTtlMs,
  radarPersistentCacheVersion,
  radarPrefetchMaxDocuments,
  radarSearchCacheMaxEntries,
  radarPncpSearchPrimaryMaxPages
} from "@/server/services/radar/radar-constants";
import {
  syncRadarOpportunityIndex,
  getRadarIndexStatusCached,
  isRadarIndexSyncInFlight,
  isRadarPncpSearchSupplementEnabled,
  resolveRadarPncpSearchSupplementMaxPages,
  resolveRadarPncpSearchSupplementPageSize,
  resolveRadarOpenLookaheadDays
} from "@/server/services/radar/radar-index-sync";
import {
  getRadarOpportunityByControl,
  mapPurchaseDetailToRadarOpportunity,
  mapPurchaseDetailToRadarOpportunityDetail,
  mapIndexedOpportunityToPurchaseDetail,
  mapPurchaseItemToRadarDetailItem,
  buildRadarDetailSummary,
  buildOpportunityCaseName,
  resolvePublicIdentityFromPurchaseDetail,
  fetchPncpPurchaseItems,
  fetchPncpPurchaseFiles,
  parseLooseNumber,
  normalizeTextOrNull,
  withTimeout,
  filterPncpFilesBySequencial,
  mapPersistedAttachmentToPncpFileReference,
  resolvePncpFileSequencialDocumento
} from "@/server/services/radar/radar-detail-service";
import {
  buildRadarPncpSearchUrl,
  buildRadarPncpIntegratedSearchUrl,
  buildPncpSearchItemUrl,
  fetchRadarListingPageWithRetry,
  fetchRadarIntegratedSearchPage,
  getRadarRateLimitBackoffMs,
  isRadarRateLimitError
} from "@/server/services/radar/radar-pncp-client";
import {
  downloadPncpFile,
  normalizeDownloadedFile,
  sortPncpFilesForEditalDiscovery,
  inferMimeType,
  isSupportedUploadMimeType
} from "@/server/services/radar/radar-file-download";
import {
  normalizeLooseText,
  parseNumeroControlePncp,
  buildPncpOpportunityUrl,
  extractRadarQueryGroups,
  extractRadarQueryGroupsWithBigrams,
  extractRadarQueryTokens,
  dedupeByControlNumber,
  isActiveRadarOpportunity,
  matchesRadarFilter,
  fetchPncpVisibleTitle,
  pickSessionDate,
  extractPncpReference
} from "@/server/services/radar/radar-search-helpers";
import { semanticSearchRadarOpportunities } from "@/server/services/embeddings/radar-embedding-pipeline";
import { expandSearchQuery } from "@/server/services/radar/radar-query-expansion-service";
import { fetchRadarIndexByControlNumbers } from "@/server/services/radar/radar-item-search";
import {
  sanitizeShortText,
  sanitizeLongText,
  normalizePncpPriceRegistration,
  mapIdentityToRadarPersistence,
  resolvePublicIdentityFromPncpItem,
  mapIndexedOpportunityToRadarCard,
  mapSearchItemToRadarCard
} from "@/server/services/radar/radar-card-mapping";
import type {
  PncpFileReference,
  PncpIntegratedSearchItem,
  PncpIntegratedSearchResponse,
  PncpPurchaseDetail,
  PncpPurchaseItem,
  PncpSearchItem,
  PncpSearchResponse,
  RadarAnalysisPipelineStatus,
  RadarAnalysisStartResult,
  RadarImportResult,
  RadarIndexStatus,
  RadarOpportunity,
  RadarOpportunityDetail,
  RadarOpportunityDetailItem,
  RadarOpportunityDetailSummary,
  RadarOpportunityDocumentLink,
  RadarOpportunityItemReference,
  RadarPrefetchedDocument,
  RadarPrefetchEntry,
  RadarSearchDiagnostics,
  RadarSearchInput,
  RadarSearchResult,
  RadarSearchSource
} from "@/server/services/radar/radar-server-types";

export type {
  RadarAnalysisPipelineStatus,
  RadarAnalysisStartResult,
  RadarImportResult,
  RadarIndexStatus,
  RadarOpportunity,
  RadarOpportunityDetail,
  RadarOpportunityDetailItem,
  RadarOpportunityDetailSummary,
  RadarOpportunityDocumentLink,
  RadarOpportunityItemReference,
  RadarSearchDiagnostics,
  RadarSearchResult,
  RadarSearchSource
} from "@/server/services/radar/radar-server-types";

const radarLogger = logger.child({
  scope: "radar-opportunity-service"
});


const radarSearchCache = new Map<string, { expiresAt: number; result: RadarSearchResult }>();
const radarCityCodeCache = new Map<string, { code: number | null; expiresAt: number }>();
const radarStatsCache = new Map<string, { expiresAt: number; openCount: number; closingSoonCount: number; highValueAgg: { _sum: { valorTotalEstimado: number | null }; _count: { _all: number } } }>();
const radarStatsCacheTtlMs = 60_000; // 60 seconds


const pncpModalityMatchers: Array<{
  tokens: string[];
  modalityIds: number[];
}> = [
  { tokens: ["pregao"], modalityIds: [5, 6] },
  { tokens: ["concorrencia"], modalityIds: [4] },
  { tokens: ["dispensa"], modalityIds: [7, 8] },
  { tokens: ["inexigibilidade"], modalityIds: [9] },
  { tokens: ["leilao"], modalityIds: [10] },
  { tokens: ["concurso"], modalityIds: [3] },
  { tokens: ["dialogo", "competitivo"], modalityIds: [12] },
  { tokens: ["pre", "qualificacao"], modalityIds: [11] },
];

async function fetchSinglePncpPurchase(
  cnpj: string,
  ano: number | string,
  sequencial: number | string
): Promise<PncpSearchItem | null> {
  const url = `https://pncp.gov.br/api/consulta/v1/orgaos/${cnpj}/compras/${ano}/${sequencial}`;
  try {
    const data = await fetchJson<any>(url, {
      provider: "pncp-radar",
      timeoutMs: 8000,
      silentStatusCodes: [404, 301]
    });

    if (!data || !data.numeroControlePNCP) {
      return null;
    }

    return {
      numeroControlePNCP: data.numeroControlePNCP,
      anoCompra: data.anoCompra ?? Number(ano),
      sequencialCompra: data.sequencialCompra ?? Number(sequencial),
      dataAtualizacao: data.dataAtualizacao ?? undefined,
      dataAtualizacaoGlobal: data.dataAtualizacaoGlobal ?? undefined,
      numeroCompra: data.numeroCompra ?? undefined,
      processo: data.processo ?? undefined,
      objetoCompra: data.objetoCompra ?? undefined,
      modalidadeId: data.modalidadeId ?? undefined,
      modalidadeNome: data.modalidadeNome ?? undefined,
      modoDisputaId: data.modoDisputaId ?? undefined,
      modoDisputaNome: data.modoDisputaNome ?? undefined,
      valorTotalEstimado: data.valorTotalEstimado ?? null,
      dataPublicacaoPncp: data.dataPublicacaoPncp ?? undefined,
      dataAberturaProposta: data.dataAberturaProposta ?? undefined,
      dataEncerramentoProposta: data.dataEncerramentoProposta ?? undefined,
      linkSistemaOrigem: data.linkSistemaOrigem ?? null,
      linkProcessoEletronico: data.linkProcessoEletronico ?? null,
      situacaoCompraNome: data.situacaoCompraNome ?? undefined,
      orgaoEntidade: data.orgaoEntidade ? {
        cnpj: data.orgaoEntidade.cnpj ?? undefined,
        razaoSocial: data.orgaoEntidade.razaoSocial ?? undefined
      } : undefined,
      unidadeOrgao: data.unidadeOrgao ? {
        codigoUnidade: data.unidadeOrgao.codigoUnidade ?? undefined,
        codigoIbge: data.unidadeOrgao.codigoIbge ?? undefined,
        ufSigla: data.unidadeOrgao.ufSigla ?? undefined,
        municipioNome: data.unidadeOrgao.municipioNome ?? undefined,
        nomeUnidade: data.unidadeOrgao.nomeUnidade ?? undefined
      } : undefined
    };
  } catch (error) {
    radarLogger.warn("Failed to fetch single PNCP purchase directly.", { cnpj, ano, sequencial, error });
    return null;
  }
}


export async function searchRadarOpportunities(
  input: RadarSearchInput,
  options?: {
    onDiagnostics?: (diagnostics: RadarSearchDiagnostics) => void;
  }
): Promise<RadarSearchResult> {
  pruneRadarSearchCache();

  const hasKeywordQuery = Boolean((input.query ?? "").trim());
  if (hasKeywordQuery) {
    const directRef = extractPncpReference(input.query);
    if (directRef) {
      const directItem = await fetchSinglePncpPurchase(directRef.cnpj, directRef.ano, directRef.sequencial);
      if (directItem) {
        const card = mapSearchItemToRadarCard(directItem);
        options?.onDiagnostics?.({
          source: "pncp-live"
        });

        return {
          items: [card],
          total: 1,
          page: 1,
          pageSize: input.pageSize
        };
      }
    }
  }

  const somenteAbertas = resolveRadarOnlyOpenFlag(input);
  const advancedFilters = resolveRadarAdvancedFilters(input);
  const selectedModalityIds = resolveModalityIdsForRadarSearch(input);
  const requestModalityScopes = resolveRadarRequestModalityScopes(
    selectedModalityIds,
    input,
    somenteAbertas
  );
  const selectedUfScopes = resolveSelectedUfsForRadarSearch(input);
  const ufQueryScopes = selectedUfScopes.length > 0 ? selectedUfScopes : [null];
  const pagesPerScope = resolveRadarPagesPerScope(
    input,
    selectedUfScopes.length,
    somenteAbertas
  );
  const cityIbgeCode = await resolveCityIbgeCodeForRadarSearch(input, selectedUfScopes);
  const hasExplicitModalityFilter = selectedModalityIds.length < defaultModalityIds.length;
  const pncpSearchSupplementEnabled = isRadarPncpSearchSupplementEnabled();
  const pncpSearchSupplementMaxPages = resolveRadarPncpSearchSupplementMaxPages();
  const pncpSearchSupplementPageSize = resolveRadarPncpSearchSupplementPageSize();
  const canUsePncpSearchSupplement =
    pncpSearchSupplementEnabled &&
    pncpSearchSupplementMaxPages > 0 &&
    advancedFilters.idUsuario == null &&
    advancedFilters.codigoModoDisputa == null;

  const cacheKey = JSON.stringify({
    query: (input.query ?? "").trim().toLowerCase(),
    uf: (input.uf ?? "").trim().toUpperCase(),
    ufs: (input.ufs ?? []).map((value) => value.trim().toUpperCase()).sort(),
    city: (input.city ?? "").trim().toLowerCase(),
    modality: (input.modality ?? "").trim().toLowerCase(),
    modalities: (input.modalities ?? [])
      .map((value) => normalizeLooseText(value))
      .sort(),
    requestModalities: requestModalityScopes,
    pagesPerScope,
    somenteAbertas,
    codigoModoDisputa: advancedFilters.codigoModoDisputa,
    cnpj: advancedFilters.cnpj,
    codigoUnidadeAdministrativa: advancedFilters.codigoUnidadeAdministrativa,
    idUsuario: advancedFilters.idUsuario,
    cityIbgeCode,
    pncpSearchSupplementEnabled: canUsePncpSearchSupplement,
    pncpSearchSupplementMaxPages: pncpSearchSupplementMaxPages,
    pncpSearchSupplementPageSize: pncpSearchSupplementPageSize,
    daysBack: input.daysBack,
    page: input.page,
    pageSize: input.pageSize
  });

  const cached = radarSearchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    options?.onDiagnostics?.({
      source: "memory-cache"
    });
    return cached.result;
  }

  const hasIdUsuarioFilter =
    Number.isFinite(Number(input.idUsuario)) && Number(input.idUsuario) > 0;

  const hasUnsupportedAdvancedFiltersForSearch =
    advancedFilters.idUsuario != null || advancedFilters.codigoModoDisputa != null;
  const bypassIndexForKeywordSearch = false;

  const indexStatus = await getRadarIndexStatusCached();
  if (!hasIdUsuarioFilter && indexStatus.totalRows > 0 && !bypassIndexForKeywordSearch) {
    const indexedResult = await searchRadarOpportunitiesFromIndex(input, {
      selectedModalityIds
    });

    // Live supplement for keyword searches: when index results are few,
    // supplement with live PNCP search WITHOUT writing to the index.
    if (hasKeywordQuery && indexedResult.items.length < 20 && pncpSearchSupplementEnabled) {
      try {
        const liveSearch = await fetchRadarSearchSupplement({
          query: input.query,
          somenteAbertas,
          selectedUfs: selectedUfScopes,
          selectedModalityIds: hasExplicitModalityFilter ? selectedModalityIds : [],
          maxPages: 5,
          pageSize: 50
        });

        if (liveSearch.items.length > 0) {
          const liveCards = liveSearch.items
            .filter((item) => matchesRadarScopeFilter(item, input))
            .map(mapSearchItemToRadarCard);
          const existingControls = new Set(indexedResult.items.map((i) => i.numeroControlePncp));
          const newCards = liveCards.filter((c) => !existingControls.has(c.numeroControlePncp));
          if (newCards.length > 0) {
            indexedResult.items = [...indexedResult.items, ...newCards];
            indexedResult.total += newCards.length;
          }
        }
      } catch (error) {
        radarLogger.warn("Live supplement failed for keyword search.", { query: input.query, error });
      }
    }

    radarSearchCache.set(cacheKey, {
      expiresAt: Date.now() + radarSearchCacheTtlMs,
      result: indexedResult
    });

    options?.onDiagnostics?.({
      source: indexStatus.isFresh ? "index-fresh" : "index-stale"
    });
    return indexedResult;
  }

  // Index empty - return empty result. Search is read-only: no live PNCP
  // fallback, no persistent cache, no background sync trigger.
  const emptyResult: RadarSearchResult = {
    items: [],
    total: 0,
    page: input.page,
    pageSize: input.pageSize
  };

  radarSearchCache.set(cacheKey, {
    expiresAt: Date.now() + radarSearchCacheTtlMs,
    result: emptyResult
  });

  options?.onDiagnostics?.({
    source: "index-empty"
  });

  return emptyResult;
}

export async function searchRadarOpportunitiesFromIndex(
  input: RadarSearchInput,
  options: {
    selectedModalityIds: number[];
  }
): Promise<RadarSearchResult> {
  const selectedUfs = resolveSelectedUfsForRadarSearch(input);
  const queryGroups = extractRadarQueryGroups(input.query);
  const normalizedCity = normalizeLooseText(input.city);
  const normalizedModality = normalizeLooseText(input.modality);
  const selectedModalities = (input.modalities ?? [])
    .map((value) => normalizeLooseText(value))
    .filter(Boolean);
  const selectedCnpj = String(input.cnpj ?? "").replace(/\D/g, "");
  const selectedUnit = (input.codigoUnidadeAdministrativa ?? "").trim();
  const selectedDispute = Number(input.codigoModoDisputa);
  const onlyOpen = resolveRadarOnlyOpenFlag(input);
  const hasExplicitModalityFilter =
    Boolean(normalizedModality) || selectedModalities.length > 0;
  const daysBackStart = new Date();
  daysBackStart.setDate(daysBackStart.getDate() - input.daysBack);
  const now = new Date();
  const whereClauses: Prisma.RadarOpportunityIndexWhereInput[] = [];

  // Semantic search: run in parallel with keyword search for better recall.
  // "hidrogeologia" returns 0 keyword matches but has semantically similar
  // opportunities (poço artesiano, aquífero, água subterrânea) — vector search
  // catches these. Falls back gracefully if pgvector is unavailable.
  const semanticPositionByControl: Map<string, number> = new Map();
  const hasKeywordQuery = queryGroups.length > 0;

  // Item search: find opportunities by item description (CATMAT/CATSER)
  let itemSearchControlNumbers: string[] = [];
  if (hasKeywordQuery && input.query) {
    try {
      itemSearchControlNumbers = await searchItemsByKeyword(input.query, 200);
    } catch {
      // Item search unavailable — continue with keyword-only search
    }
  }

  if (hasKeywordQuery && input.query) {
    try {
      const semanticIds = await semanticSearchRadarOpportunities({
        query: input.query,
        uf: selectedUfs.length === 1 ? selectedUfs[0] : undefined,
        modalidadeNormalized: selectedModalities[0] ?? undefined,
        limit: 400
      });
      semanticIds.forEach((id, index) => semanticPositionByControl.set(id, index));
    } catch {
      // pgvector unavailable — continue with keyword-only search.
    }
  }

  const hasSemanticResults = semanticPositionByControl.size > 0;

  // LLM query expansion: only useful when semantic search is available to
  // compensate for the extra AND constraint. Skip otherwise — avoids wasting
  // an LLM call when the result can't use the expanded terms.
  let expandedTerms: string[] = [];
  let usedLLMExpansion = false;
  if (hasKeywordQuery && input.query && hasSemanticResults) {
    const expansion = await expandSearchQuery(input.query);
    if (expansion.expanded.length > 0) {
      expandedTerms = expansion.expanded;
      usedLLMExpansion = expansion.usedLLM;
    }
  }

  if (queryGroups.length > 0) {
    // Get bigrams for enhanced search
    const queryGroupsWithBigrams = extractRadarQueryGroupsWithBigrams(input.query);

    // OR between comma-separated keyword groups; AND within each phrase.
    // Bigrams are NOT required here (only tokens are mandatory, matching the
    // filter behavior in radar-search-helpers.ts). Bigrams are used for
    // scoring/reranking after the query returns results.
    if (!hasSemanticResults) {
      // Keyword-only mode: broad recall — items matching ANY token pass.
      // The strict group-AND is included as an OR option alongside individual
      // tokens, so "engenharia consultoria projetos" finds items with just
      // "engenharia" instead of requiring all 3 tokens.
      const allTokens = [...new Set(queryGroupsWithBigrams.flatMap((g) => g.tokens))];
      const groupMatches = queryGroupsWithBigrams.map((group) => ({
        AND: group.tokens.map((token) => ({
          OR: [
            { queryTextNormalized: { contains: token } },
            { objetoCompra: { contains: token, mode: "insensitive" as const } }
          ]
        }))
      }));
      const singleTokenMatches = allTokens.map((token) => ({
        OR: [
          { queryTextNormalized: { contains: token } },
          { objetoCompra: { contains: token, mode: "insensitive" as const } }
        ]
      }));
      whereClauses.push({
        OR: [...groupMatches, ...singleTokenMatches]
      });
    } else {
      // Semantic available: strict keyword groups. Semantic OR wrapper
      // (below) broadens recall via vector search.
      whereClauses.push({
        OR: queryGroupsWithBigrams.map((group) => ({
          AND: group.tokens.map((token) => ({
            OR: [
              { queryTextNormalized: { contains: token } },
              { objetoCompra: { contains: token, mode: "insensitive" as const } }
            ]
          }))
        }))
      });
    }

    // LLM-expanded terms (optional): when semantic search is available, require
    // expanded terms to match alongside bigrams for tighter relevance.
    // When semantic is unavailable, skip them — they would AND-restrict the
    // keyword-only path and reduce already-limited results.
    if (expandedTerms.length > 0 && hasSemanticResults) {
      whereClauses.push({
        OR: expandedTerms.slice(0, 10).flatMap((term) => [
          { queryTextNormalized: { contains: term } },
          { objetoCompra: { contains: term, mode: "insensitive" as const } }
        ])
      });
    }

    // When semantic results exist, wrap keyword clauses with an OR semantic:
    // (keyword_matches OR semantic_controls) AND other_filters.
    // This preserves keyword precision while adding semantic recall for
    // queries like "hidrogeologia" where keywords miss related items.
    if (hasSemanticResults) {
      const semanticControls = [...semanticPositionByControl.keys()];
      // Find the keyword clauses that were added above (query groups + expanded terms)
      // and wrap them with an OR semantic. Other filters (UF, daysBack, onlyOpen)
      // remain as AND constraints.
      const keywordStartIdx = whereClauses.findIndex(c => 
        c !== null && typeof c === 'object' && 'OR' in c && Array.isArray((c as any).OR)
      );
      if (keywordStartIdx >= 0) {
        const keywordClauses = whereClauses.splice(keywordStartIdx);
        whereClauses.push({
          OR: [
            { AND: keywordClauses },
            { numeroControlePncp: { in: semanticControls } }
          ]
        });
      }
    }
  }

  if (usedLLMExpansion) {
    radarLogger.debug("LLM query expansion applied", {
      query: input.query,
      expandedTerms
    });
  }

  // Filtro upstream por segmentos de CNAE do perfil.
  // Quando o usuário tem perfil cadastrado, filtra por segmentos compatíveis
  // com os CNAEs (principal + secundários) ao invés de depender só de keywords.
  // Combina em OR com keywords de query explícita para não restringir demais.
  if (input.cnaeSegments && input.cnaeSegments.length > 0) {
    const segmentsClause = {
      segments: { hasSome: input.cnaeSegments }
    };
    if (queryGroups.length > 0) {
      // Envolve os filtros de keyword existentes em OR com segments
      const keywordIdx = whereClauses.findIndex(
        (c) =>
          c !== null &&
          typeof c === "object" &&
          ("OR" in c || "AND" in c)
      );
      if (keywordIdx >= 0) {
        const keywordClauses = whereClauses.splice(keywordIdx);
        whereClauses.push({
          OR: [...keywordClauses, segmentsClause]
        });
      } else {
        whereClauses.push(segmentsClause);
      }
    } else {
      whereClauses.push(segmentsClause);
    }
  }

  // Resolve 200km radius IBGE codes when a city filter is active.
  // Try the single known UF first; if multiple UFs are selected, try each in turn.
  const ufCandidates =
    selectedUfs.length === 1
      ? [selectedUfs[0]]
      : selectedUfs.length === 0 && input.uf
        ? [input.uf.trim().toUpperCase()]
        : selectedUfs;
  const cityCoords = normalizedCity
    ? ufCandidates.reduce<{ lat: number; lng: number } | null>(
        (found, uf) =>
          found ??
          resolveMunicipalityCoordinates({ uf, city: input.city, codigoIbge: null }),
        null
      )
    : null;
  const nearbyIbgeCodes = cityCoords ? findMunicipalitiesWithinRadiusKm(cityCoords, 150) : null;

  // When radius is active the IBGE codes already encode the geo restriction —
  // adding a separate UF clause would incorrectly exclude cross-UF neighbours.
  if (!nearbyIbgeCodes) {
    if (selectedUfs.length > 0) {
      whereClauses.push({
        uf: {
          in: selectedUfs
        }
      });
    } else if (input.uf) {
      whereClauses.push({
        uf: input.uf.trim().toUpperCase()
      });
    }
  }

  // City filter: use radius search when city is specified
  if (normalizedCity && input.uf) {
    // Try to find nearby cities within 150km radius
    const uf = input.uf.trim().toUpperCase();
    const cityCoords = resolveMunicipalityCoordinates({
      uf,
      city: input.city,
      codigoIbge: null
    });
    
    if (cityCoords) {
      const nearbyCityNames = findCityNamesWithinRadiusKm(cityCoords, 150, uf);
      
      if (nearbyCityNames.length > 0) {
        // Use the list of nearby cities
        whereClauses.push({
          cityNormalized: {
            in: nearbyCityNames
          }
        });
      } else {
        // Fallback to simple contains
        whereClauses.push({
          cityNormalized: {
            contains: normalizedCity
          }
        });
      }
    } else {
      // Coordinates not found, use simple contains
      whereClauses.push({
        cityNormalized: {
          contains: normalizedCity
        }
      });
    }
  } else if (normalizedCity) {
    // City without UF - simple contains
    whereClauses.push({
      cityNormalized: {
        contains: normalizedCity
      }
    });
  }

  // Modality filter DISABLED for now
  // Most state portal opportunities have modalidadeId: null
  // and modalidadeNormalized has inconsistent casing, causing filter to exclude valid results
  // TODO: Fix modality normalization and re-enable filter
  // if (hasExplicitModalityFilter && options.selectedModalityIds.length > 0) {
  //   whereClauses.push({
  //     modalidadeId: { in: options.selectedModalityIds }
  //   });
  // }

  if (selectedCnpj.length === 14) {
    whereClauses.push({
      cnpj: selectedCnpj
    });
  }

  if (selectedUnit) {
    whereClauses.push({
      codigoUnidadeAdministrativa: selectedUnit
    });
  }

  if (Number.isFinite(selectedDispute) && selectedDispute >= 1 && selectedDispute <= 6) {
    whereClauses.push({
      modoDisputaId: Math.trunc(selectedDispute)
    });
  }

  if (input.daysBack > 0) {
    // Simple date filter: only require publication date within range
    // (matches the map's approach - much more permissive)
    whereClauses.push({
      dataPublicacaoPncp: {
        gte: daysBackStart
      }
    });
  }

  // Require UF to be set (matches map behavior)
  whereClauses.push({
    uf: { not: null }
  });

  // onlyOpen filter: exclude licitações with encerramento definitively past
  if (onlyOpen) {
    whereClauses.push({
      OR: [
        { dataEncerramentoProposta: { gte: now } },
        { dataEncerramentoProposta: null }
      ]
    });
  }

  // Closing soon filter: dataEncerramentoProposta <= now + 48h AND > now
  if (input.closingSoon) {
    const closingSoonUpper = new Date(now.getTime() + 48 * 60 * 60 * 1000);
    whereClauses.push({
      AND: [
        { dataEncerramentoProposta: { gte: now } },
        { dataEncerramentoProposta: { lte: closingSoonUpper } }
      ]
    });
  }

  const where: Prisma.RadarOpportunityIndexWhereInput =
    whereClauses.length > 0
      ? {
          AND: whereClauses
        }
      : {};

  const takeOriginal = Math.max(1, input.pageSize);
  const skip = Math.max(0, (input.page - 1) * takeOriginal);
  const statsNow = new Date();
  const closingSoonUpper = new Date(statsNow.getTime() + 48 * 60 * 60 * 1000);

  // When semantic results exist, fetch more candidates to allow reranking to surface
  // the most relevant results across the full semantic ordering before pagination.
  const take = hasSemanticResults
    ? Math.min(takeOriginal * 4, 400)
    : takeOriginal;

  // Stats cache: reuse openCount/closingSoonCount/highValueAgg across requests with same WHERE
  const statsCacheKey = `stats:${simpleHash(JSON.stringify(where))}`;
  const cachedStats = radarStatsCache.get(statsCacheKey);
  const useCachedStats = cachedStats && cachedStats.expiresAt > Date.now();

  const [total, rows, openCount, closingSoonCount, highValueAgg] = await Promise.all([
    prisma.radarOpportunityIndex.count({ where }),
    prisma.radarOpportunityIndex.findMany({
      where,
      orderBy: hasSemanticResults
        ? { dataPublicacaoPncp: "desc" }
        : [
            // Priorizar os que têm valor de referência (não-NULL) primeiro
            { valorTotalEstimado: { sort: "desc", nulls: "last" } },
            { dataPublicacaoPncp: "desc" },
            { dataAberturaProposta: "asc" },
            { createdAt: "desc" }
          ],
      skip: hasSemanticResults ? 0 : skip,
      take
    }),
    useCachedStats
      ? Promise.resolve(cachedStats!.openCount)
      : prisma.radarOpportunityIndex.count({
          where: {
            AND: [
              where,
              {
                OR: [
                  { dataEncerramentoProposta: { gt: statsNow } },
                  { dataEncerramentoProposta: null }
                ]
              }
            ]
          }
        }),
    useCachedStats
      ? Promise.resolve(cachedStats!.closingSoonCount)
      : prisma.radarOpportunityIndex.count({
          where: {
            AND: [
              where,
              { dataEncerramentoProposta: { gt: statsNow, lt: closingSoonUpper } }
            ]
          }
        }),
    useCachedStats
      ? Promise.resolve(cachedStats!.highValueAgg)
      : prisma.radarOpportunityIndex.aggregate({
          where: { AND: [where, { valorTotalEstimado: { not: null } }] },
          _sum: { valorTotalEstimado: true },
          _count: { _all: true }
        })
  ]);

  // Update stats cache
  if (!useCachedStats) {
    radarStatsCache.set(statsCacheKey, {
      expiresAt: Date.now() + radarStatsCacheTtlMs,
      openCount,
      closingSoonCount,
      highValueAgg
    });
  }

  // Rerank: semantic results first (ordered by cosine similarity), then by date.
  // All sources (PNCP, portals, DOU) merged equally by publication date.
  const finalRows = hasSemanticResults
    ? [...rows]
        .sort((a, b) => {
          const posA = semanticPositionByControl.get(a.numeroControlePncp) ?? Infinity;
          const posB = semanticPositionByControl.get(b.numeroControlePncp) ?? Infinity;
          if (posA !== posB) return posA - posB;
          const dateA = a.dataPublicacaoPncp?.getTime() ?? 0;
          const dateB = b.dataPublicacaoPncp?.getTime() ?? 0;
          return dateB - dateA;
        })
        .slice(skip, skip + takeOriginal)
    : rows;

  return {
    items: finalRows.map((item) => mapIndexedOpportunityToRadarCard(item)),
    total,
    page: input.page,
    pageSize: input.pageSize,
    stats: {
      openCount,
      closingSoonCount,
      highValueCount: highValueAgg._count._all,
      totalEstimatedValue: highValueAgg._sum.valorTotalEstimado ?? 0,
      prioritizeCount: 0,
      avgDecisionConfidence: 0,
      highConfidenceCount: 0,
      actionDistribution: { PRIORIZAR: 0, ANALISAR: 0, MONITORAR: 0 }
    },
    queryExpansion:
      expandedTerms.length > 0
        ? { originalQuery: input.query ?? null, expandedTerms, usedLLM: usedLLMExpansion }
        : null
  };
}

function simpleHash(str: string): string {
  return crypto.createHash("sha256").update(str).digest("hex").slice(0, 12);
}

function pruneRadarSearchCache() {
  const now = Date.now();

  for (const [key, entry] of radarSearchCache.entries()) {
    if (entry.expiresAt <= now) {
      radarSearchCache.delete(key);
    }
  }

  if (radarSearchCache.size <= radarSearchCacheMaxEntries) {
    return;
  }

  const overflow = radarSearchCache.size - radarSearchCacheMaxEntries;
  const keysToDrop = [...radarSearchCache.keys()].slice(0, overflow);

  for (const key of keysToDrop) {
    radarSearchCache.delete(key);
  }
}

function buildRadarPersistentScope(
  input: RadarSearchInput,
  requestModalityScopes: Array<number | null>,
  options: {
    pagesPerScope: number;
    cityIbgeCode: number | null;
    somenteAbertas: boolean;
    codigoModoDisputa: number | null;
    cnpj: string | null;
    codigoUnidadeAdministrativa: string | null;
    idUsuario: number | null;
  }
) {
  const ufScope = buildScopeToken(
    input.ufs?.length ? input.ufs : input.uf ? [input.uf] : [],
    (value) => value.trim().toUpperCase()
  );
  const modalityScope = buildScopeToken(
    requestModalityScopes.map((value) => (typeof value === "number" ? String(value) : "_ALL_")),
    (value) => value.trim()
  );
  const scopeKind = options.somenteAbertas ? "OPEN" : "PUBLISHED";

  return {
    ufScope,
    modalityScope,
    daysBack: input.daysBack,
    cacheKey:
      `${radarPersistentCacheVersion}|Q:${(input.query ?? "").trim().toLowerCase() || "ALL"}` +
      `|UF:${ufScope}|MOD:${modalityScope}|DAYS:${input.daysBack}` +
      `|DEPTH:${options.pagesPerScope}|CITY:${options.cityIbgeCode ?? "ALL"}` +
      `|KIND:${scopeKind}|DISPUTE:${options.codigoModoDisputa ?? "ALL"}` +
      `|CNPJ:${options.cnpj ?? "ALL"}|UNIT:${options.codigoUnidadeAdministrativa ?? "ALL"}` +
      `|USER:${options.idUsuario ?? "ALL"}`
  };
}

function buildScopeToken(values: string[], normalizer: (value: string) => string) {
  const normalized = [...new Set(values.map(normalizer).filter(Boolean))].sort();
  if (normalized.length === 0) {
    return "_ALL_";
  }

  return normalized.join(",");
}

function resolveModalityIdsForRadarSearch(input: Pick<RadarSearchInput, "modality" | "modalities">) {
  const selectedModalities = [
    ...(input.modalities ?? []),
    ...(input.modality ? [input.modality] : [])
  ]
    .map((value) => normalizeLooseText(value).trim())
    .filter(Boolean);

  if (selectedModalities.length === 0) {
    return [...defaultModalityIds];
  }

  const resolved = new Set<number>();

  for (const selected of selectedModalities) {
    for (const matcher of pncpModalityMatchers) {
      const matches = matcher.tokens.some((token) => selected.includes(token));
      if (!matches) {
        continue;
      }

      for (const modalityId of matcher.modalityIds) {
        resolved.add(modalityId);
      }
    }
  }

  if (resolved.size === 0) {
    return [...defaultModalityIds];
  }

  return [...resolved].sort((left, right) => left - right);
}

export function resolveModalityIdsFromText(text: string | null | undefined): number[] {
  if (!text?.trim()) {
    return [];
  }
  const normalized = normalizeLooseText(text);
  for (const matcher of pncpModalityMatchers) {
    if (matcher.tokens.some((token) => normalized.includes(token))) {
      return [...matcher.modalityIds];
    }
  }
  return [];
}

function resolveRadarOnlyOpenFlag(input: RadarSearchInput) {
  // Default: only open (encerramento futuro). Só mostra encerradas se explicitamente false.
  return input.somenteAbertas !== false;
}

function resolveRadarRequestModalityScopes(
  selectedModalityIds: number[],
  input: RadarSearchInput,
  somenteAbertas: boolean
) {
  const hasExplicitModalityFilter =
    Boolean((input.modality ?? "").trim()) ||
    Boolean(input.modalities?.some((value) => value.trim().length > 0));

  // Trade-off: returning [null] (all modalities) when only somenteAbertas is set
  // without an explicit modality filter broadens the result set. This matches
  // user intent ("show me everything that's open") but may return more results
  // than a filtered search. Downstream code maps null to "_ALL_".
  if (somenteAbertas && !hasExplicitModalityFilter) {
    return [null];
  }

  return selectedModalityIds.map((value) => value);
}

function resolveRadarAdvancedFilters(input: RadarSearchInput) {
  const rawCnpj = String(input.cnpj ?? "").replace(/\D/g, "");
  const rawUnit = (input.codigoUnidadeAdministrativa ?? "").trim();
  const rawUserId = Number(input.idUsuario);
  const rawDispute = Number(input.codigoModoDisputa);

  return {
    codigoModoDisputa:
      Number.isFinite(rawDispute) && rawDispute >= 1 && rawDispute <= 6
        ? Math.trunc(rawDispute)
        : null,
    cnpj: rawCnpj.length === 14 ? rawCnpj : null,
    codigoUnidadeAdministrativa: rawUnit.length > 0 ? rawUnit : null,
    idUsuario:
      Number.isFinite(rawUserId) && rawUserId > 0 ? Math.trunc(rawUserId) : null
  };
}

function resolveSelectedUfsForRadarSearch(input: RadarSearchInput) {
  const candidateUfs = input.ufs?.length ? input.ufs : input.uf ? [input.uf] : [];
  const normalized = [...new Set(candidateUfs.map((value) => value.trim().toUpperCase()))].filter(
    (value) => /^[A-Z]{2}$/.test(value)
  );

  return normalized;
}

async function resolveCityIbgeCodeForRadarSearch(
  input: RadarSearchInput,
  selectedUfs: string[]
) {
  const normalizedCity = normalizeLooseText(input.city);
  if (!normalizedCity) return null;

  const selectedUf =
    selectedUfs.length === 1
      ? selectedUfs[0]
      : selectedUfs.length === 0 && input.uf
        ? input.uf.trim().toUpperCase()
        : null;

  if (!selectedUf || !/^[A-Z]{2}$/.test(selectedUf)) return null;

  return resolveCityIbgeCode(selectedUf, input.city ?? "");
}

function resolveRadarPagesPerScope(
  input: RadarSearchInput,
  selectedUfCount: number,
  somenteAbertas: boolean
) {
  const hasKeyword = Boolean((input.query ?? "").trim());
  const hasCity = Boolean((input.city ?? "").trim());
  const hasModalityFilter =
    Boolean((input.modality ?? "").trim()) ||
    Boolean(input.modalities?.some((value) => value.trim().length > 0));
  const hasAdvancedFilter =
    Boolean((input.cnpj ?? "").trim()) ||
    Boolean((input.codigoUnidadeAdministrativa ?? "").trim()) ||
    Number.isFinite(Number(input.idUsuario)) ||
    Number.isFinite(Number(input.codigoModoDisputa));

  if (somenteAbertas) {
    if (hasKeyword || hasCity) {
      return radarPagesPerScopeOpenWithKeyword;
    }

    if (selectedUfCount > 0 || hasModalityFilter || hasAdvancedFilter) {
      return radarPagesPerScopeOpenFocused;
    }

    return radarPagesPerScopeOpenDefault;
  }

  if (selectedUfCount > radarMaxUfScopesWithExpandedPages) {
    return radarPagesPerScopePublishedDefault;
  }

  if (hasKeyword || hasCity) {
    return radarPagesPerScopePublishedWithKeyword;
  }

  if (selectedUfCount > 0 || hasModalityFilter || hasAdvancedFilter) {
    return radarPagesPerScopePublishedFocused;
  }

  return radarPagesPerScopePublishedDefault;
}

async function fetchRadarSearchSupplement(input: {
  query?: string;
  somenteAbertas: boolean;
  selectedUfs: string[];
  selectedModalityIds: number[];
  maxPages: number;
  pageSize: number;
}) {
  if (input.maxPages < 1) {
    return {
      items: [] as PncpSearchItem[],
      successfulRequests: 0
    };
  }

  const pageRequests = Array.from(
    {
      length: input.maxPages
    },
    (_, index) => index + 1
  );
  let successfulRequests = 0;

  // OTIMIZAÇÃO: Buscar páginas em paralelo com limite de concorrência
  // Em vez de buscar sequencialmente (1 por vez), buscar 5 em paralelo
  // Isso reduz o tempo de ~50s para ~10s para 10 páginas
  const CONCURRENCY_LIMIT = 5;
  const responses: PncpIntegratedSearchResponse[] = [];

  // Processar páginas em batches de CONCURRENCY_LIMIT
  for (let i = 0; i < pageRequests.length; i += CONCURRENCY_LIMIT) {
    if (i > 0) {
      await delay(1500);
    }
    const batch = pageRequests.slice(i, i + CONCURRENCY_LIMIT);
    
    const batchResults = await Promise.allSettled(
      batch.map((page) =>
        fetchRadarIntegratedSearchPage({
          query: input.query,
          somenteAbertas: input.somenteAbertas,
          selectedUfs: input.selectedUfs,
          selectedModalityIds: input.selectedModalityIds,
          page,
          pageSize: input.pageSize
        })
      )
    );

    for (const result of batchResults) {
      if (result.status === "fulfilled") {
        successfulRequests += 1;
        responses.push(result.value);
      } else {
        radarLogger.warn("PNCP integrated search page failed.", {
          somenteAbertas: input.somenteAbertas,
          selectedUfs: input.selectedUfs,
          selectedModalityIds: input.selectedModalityIds,
          pageSize: input.pageSize,
          error: result.reason
        });
        responses.push({ items: [] });
      }
    }
  }

  const mappedItems = responses.flatMap((response) =>
    (response.items ?? [])
      .map(mapPncpIntegratedSearchItemToRadarSearchItem)
      .filter((item): item is PncpSearchItem => item != null)
  );

  const shouldFallbackToPublishedSearch =
    input.somenteAbertas &&
    Boolean((input.query ?? "").trim()) &&
    mappedItems.length === 0;

  if (shouldFallbackToPublishedSearch) {
    radarLogger.info("PNCP integrated open search returned zero items. Falling back to published search.", {
      selectedUfs: input.selectedUfs,
      selectedModalityIds: input.selectedModalityIds,
      maxPages: input.maxPages,
      pageSize: input.pageSize
    });

    let publishedSuccessfulRequests = 0;
    const publishedResponses: PncpIntegratedSearchResponse[] = [];

    // OTIMIZAÇÃO: Buscar páginas publicadas em paralelo também
    for (let i = 0; i < pageRequests.length; i += CONCURRENCY_LIMIT) {
      if (i > 0) {
      await delay(1500);
    }
    const batch = pageRequests.slice(i, i + CONCURRENCY_LIMIT);
    
    const batchResults = await Promise.allSettled(
      batch.map((page) =>
        fetchRadarIntegratedSearchPage({
          query: input.query,
          somenteAbertas: false,
            selectedUfs: input.selectedUfs,
            selectedModalityIds: input.selectedModalityIds,
            page,
            pageSize: input.pageSize
          })
        )
      );

      for (const result of batchResults) {
        if (result.status === "fulfilled") {
          publishedSuccessfulRequests += 1;
          publishedResponses.push(result.value);
        } else {
          radarLogger.warn("PNCP integrated published fallback page failed.", {
            selectedUfs: input.selectedUfs,
            selectedModalityIds: input.selectedModalityIds,
            pageSize: input.pageSize,
            error: result.reason
          });
          publishedResponses.push({ items: [] });
        }
      }
    }

    const publishedItems = publishedResponses.flatMap((response) =>
      (response.items ?? [])
        .map(mapPncpIntegratedSearchItemToRadarSearchItem)
        .filter((item): item is PncpSearchItem => item != null)
    );

    return {
      items: dedupeByControlNumber(publishedItems),
      successfulRequests: successfulRequests + publishedSuccessfulRequests
    };
  }

  return {
    items: dedupeByControlNumber(mappedItems),
    successfulRequests
  };
}

function mapPncpIntegratedSearchItemToRadarSearchItem(
  item: PncpIntegratedSearchItem
): PncpSearchItem | null {
  const controlNumber = String(item.numero_controle_pncp ?? "").trim();

  if (!controlNumber) {
    return null;
  }

  const parsedControl = parseNumeroControlePncp(controlNumber);
  const anoCompra =
    parseIntegerLike(item.ano) ??
    (parsedControl ? parsedControl.ano : null) ??
    new Date().getFullYear();
  const sequencialCompra =
    parseIntegerLike(item.numero_sequencial) ??
    (parsedControl ? parsedControl.sequencial : null) ??
    0;

  return {
    numeroControlePNCP: controlNumber,
    anoCompra,
    sequencialCompra,
    dataAtualizacao: sanitizeShortText(item.data_atualizacao_pncp ?? null, 64) ?? undefined,
    dataAtualizacaoGlobal: sanitizeShortText(item.data_atualizacao_pncp ?? null, 64) ?? undefined,
    numeroCompra: sanitizeShortText(
      item.numero == null ? null : String(item.numero),
      60
    ) ?? undefined,
    objetoCompra: sanitizeLongText(item.description ?? null, 6000) ?? undefined,
    modalidadeId: parseIntegerLike(item.modalidade_licitacao_id) ?? undefined,
    modalidadeNome: sanitizeShortText(item.modalidade_licitacao_nome ?? null, 120) ?? undefined,
    valorTotalEstimado: parseNumberLike(item.valor_global),
    dataPublicacaoPncp: sanitizeShortText(item.data_publicacao_pncp ?? null, 64) ?? undefined,
    dataAberturaProposta: sanitizeShortText(item.data_inicio_vigencia ?? item.data_publicacao_pncp ?? null, 64) ?? undefined,
    dataEncerramentoProposta: sanitizeShortText(item.data_fim_vigencia ?? null, 64) ?? undefined,
    linkSistemaOrigem: buildPncpSearchItemUrl(item.item_url),
    linkProcessoEletronico: buildPncpSearchItemUrl(item.item_url),
    situacaoCompraNome: sanitizeShortText(item.situacao_nome ?? null, 120) ?? undefined,
    orgaoEntidade: {
      cnpj: sanitizeShortText(item.orgao_cnpj ?? null, 24) ?? undefined,
      razaoSocial: sanitizeShortText(item.orgao_nome ?? null, 240) ?? undefined
    },
    unidadeOrgao: {
      codigoUnidade:
        sanitizeShortText(
          item.unidade_codigo == null ? null : String(item.unidade_codigo),
          40
        ) ?? undefined,
      codigoIbge:
        sanitizeShortText(
          item.municipio_id == null ? null : String(item.municipio_id),
          32
        ) ?? undefined,
      ufSigla: sanitizeShortText(item.uf ?? null, 2)?.toUpperCase() ?? undefined,
      municipioNome: sanitizeShortText(item.municipio_nome ?? null, 180) ?? undefined,
      nomeUnidade: sanitizeShortText(item.unidade_nome ?? null, 240) ?? undefined
    }
  };
}
function parseIntegerLike(value: string | number | null | undefined) {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      return null;
    }

    return Math.trunc(value);
  }

  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.trim();
  if (!normalized) {
    return null;
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) {
    return null;
  }

  return Math.trunc(parsed);
}

function parseNumberLike(value: string | number | null | undefined) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }

  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.trim();
  if (!normalized) {
    return null;
  }

  const parsed = Number(normalized.replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(parsed)) {
    return null;
  }

  return parsed;
}


function matchesRadarScopeFilter(item: PncpSearchItem, input: RadarSearchInput) {
  const normalizedModality = normalizeLooseText(item.modalidadeNome);
  const selectedUfs = new Set((input.ufs ?? []).map((value) => value.trim().toUpperCase()));
  const selectedModalities = (input.modalities ?? []).map((value) => normalizeLooseText(value));
  const uf = (item.unidadeOrgao?.ufSigla ?? "").toUpperCase();
  const selectedCnpj = String(input.cnpj ?? "").replace(/\D/g, "");
  const itemCnpj = String(item.orgaoEntidade?.cnpj ?? "").replace(/\D/g, "");
  const selectedUnit = (input.codigoUnidadeAdministrativa ?? "").trim();
  const itemUnit = (item.unidadeOrgao?.codigoUnidade ?? "").trim();
  const selectedDispute = Number(input.codigoModoDisputa);

  if (selectedUfs.size > 0) {
    if (!selectedUfs.has(uf)) {
      return false;
    }
  } else if (input.uf && uf !== input.uf.toUpperCase()) {
    return false;
  }

  if (selectedModalities.length > 0) {
    const matchesAnyModality = selectedModalities.some(
      (value) => value.length > 0 && normalizedModality.includes(value)
    );

    if (!matchesAnyModality) {
      return false;
    }
  } else if (input.modality && !normalizedModality.includes(normalizeLooseText(input.modality))) {
    return false;
  }

  if (selectedCnpj.length > 0 && itemCnpj !== selectedCnpj) {
    return false;
  }

  if (selectedUnit.length > 0 && itemUnit !== selectedUnit) {
    return false;
  }

  if (
    Number.isFinite(selectedDispute) &&
    selectedDispute >= 1 &&
    selectedDispute <= 6 &&
    item.modoDisputaId !== selectedDispute
  ) {
    return false;
  }

  return true;
}
