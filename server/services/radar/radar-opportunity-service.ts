import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { lookup } from "node:dns/promises";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile
} from "node:fs/promises";
import { isIP } from "node:net";
import os from "node:os";
import path from "node:path";
import { path7za } from "7zip-bin";
import {
  OpportunityConfidence,
  OpportunityItemDataQuality,
  OpportunityProcessingStage,
  OpportunitySource,
  PortalEnrichmentStatus,
  Prisma
} from "@prisma/client";

import { prisma } from "@/server/db";
import {
  extractRadarAnalysisDocumentBundle,
  extractRadarAnalysisRunId,
  extractRadarJobId,
  hasCompleteRadarAiLabReport,
  hasNonEmptyRecord,
  resolveRadarAnalysisReportSource,
  type RadarAnalysisReportSource
} from "@/lib/radar-analysis";
import { normalizeSafeExternalUrl } from "@/lib/security/url";
import { parseReportSnapshot, readAiInsightFromSnapshot } from "@/lib/report-snapshot";
import { stripHtmlToText } from "@/lib/text";
import { normalizeOpportunityObject } from "@/lib/opportunity-object";
import {
  resolvePublicBiddingIdentity,
  type PublicBiddingIdentity
} from "@/src/lib/bidding/resolve-public-bidding-identity";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";
import {
  fetchJson,
  isHttpProviderError,
  type HttpProviderError
} from "@/server/providers/shared/http-client";
import {
  isTerminalRadarOpportunityStatus,
  terminalRadarOpportunityStatusTokens
} from "@/server/services/radar/radar-opportunity-status-service";
import {
  normalizeAgencyName,
  normalizeCnpj,
  normalizeModalityName,
  normalizeSearchText
} from "@/server/services/radar/opportunity-normalization";
import { saveNormalizedOpportunityItems } from "@/server/services/radar/opportunity-item-normalization";
import {
  createAnalysis,
  ingestDocumentFromBuffer,
  refreshReport,
  rerunAnalysis
} from "@/server/services/analysis-service";
import { analyzePncpDirectly, getOrProvisionAiLabKey } from "@/server/services/ai/ai-lab-client";
import { serverEnv } from "@/server/config/env";
import {
  detectDocumentFormat,
  isKnownPublicEditalPageUrl
} from "@/server/services/analysis/document-source-gate";
import {
  choosePrimaryPncpAttachment,
  persistPncpAttachments,
  readPncpAttachmentCollection,
  sanitizePncpAttachmentFileName,
  updatePncpAttachmentDownloadState,
  type PncpAttachmentCollection,
  type PncpPersistedAttachment
} from "@/server/services/radar/pncp-attachments-store";
import { createUserNotification } from "@/server/services/notifications/user-notification-service";
import { generateRadarEmbeddingsBatch } from "@/server/services/embeddings/radar-embedding-pipeline";
import {
  findMunicipalitiesWithinRadiusKm,
  resolveMunicipalityCoordinates
} from "@/lib/municipality-coordinates";

const radarLogger = logger.child({
  scope: "radar-opportunity-service"
});

const radarAnalysisStartInFlight = new Map<string, Promise<RadarAnalysisStartResult>>();

const defaultModalityIds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
const maxDocumentsToDownload = 20;
const maxExtractedFilesPerArchive = 40;
const maxRemoteDownloadBytes = 12 * 1024 * 1024;
const maxExtractedArchiveBytes = 18 * 1024 * 1024;
const maxExtractedFileBytes = 8 * 1024 * 1024;
const remoteDownloadTimeoutMs = 12_000;
const archiveExtractionTimeoutMs = 25_000;
const radarAnalysisProcessingFreshWindowMs = 30 * 60 * 1000;
const radarPageFetchSize = 50;
const radarRetryPageSize = 20;
const radarPagesPerScopeOpenDefault = 3;
const radarPagesPerScopeOpenFocused = 6;
const radarPagesPerScopeOpenWithKeyword = 8;
const radarPagesPerScopePublishedDefault = 2;
const radarPagesPerScopePublishedFocused = 4;
const radarPagesPerScopePublishedWithKeyword = 6;
const radarMaxUfScopesWithExpandedPages = 3;
const radarRequestBatchSize = 3;
const radarRequestTimeoutMs = 8_000;
const radarRateLimitRetryAttempts = 2;
const radarRateLimitBackoffMs = 1_500;
const radarRateLimitBackoffMaxMs = 6_000;
const radarSearchCacheTtlMs = 180_000;
const radarPersistentCacheOpenTtlMs = 1000 * 60 * 20;
const radarPersistentCachePublishedTtlMs = 1000 * 60 * 60 * 24;
const radarPersistentCacheVersion = "v6";
const radarPrefetchCacheTtlMs = 1000 * 60 * 60 * 6;
const radarPrefetchCacheMaxEntries = 80;
const radarPrefetchMaxDocuments = 4;
const radarImportMaxDocumentsWhenPrefetched = 6;
const radarIndexSyncStateKey = "pncp-opportunities-open";
const radarIndexSyncPageSize = 50;
const radarIndexSyncMaxPagesDefault = 400;
const radarIndexSyncBatchSizeDefault = 4;
const radarIndexFreshnessMsDefault = 1000 * 60 * 45;
const radarOpenLookaheadDaysDefault = 365;
const radarPncpSearchSupplementEnabledDefault = true;
const radarPncpSearchSupplementMaxPagesDefault = 2;
const radarPncpSearchSupplementPageSizeDefault = 50;
const radarDetailMaxItemResultsLookups = 6;
const radarDetailItemResultsBatchSize = 4;
const radarDetailItemsTimeoutMs = 3_500;
const radarDetailFilesTimeoutMs = 3_500;
const radarDetailItemResultsTimeoutMs = 2_000;
const radarDetailCacheTtlMs = 1000 * 60 * 4;
const radarItemResultsCacheTtlMs = 1000 * 60 * 30;
const radarSearchCache = new Map<string, { expiresAt: number; result: RadarSearchResult }>();
const radarSearchCacheMaxEntries = 120;
const radarDetailCache = new Map<string, { expiresAt: number; result: RadarOpportunityDetail }>();
const radarDetailCacheMaxEntries = 120;
const radarItemResultsCache = new Map<
  string,
  { expiresAt: number; results: PncpPurchaseItemResult[] }
>();
const radarItemResultsCacheMaxEntries = 400;
const radarPrefetchCache = new Map<string, { expiresAt: number; value: RadarPrefetchEntry }>();
const radarPrefetchInflight = new Map<string, Promise<RadarPrefetchEntry | null>>();
const trustedResolvedHostCache = new Map<string, { allowed: boolean; expiresAt: number }>();
const trustedResolvedHostCacheTtlMs = 5 * 60 * 1000;
const radarCityCodeCache = new Map<string, { code: number | null; expiresAt: number }>();
const radarCityCodeCacheTtlMs = 1000 * 60 * 60 * 24;
let lastRadarPersistentCachePruneAt = 0;
let radarIndexSyncPromise: Promise<void> | null = null;
let lastRadarIndexStatusCacheAt = 0;
let lastRadarIndexSyncTriggerAt = 0;
let lastRadarIndexStatusCache:
  | {
      totalRows: number;
      lastSuccessAt: Date | null;
      hasSuccessfulSync: boolean;
      isFresh: boolean;
    }
  | null = null;

function delay(ms: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function getRadarRateLimitBackoffMs(error: HttpProviderError, attempt: number) {
  const retryAfterMs = error.retryAfterMs ?? 0;
  const exponentialBackoffMs = radarRateLimitBackoffMs * 2 ** Math.max(0, attempt - 1);
  return Math.min(
    radarRateLimitBackoffMaxMs,
    Math.max(retryAfterMs, exponentialBackoffMs)
  );
}

function isRadarRateLimitError(error: unknown): error is HttpProviderError {
  return isHttpProviderError(error) && error.status === 429;
}

const pncpModalityMatchers: Array<{
  tokens: string[];
  modalityIds: number[];
}> = [
  {
    tokens: ["pregao"],
    modalityIds: [6, 7]
  },
  {
    tokens: ["concorrencia"],
    modalityIds: [4, 5]
  },
  {
    tokens: ["dispensa"],
    modalityIds: [8]
  },
  {
    tokens: ["inexigibilidade"],
    modalityIds: [9]
  },
  {
    tokens: ["leilao"],
    modalityIds: [1, 13]
  },
  {
    tokens: ["concurso"],
    modalityIds: [3]
  },
  {
    tokens: ["dialogo competitivo"],
    modalityIds: [2]
  },
  {
    tokens: ["credenciamento"],
    modalityIds: [12]
  },
  {
    tokens: ["manifestacao de interesse", "manifestacao interesse"],
    modalityIds: [10]
  },
  {
    tokens: ["pre qualificacao", "prequalificacao"],
    modalityIds: [11]
  }
];

type RadarSearchInput = {
  query?: string;
  uf?: string;
  ufs?: string[];
  city?: string;
  modality?: string;
  modalities?: string[];
  codigoModoDisputa?: number;
  cnpj?: string;
  codigoUnidadeAdministrativa?: string;
  idUsuario?: number;
  somenteAbertas?: boolean;
  daysBack: number;
  page: number;
  pageSize: number;
};

type PncpSearchResponse = {
  data?: PncpSearchItem[];
  totalRegistros?: number;
  totalPaginas?: number;
};

type PncpIntegratedSearchResponse = {
  items?: PncpIntegratedSearchItem[];
  total?: number;
};

type PncpIntegratedSearchItem = {
  numero_controle_pncp?: string;
  ano?: string | number;
  numero_sequencial?: string | number;
  numero?: string | number | null;
  description?: string | null;
  modalidade_licitacao_id?: string | number | null;
  modalidade_licitacao_nome?: string | null;
  valor_global?: string | number | null;
  data_publicacao_pncp?: string | null;
  data_atualizacao_pncp?: string | null;
  data_inicio_vigencia?: string | null;
  data_fim_vigencia?: string | null;
  item_url?: string | null;
  situacao_nome?: string | null;
  orgao_cnpj?: string | null;
  orgao_nome?: string | null;
  unidade_codigo?: string | number | null;
  unidade_nome?: string | null;
  municipio_id?: string | number | null;
  municipio_nome?: string | null;
  uf?: string | null;
};

type PncpSearchItem = {
  numeroControlePNCP: string;
  anoCompra: number;
  sequencialCompra: number;
  dataAtualizacao?: string;
  dataAtualizacaoGlobal?: string;
  numeroCompra?: string;
  processo?: string;
  objetoCompra?: string;
  modalidadeId?: number;
  modalidadeNome?: string;
  modoDisputaId?: number;
  modoDisputaNome?: string;
  valorTotalEstimado?: number | null;
  dataPublicacaoPncp?: string;
  dataAberturaProposta?: string;
  dataEncerramentoProposta?: string;
  linkSistemaOrigem?: string | null;
  linkProcessoEletronico?: string | null;
  situacaoCompraNome?: string;
  orgaoEntidade?: {
    cnpj?: string;
    razaoSocial?: string;
  };
  unidadeOrgao?: {
    codigoUnidade?: string;
    codigoIbge?: string | number;
    ufSigla?: string;
    municipioNome?: string;
    nomeUnidade?: string;
  };
};

type PncpPurchaseDetail = {
  numeroControlePNCP: string;
  anoCompra: number;
  sequencialCompra: number;
  numeroCompra?: string;
  processo?: string;
  objetoCompra?: string;
  modalidadeId?: number;
  modoDisputaNome?: string;
  modalidadeNome?: string;
  valorTotalEstimado?: number | null;
  dataPublicacaoPncp?: string;
  dataAberturaProposta?: string;
  dataEncerramentoProposta?: string;
  situacaoCompraNome?: string;
  linkSistemaOrigem?: string | null;
  linkProcessoEletronico?: string | null;
  registroPreco?: boolean | string | null;
  tipoInstrumentoConvocatorioNome?: string | null;
  tipoInstrumentoConvocatorioCodigo?: string | number | null;
  orgaoEntidade?: {
    cnpj?: string;
    razaoSocial?: string;
  };
  unidadeOrgao?: {
    ufSigla?: string;
    municipioNome?: string;
    nomeUnidade?: string;
  };
};

type PncpPurchaseItem = {
  numeroItem?: number | string | null;
  descricao?: string | null;
  informacaoComplementar?: string | null;
  quantidade?: number | string | null;
  unidadeMedida?: string | null;
  valorUnitarioEstimado?: number | string | null;
  valorTotal?: number | string | null;
  criterioJulgamentoNome?: string | null;
  situacaoCompraItem?: string | null;
  temResultado?: boolean | null;
};

type PncpPurchaseItemResult = {
  niFornecedor?: string | null;
  nomeRazaoSocialFornecedor?: string | null;
  valorUnitarioHomologado?: number | string | null;
  valorTotalHomologado?: number | string | null;
  quantidadeHomologada?: number | string | null;
  dataResultado?: string | null;
};

type PncpFileReference = {
  url: string;
  titulo?: string;
  tipoDocumentoNome?: string;
  tipoDocumentoId?: number;
  sequencialDocumento?: number;
};

type PncpFieldProvenance = {
  value: unknown;
  source: "pncp" | "edital" | "inferred";
};

type RadarPrefetchedDocument = {
  sourceFile: PncpFileReference;
  fileName: string;
  contentType: string | null;
  buffer: Buffer;
};

type RadarPrefetchEntry = {
  numeroControlePncp: string;
  detail: PncpPurchaseDetail;
  files: PncpFileReference[];
  documents: RadarPrefetchedDocument[];
  warnings: string[];
  prefetchedAt: number;
};

export type RadarOpportunity = {
  numeroControlePncp: string;
  source: OpportunitySource;
  confidence: OpportunityConfidence;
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
  distanceFromReferenceKm?: number | null;
  profileFitScore?: number | null;
  profileFitTier?: "HIGH" | "MEDIUM" | "LOW" | null;
  profileFitReasons?: string[] | null;
  modality: string | null;
  objectRaw: string | null;
  objectClean: string;
  objectSummary: string;
  objectCategory: string | null;
  objectSubtype: string | null;
  objectRemovedPrefix: string | null;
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
  portalStatus: PortalEnrichmentStatus;
  portalSourceName: string | null;
  portalSourceUrl: string | null;
  portalRawMetadata: Prisma.JsonValue | null;
  portalEnrichedAt: string | null;
  enrichmentCandidate: Prisma.JsonValue | null;
  enrichmentError: string | null;
  normalizedItemCount: number;
  normalizedItemsEstimatedTotalValue: number | null;
  normalizedItemsQuality: OpportunityItemDataQuality | null;
  processingStage: OpportunityProcessingStage;
  lastProcessedAt: string | null;
  processUrl: string | null;
  analysisStatus?: RadarAnalysisPipelineStatus;
  analysisId?: string | null;
};

export type RadarOpportunityItemReference = {
  resultCount: number;
  suppliersCount: number;
  averageUnitValue: number | null;
  minimumUnitValue: number | null;
  maximumUnitValue: number | null;
  latestResultAt: string | null;
};

export type RadarOpportunityDetailItem = {
  itemNumber: number | null;
  description: string;
  additionalInfo: string | null;
  quantity: number | null;
  unit: string | null;
  estimatedUnitValue: number | null;
  estimatedTotalValue: number | null;
  judgmentCriteria: string | null;
  status: string | null;
  hasPublishedResult: boolean;
  reference: RadarOpportunityItemReference | null;
  requirementFlags?: Prisma.JsonValue | null;
  itemDataQuality?: OpportunityItemDataQuality | null;
};

export type RadarOpportunityDetailSummary = {
  itemsCount: number;
  totalEstimatedItemsValue: number | null;
  itemsWithPublishedResult: number;
  averageReferenceUnitValue: number | null;
  itemDataQuality: OpportunityItemDataQuality | null;
};

export type RadarOpportunityDocumentLink = {
  title: string;
  type: string | null;
  url: string;
  sequencialArquivo?: number;
  isPrimary?: boolean;
  downloadStatus?: string;
  storageKey?: string | null;
};

export type RadarOpportunityDetail = RadarOpportunity & {
  items: RadarOpportunityDetailItem[];
  portalItems: RadarOpportunityDetailItem[];
  summary: RadarOpportunityDetailSummary;
  portalItemSummary: RadarOpportunityDetailSummary;
  documents: RadarOpportunityDocumentLink[];
  warnings: string[];
};

export type RadarSearchResult = {
  items: RadarOpportunity[];
  total: number;
  page: number;
  pageSize: number;
};

export type RadarImportResult = {
  analysisId: string;
  importedFiles: number;
  warnings: string[];
  pncpUrl: string;
  asyncProcessing: boolean;
};

export type RadarAnalysisPipelineStatus = "NOT_ANALYZED" | "PROCESSING" | "ANALYZED";

export type RadarAnalysisStartResult = {
  editalId: string;
  analysisId: string | null;
  status: RadarAnalysisPipelineStatus;
  message: string;
};

export type RadarIndexStatus = {
  totalRows: number;
  lastSuccessAt: string | null;
  hasSuccessfulSync: boolean;
  isFresh: boolean;
  syncInFlight: boolean;
};

export type RadarSearchSource =
  | "memory-cache"
  | "index-fresh"
  | "index-stale"
  | "pncp-live"
  | "pncp-hybrid"
  | "pncp-search-live"
  | "pncp-stale-cache";

export type RadarSearchDiagnostics = {
  source: RadarSearchSource;
};

export async function searchRadarOpportunities(
  input: RadarSearchInput,
  options?: {
    onDiagnostics?: (diagnostics: RadarSearchDiagnostics) => void;
  }
): Promise<RadarSearchResult> {
  pruneRadarSearchCache();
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
  const indexStatus = await getRadarIndexStatusCached();
  if (!hasIdUsuarioFilter && indexStatus.totalRows > 0) {
    const indexedResult = await searchRadarOpportunitiesFromIndex(input, {
      selectedModalityIds
    });

    radarSearchCache.set(cacheKey, {
      expiresAt: Date.now() + radarSearchCacheTtlMs,
      result: indexedResult
    });

    if (!indexStatus.isFresh) {
      void triggerRadarIndexSyncInBackground("stale-index-search");

      options?.onDiagnostics?.({
        source: "index-stale"
      });
      return indexedResult;
    } else {
      options?.onDiagnostics?.({
        source: "index-fresh"
      });
      return indexedResult;
    }
  }

  void triggerRadarIndexSyncInBackground("index-not-ready-search");

  try {
    await pruneRadarPersistentCacheIfNeeded();
  } catch (error) {
    radarLogger.warn("Radar persistent cache prune failed.", { error });
  }
  const persistentScope = buildRadarPersistentScope(input, requestModalityScopes, {
    pagesPerScope,
    cityIbgeCode,
    somenteAbertas,
    codigoModoDisputa: advancedFilters.codigoModoDisputa,
    cnpj: advancedFilters.cnpj,
    codigoUnidadeAdministrativa: advancedFilters.codigoUnidadeAdministrativa,
    idUsuario: advancedFilters.idUsuario
  });
  let scopedItems: PncpSearchItem[] = [];
  let source: RadarSearchSource = "pncp-live";

  try {
    scopedItems = await readRadarPersistentCache(persistentScope.cacheKey, {
      maxAgeMs: somenteAbertas ? radarPersistentCacheOpenTtlMs : undefined
    });
  } catch (error) {
    radarLogger.warn("Radar persistent cache read failed.", {
      cacheKey: persistentScope.cacheKey,
      error
    });
  }

  if (scopedItems.length === 0) {
    const now = new Date();
    const startDate = new Date(now);
    startDate.setDate(startDate.getDate() - input.daysBack);
    const endDate = new Date(now);
    if (somenteAbertas) {
      endDate.setDate(endDate.getDate() + resolveRadarOpenLookaheadDays());
    }
    const formattedStartDate = formatPncpDate(startDate);
    const formattedEndDate = formatPncpDate(endDate);
    let successfulRequests = 0;
    let rateLimitedRequests = 0;
    const pncpSearchSupplementPromise = canUsePncpSearchSupplement
      ? fetchRadarSearchSupplement({
          query: input.query,
          somenteAbertas,
          selectedUfs: selectedUfScopes,
          selectedModalityIds: hasExplicitModalityFilter ? selectedModalityIds : [],
          maxPages: Math.min(pncpSearchSupplementMaxPages, pagesPerScope),
          pageSize: pncpSearchSupplementPageSize
        }).catch((error) => {
          radarLogger.warn("PNCP integrated search supplement failed.", {
            somenteAbertas,
            selectedUfs: selectedUfScopes,
            selectedModalityIds: hasExplicitModalityFilter ? selectedModalityIds : [],
            error
          });

          return {
            items: [] as PncpSearchItem[],
            successfulRequests: 0
          };
        })
      : Promise.resolve({
          items: [] as PncpSearchItem[],
          successfulRequests: 0
        });

    const pageRequests = ufQueryScopes.flatMap((selectedUf) =>
      requestModalityScopes.flatMap((modalityId) =>
        Array.from({ length: pagesPerScope }, (_, index) => ({
          uf: selectedUf,
          modalityId,
          page: index + 1,
          cityIbgeCode
        }))
      )
    );

    const responses: PncpSearchResponse[] = [];
    for (let index = 0; index < pageRequests.length; index += radarRequestBatchSize) {
      const batch = pageRequests.slice(index, index + radarRequestBatchSize);
      const batchResponses = await Promise.all(
        batch.map(({ uf, modalityId, page, cityIbgeCode: requestCityIbgeCode }) =>
          fetchRadarListingPageWithRetry({
            somenteAbertas,
            uf,
            modalityId,
            startDate: formattedStartDate,
            endDate: formattedEndDate,
            page,
            pageSize: radarPageFetchSize,
            cityIbgeCode: requestCityIbgeCode,
            codigoModoDisputa: advancedFilters.codigoModoDisputa,
            cnpj: advancedFilters.cnpj,
            codigoUnidadeAdministrativa: advancedFilters.codigoUnidadeAdministrativa,
            idUsuario: advancedFilters.idUsuario
          })
            .then((response) => {
              successfulRequests += 1;
              return response;
            })
            .catch((error) => {
              if (isRadarRateLimitError(error)) {
                rateLimitedRequests += 1;
              }
              radarLogger.warn("PNCP radar request failed for scope page.", {
                somenteAbertas,
                uf,
                modalityId,
                page,
                cityIbgeCode: requestCityIbgeCode,
                error
              });
              return { data: [] } satisfies PncpSearchResponse;
            })
        )
      );

      responses.push(...batchResponses);
    }

    const merged = responses.flatMap((response) => response.data ?? []);
    const consultaDeduped = dedupeByControlNumber(merged);
    const pncpSearchSupplement = await pncpSearchSupplementPromise;
    const mergedDeduped = dedupeByControlNumber([
      ...consultaDeduped,
      ...pncpSearchSupplement.items
    ]);
    const supplementContributions = Math.max(0, mergedDeduped.length - consultaDeduped.length);

    if (supplementContributions > 0) {
      source = consultaDeduped.length > 0 ? "pncp-hybrid" : "pncp-search-live";
    }

    scopedItems = mergedDeduped.filter((item) => matchesRadarScopeFilter(item, input));

    if (scopedItems.length === 0 && successfulRequests === 0 && rateLimitedRequests > 0) {
      try {
        const staleItems = await readRadarPersistentCache(persistentScope.cacheKey, {
          allowExpired: true
        });

        if (staleItems.length > 0) {
          scopedItems = staleItems.filter((item) => matchesRadarScopeFilter(item, input));
          source = "pncp-stale-cache";
          radarLogger.warn("Using stale radar cache due PNCP rate limiting.", {
            cacheKey: persistentScope.cacheKey,
            itemCount: scopedItems.length,
            rateLimitedRequests
          });
        }
      } catch (error) {
        radarLogger.warn("Radar stale cache fallback after rate limit failed.", {
          cacheKey: persistentScope.cacheKey,
          error
        });
      }
    }

    if (successfulRequests > 0 || pncpSearchSupplement.successfulRequests > 0) {
      try {
        await writeRadarPersistentCache({
          ...persistentScope,
          items: scopedItems,
          onlyOpen: somenteAbertas
        });
      } catch (error) {
        radarLogger.warn("Radar persistent cache write failed.", {
          cacheKey: persistentScope.cacheKey,
          error
        });
      }
    } else {
      try {
        const staleItems = await readRadarPersistentCache(persistentScope.cacheKey, {
          allowExpired: true
        });

        if (staleItems.length > 0) {
          scopedItems = staleItems.filter((item) => matchesRadarScopeFilter(item, input));
          source = "pncp-stale-cache";
          radarLogger.warn("Using stale radar cache due PNCP request failures.", {
            cacheKey: persistentScope.cacheKey,
            itemCount: scopedItems.length
          });
        } else {
          throw new AppError({
            message:
              "Falha temporaria ao consultar o PNCP oficial. Tente novamente em instantes.",
            code: "RADAR_PNCP_UNAVAILABLE",
            statusCode: 503,
            exposeMessage: true
          });
        }
      } catch (error) {
        if (error instanceof AppError) {
          throw error;
        }
        radarLogger.warn("Radar stale cache fallback failed.", {
          cacheKey: persistentScope.cacheKey,
          error
        });
        const isRateLimited = rateLimitedRequests > 0;
        throw new AppError({
          message: isRateLimited
            ? "PNCP oficial temporariamente limitou a consulta. Tente novamente em instantes."
            : "Falha temporaria ao consultar o PNCP oficial. Tente novamente em instantes.",
          code: isRateLimited ? "RADAR_PNCP_RATE_LIMITED" : "RADAR_PNCP_UNAVAILABLE",
          statusCode: 503,
          exposeMessage: true,
          details: isRateLimited
            ? {
                rateLimitedRequests
              }
            : undefined
        });
      }
    }
  }

  const filtered = scopedItems.filter(
    (item) =>
      matchesRadarFilter(item, input) &&
      isActiveRadarOpportunity(item, {
        onlyOpen: somenteAbertas
      })
  );
  const sorted = filtered.sort((left, right) => {
    const leftDate = new Date(left.dataPublicacaoPncp ?? 0).getTime();
    const rightDate = new Date(right.dataPublicacaoPncp ?? 0).getTime();
    return rightDate - leftDate;
  });

  const offset = (input.page - 1) * input.pageSize;
  const pageItems = sorted.slice(offset, offset + input.pageSize);

  const result = {
    items: pageItems.map(mapSearchItemToRadarCard),
    total: sorted.length,
    page: input.page,
    pageSize: input.pageSize
  };

  try {
    await upsertRadarOpportunityIndexBatch(scopedItems, {
      sourceKind: somenteAbertas ? "proposta-open" : "publicacao",
      capturedAt: new Date()
    });
  } catch (error) {
    radarLogger.warn("Failed to hydrate local radar index from scoped fetch.", { error });
  }

  radarSearchCache.set(cacheKey, {
    expiresAt: Date.now() + radarSearchCacheTtlMs,
    result
  });

  options?.onDiagnostics?.({
    source
  });

  return result;
}

export async function getRadarOpportunityIndexStatus(): Promise<RadarIndexStatus> {
  const status = await getRadarIndexStatusCached({
    bypassCache: true
  });

  return {
    totalRows: status.totalRows,
    lastSuccessAt: status.lastSuccessAt ? status.lastSuccessAt.toISOString() : null,
    hasSuccessfulSync: status.hasSuccessfulSync,
    isFresh: status.isFresh,
    syncInFlight: Boolean(radarIndexSyncPromise)
  };
}

export async function syncRadarOpportunityIndex(options?: {
  reason?: string;
  maxPages?: number;
  force?: boolean;
  incremental?: boolean;
}) {
  if (radarIndexSyncPromise) {
    return radarIndexSyncPromise;
  }

  const shouldForce = options?.force === true;
  const isIncremental = options?.incremental === true;
  if (!shouldForce && !isIncremental) {
    const status = await getRadarIndexStatusCached();
    if (status.totalRows > 0 && status.lastSuccessAt && status.isFresh) {
      return;
    }
  }

  const syncPromise = runRadarOpportunityIndexSync(options ?? {}).finally(() => {
    radarIndexSyncPromise = null;
    lastRadarIndexStatusCache = null;
    lastRadarIndexStatusCacheAt = 0;
  });
  radarIndexSyncPromise = syncPromise;

  return syncPromise;
}

function triggerRadarIndexSyncInBackground(reason: string) {
  const now = Date.now();
  const minIntervalMs = 1000 * 60 * 2;

  if (radarIndexSyncPromise) {
    return;
  }

  if (now - lastRadarIndexSyncTriggerAt < minIntervalMs) {
    return;
  }

  lastRadarIndexSyncTriggerAt = now;
  void syncRadarOpportunityIndex({
    reason
  }).catch((error) => {
    radarLogger.warn("Radar index background sync failed.", { reason, error });
  });
}

async function runRadarOpportunityIndexSync(options: { reason?: string; maxPages?: number; incremental?: boolean }) {
  const isIncremental = options.incremental === true;
  const startedAt = new Date();
  const startedAtIso = startedAt.toISOString();
  // Incremental default: 5 pages (250 most recent items). Full sync default: env or 400.
  const syncMaxPages = resolveRadarIndexSyncMaxPages(options.maxPages ?? (isIncremental ? 5 : undefined));
  const syncBatchSize = resolveRadarIndexSyncBatchSize();
  const endDateReference = new Date(startedAt);
  endDateReference.setDate(endDateReference.getDate() + resolveRadarOpenLookaheadDays());
  const endDate = formatPncpDate(endDateReference);
  const sourceKind = "proposta-open";
  let successfulPages = 0;
  let failedPages = 0;
  let totalItems = 0;
  let totalPages = 1;
  let startPage = 1;

  await prisma.radarSyncState.upsert({
    where: {
      key: radarIndexSyncStateKey
    },
    update: {
      status: "RUNNING",
      message: `Sincronizacao iniciada (${options.reason ?? "manual"}).`,
      lastAttemptAt: startedAt
    },
    create: {
      key: radarIndexSyncStateKey,
      status: "RUNNING",
      message: `Sincronizacao iniciada (${options.reason ?? "manual"}).`,
      lastAttemptAt: startedAt
    }
  });

  const fetchPage = async (page: number) => {
    return fetchRadarListingPageWithRetry({
      somenteAbertas: true,
      uf: null,
      modalityId: null,
      cityIbgeCode: null,
      startDate: endDate,
      endDate,
      page,
      pageSize: radarIndexSyncPageSize,
      codigoModoDisputa: null,
      cnpj: null,
      codigoUnidadeAdministrativa: null,
      idUsuario: null
    });
  };

  try {
    const firstPage = await fetchPage(1);
    const firstData = firstPage.data ?? [];
    const firstTotalPages = Number(firstPage.totalPaginas);
    totalPages =
      Number.isFinite(firstTotalPages) && firstTotalPages > 0
        ? Math.trunc(firstTotalPages)
        : 1;
    startPage = Math.max(1, totalPages - syncMaxPages + 1);

    if (startPage === 1) {
      await upsertRadarOpportunityIndexBatch(firstData, {
        sourceKind,
        capturedAt: startedAt
      });

      successfulPages += 1;
      totalItems += firstData.length;
    }
  } catch (error) {
    failedPages += 1;
    await prisma.radarSyncState.upsert({
      where: {
        key: radarIndexSyncStateKey
      },
      update: {
        status: "ERROR",
        message: "Falha ao sincronizar pagina inicial do indice.",
        lastErrorAt: new Date(),
        lastAttemptAt: startedAt
      },
      create: {
        key: radarIndexSyncStateKey,
        status: "ERROR",
        message: "Falha ao sincronizar pagina inicial do indice.",
        lastErrorAt: new Date(),
        lastAttemptAt: startedAt
      }
    });

    throw error;
  }

  const firstPageInLoop = startPage === 1 ? 2 : startPage;
  for (let page = firstPageInLoop; page <= totalPages; page += syncBatchSize) {
    const batch = Array.from(
      { length: Math.min(syncBatchSize, totalPages - page + 1) },
      (_, index) => page + index
    );

    const responses = await Promise.all(
      batch.map((currentPage) =>
        fetchPage(currentPage)
          .then((response) => ({
            page: currentPage,
            response
          }))
          .catch((error) => {
            radarLogger.warn("Radar index sync page failed.", {
              page: currentPage,
              error
            });

            return {
              page: currentPage,
              response: null as PncpSearchResponse | null
            };
          })
      )
    );

    for (const { page: currentPage, response } of responses) {
      if (!response) {
        failedPages += 1;
        continue;
      }

      const data = response.data ?? [];
      try {
        await upsertRadarOpportunityIndexBatch(data, {
          sourceKind,
          capturedAt: startedAt
        });
        successfulPages += 1;
        totalItems += data.length;
      } catch (error) {
        failedPages += 1;
        radarLogger.warn("Radar index sync upsert failed.", {
          page: currentPage,
          error
        });
      }
    }
  }

  const completedAt = new Date();
  const fullyCompleted = !isIncremental && failedPages === 0 && successfulPages > 0 && totalPages <= syncMaxPages;
  const hasSuccessfulSync = successfulPages > 0;
  const syncStatus = failedPages === 0 ? "READY" : "PARTIAL";

  // Full sync: remove stale records from this source captured before this run.
  // Incremental sync: skip cleanup — stale records are handled by the next full sync.
  if (fullyCompleted) {
    await prisma.radarOpportunityIndex.deleteMany({
      where: {
        sourceKind,
        sourceCapturedAt: { lt: startedAt }
      }
    });
  }

  // Count once at end of sync to keep RadarIndexMeta fresh — avoids COUNT(*) on every status check.
  const finalCount = await prisma.radarOpportunityIndex.count();
  const syncMessage =
    `${isIncremental ? "Incremental" : "Sincronizacao"} concluida.` +
    ` paginasOK=${successfulPages} paginasErro=${failedPages}` +
    ` totalItens=${totalItems} inicio=${startedAtIso} faixa=${startPage}-${totalPages}`;

  await prisma.$transaction([
    prisma.radarSyncState.upsert({
      where: { key: radarIndexSyncStateKey },
      update: {
        status: syncStatus,
        message: syncMessage,
        lastIncrementalSyncAt: completedAt,
        lastFullSyncAt: fullyCompleted ? completedAt : undefined,
        lastSuccessAt: hasSuccessfulSync ? completedAt : undefined,
        lastAttemptAt: startedAt
      },
      create: {
        key: radarIndexSyncStateKey,
        status: syncStatus,
        message: syncMessage,
        lastIncrementalSyncAt: completedAt,
        lastFullSyncAt: fullyCompleted ? completedAt : null,
        lastSuccessAt: hasSuccessfulSync ? completedAt : null,
        lastAttemptAt: startedAt
      }
    }),
    prisma.radarIndexMeta.upsert({
      where: { id: "singleton" },
      update: { totalRows: finalCount },
      create: { id: "singleton", totalRows: finalCount }
    })
  ]);
}

async function searchRadarOpportunitiesFromIndex(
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

  if (queryGroups.length > 0) {
    // OR between comma-separated keyword groups; AND within each phrase.
    whereClauses.push({
      OR: queryGroups.map((groupTokens) => ({
        AND: groupTokens.map((token) => ({
          queryTextNormalized: { contains: token }
        }))
      }))
    });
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

  if (nearbyIbgeCodes && nearbyIbgeCodes.length > 0) {
    whereClauses.push({ codigoIbge: { in: nearbyIbgeCodes } });
  } else if (normalizedCity) {
    // Fallback when coordinates cannot be resolved: exact city name match.
    whereClauses.push({
      cityNormalized: {
        contains: normalizedCity
      }
    });
  }

  if (hasExplicitModalityFilter && options.selectedModalityIds.length > 0) {
    whereClauses.push({
      modalidadeId: {
        in: options.selectedModalityIds
      }
    });
  }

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

  whereClauses.push({
    OR: [
      {
        dataPublicacaoPncp: {
          gte: daysBackStart
        }
      },
      {
        dataAberturaProposta: {
          gte: daysBackStart
        }
      },
      {
        dataEncerramentoProposta: {
          gte: daysBackStart
        }
      }
    ]
  });

  if (onlyOpen) {
    for (const token of terminalRadarOpportunityStatusTokens) {
      whereClauses.push({
        NOT: {
          situacaoNormalized: {
            contains: token
          }
        }
      });
    }

    whereClauses.push({
      OR: [
        {
          dataEncerramentoProposta: {
            gte: now
          }
        },
        {
          AND: [
            {
              dataEncerramentoProposta: null
            },
            {
              dataAberturaProposta: {
                gte: now
              }
            }
          ]
        },
        {
          AND: [
            {
              dataEncerramentoProposta: null
            },
            {
              dataAberturaProposta: null
            }
          ]
        }
      ]
    });
  }

  const where: Prisma.RadarOpportunityIndexWhereInput =
    whereClauses.length > 0
      ? {
          AND: whereClauses
        }
      : {};

  const skip = Math.max(0, (input.page - 1) * input.pageSize);
  const take = Math.max(1, input.pageSize);
  const [total, rows] = await prisma.$transaction([
    prisma.radarOpportunityIndex.count({
      where
    }),
    prisma.radarOpportunityIndex.findMany({
      where,
      orderBy: [
        {
          dataPublicacaoPncp: "desc"
        },
        {
          dataAberturaProposta: "asc"
        },
        {
          createdAt: "desc"
        }
      ],
      skip,
      take
    })
  ]);

  return {
    items: rows.map((item) => mapIndexedOpportunityToRadarCard(item)),
    total,
    page: input.page,
    pageSize: input.pageSize
  };
}

async function upsertRadarOpportunityIndexBatch(
  items: PncpSearchItem[],
  options: {
    sourceKind: string;
    capturedAt: Date;
  }
) {
  const deduped = dedupeByControlNumber(items);
  if (deduped.length === 0) {
    return;
  }

  const chunkSize = 40;

  for (let index = 0; index < deduped.length; index += chunkSize) {
    const chunk = deduped.slice(index, index + chunkSize);
    await prisma.$transaction(
      chunk.map((item) => {
        const mapped = mapPncpItemToRadarIndexRecord(item, options);
        const updateData: Record<string, unknown> = { ...mapped.data };
        delete updateData.portalStatus;
        delete updateData.portalSourceName;
        delete updateData.portalSourceUrl;
        delete updateData.portalRawMetadata;
        delete updateData.portalEnrichedAt;
        delete updateData.enrichmentCandidate;
        delete updateData.enrichmentError;
        delete updateData.processingStage;
        delete updateData.lastProcessedAt;
        delete updateData.enrichmentAttemptCount;
        delete updateData.nextEnrichmentAttemptAt;
        delete updateData.lastEnrichmentDurationMs;
        return prisma.radarOpportunityIndex.upsert({
          where: {
            numeroControlePncp: mapped.numeroControlePncp
          },
          update: updateData as Prisma.RadarOpportunityIndexUpdateInput,
          create: {
            numeroControlePncp: mapped.numeroControlePncp,
            ...mapped.data
          }
        });
      })
    );

    void generateRadarEmbeddingsBatch(
      chunk.map((item) => ({
        numeroControlePncp: item.numeroControlePNCP.trim(),
        objetoCompra: item.objetoCompra ?? null,
        agency: item.orgaoEntidade?.razaoSocial ?? item.unidadeOrgao?.nomeUnidade ?? null,
        modalidadeNome: item.modalidadeNome ?? null,
        uf: item.unidadeOrgao?.ufSigla ?? null
      }))
    ).catch(() => undefined);
  }
}

function mapPncpItemToRadarIndexRecord(
  item: PncpSearchItem,
  options: {
    sourceKind: string;
    capturedAt: Date;
  }
) {
  const numeroControlePncp = item.numeroControlePNCP.trim();
  const agency = sanitizeShortText(
    item.orgaoEntidade?.razaoSocial ?? item.unidadeOrgao?.nomeUnidade ?? null,
    260
  );
  const city = sanitizeShortText(item.unidadeOrgao?.municipioNome ?? null, 160);
  const uf = sanitizeShortText(item.unidadeOrgao?.ufSigla?.toUpperCase() ?? null, 2);
  const modalidadeNome = sanitizeShortText(item.modalidadeNome ?? null, 120);
  const situacaoCompraNome = sanitizeShortText(item.situacaoCompraNome ?? null, 120);
  const cnpjDigits = normalizeCnpj(String(item.orgaoEntidade?.cnpj ?? ""));
  const codigoUnidade = sanitizeShortText(item.unidadeOrgao?.codigoUnidade ?? null, 40);
  const publicIdentity = resolvePublicIdentityFromPncpItem(item);
  const publicIdentityData = mapIdentityToRadarPersistence(publicIdentity);
  const queryText = [
    item.numeroControlePNCP,
    item.numeroCompra,
    item.processo,
    item.objetoCompra,
    agency,
    city,
    uf,
    modalidadeNome
  ]
    .filter(Boolean)
    .join(" ");

  return {
    numeroControlePncp,
    data: {
      anoCompra: Number.isFinite(item.anoCompra) ? item.anoCompra : null,
      sequencialCompra: Number.isFinite(item.sequencialCompra) ? item.sequencialCompra : null,
      procurementNumber: sanitizeShortText(item.numeroCompra ?? null, 120),
      ...publicIdentityData,
      pncpEstimatedValue:
        typeof item.valorTotalEstimado === "number" && Number.isFinite(item.valorTotalEstimado)
          ? item.valorTotalEstimado
          : null,
      pncpProposalStartAt: parsePncpDateTime(item.dataAberturaProposta),
      pncpProposalEndAt: parsePncpDateTime(item.dataEncerramentoProposta),
      pncpDisputeMode: sanitizeShortText(item.modoDisputaNome ?? null, 80),
      pncpPriceRegistration: null,
      processo: sanitizeShortText(item.processo ?? null, 120),
      source: "PNCP" as const,
      confidence: "HIGH" as const,
      sourceUrl: buildPncpOpportunityUrl(numeroControlePncp),
      sourceRawText: sanitizeLongText(item.objetoCompra ?? null, 5000),
      externalProcessNumber: sanitizeShortText(item.processo ?? item.numeroCompra ?? null, 120),
      externalPortalName: "PNCP",
      editalAvailable: true,
      possibleDuplicateOf: null,
      duplicateCandidate: false,
      duplicateReason: null,
      duplicateScore: null,
      portalStatus: "PENDING" as const,
      portalSourceName: null,
      portalSourceUrl: null,
      portalRawMetadata: Prisma.JsonNull,
      portalEnrichedAt: null,
      enrichmentCandidate: Prisma.JsonNull,
      enrichmentError: null,
      processingStage: "BASIC" as const,
      lastProcessedAt: options.capturedAt,
      enrichmentAttemptCount: 0,
      nextEnrichmentAttemptAt: null,
      lastEnrichmentDurationMs: null,
      objetoCompra: sanitizeLongText(item.objetoCompra ?? null, 5000),
      queryTextNormalized: normalizeLooseText(queryText),
      agency,
      agencyNormalized: normalizeAgencyName(agency),
      cnpj: cnpjDigits,
      uf,
      city,
      cityNormalized: normalizeLooseText(city),
      codigoIbge: sanitizeShortText(String(item.unidadeOrgao?.codigoIbge ?? "") || null, 12),
      codigoUnidadeAdministrativa: codigoUnidade,
      modalidadeNome,
      modalidadeNormalized: normalizeModalityName(modalidadeNome),
      modalidadeId:
        typeof item.modalidadeId === "number" && Number.isFinite(item.modalidadeId)
          ? Math.trunc(item.modalidadeId)
          : null,
      modoDisputaNome: sanitizeShortText(item.modoDisputaNome ?? null, 80),
      modoDisputaId:
        typeof item.modoDisputaId === "number" && Number.isFinite(item.modoDisputaId)
          ? Math.trunc(item.modoDisputaId)
          : null,
      situacaoCompraNome,
      situacaoNormalized: normalizeLooseText(situacaoCompraNome),
      valorTotalEstimado:
        typeof item.valorTotalEstimado === "number" && Number.isFinite(item.valorTotalEstimado)
          ? item.valorTotalEstimado
          : null,
      dataPublicacaoPncp: parsePncpDateTime(item.dataPublicacaoPncp),
      dataAberturaProposta: parsePncpDateTime(item.dataAberturaProposta),
      dataEncerramentoProposta: parsePncpDateTime(item.dataEncerramentoProposta),
      linkSistemaOrigem: sanitizeShortText(item.linkSistemaOrigem ?? null, 1000),
      linkProcessoEletronico: sanitizeShortText(item.linkProcessoEletronico ?? null, 1000),
      sourceKind: options.sourceKind,
      sourceUpdatedAt: parsePncpDateTime(item.dataAtualizacaoGlobal ?? item.dataAtualizacao),
      sourceCapturedAt: options.capturedAt
    }
  };
}

async function getRadarIndexStatusCached(options?: { bypassCache?: boolean }): Promise<{
  totalRows: number;
  lastSuccessAt: Date | null;
  hasSuccessfulSync: boolean;
  isFresh: boolean;
}> {
  const now = Date.now();
  const statusCacheTtlMs = 20_000;

  if (
    !options?.bypassCache &&
    lastRadarIndexStatusCache &&
    now - lastRadarIndexStatusCacheAt <= statusCacheTtlMs
  ) {
    return lastRadarIndexStatusCache;
  }

  // Use RadarIndexMeta singleton instead of COUNT(*) — avoids full table scan every 20s.
  const [meta, syncState] = await prisma.$transaction([
    prisma.radarIndexMeta.findUnique({ where: { id: "singleton" }, select: { totalRows: true } }),
    prisma.radarSyncState.findUnique({
      where: { key: radarIndexSyncStateKey },
      select: { lastSuccessAt: true, lastFullSyncAt: true, lastIncrementalSyncAt: true }
    })
  ]);
  let totalRows = meta?.totalRows ?? 0;
  // First-time bootstrap: if meta shows 0 but rows exist (sync ran before this code was deployed),
  // do a one-time COUNT and persist it so subsequent calls are fast.
  if (totalRows === 0 && !meta) {
    totalRows = await prisma.radarOpportunityIndex.count();
    if (totalRows > 0) {
      void prisma.radarIndexMeta
        .upsert({ where: { id: "singleton" }, update: { totalRows }, create: { id: "singleton", totalRows } })
        .catch(() => undefined);
    }
  }

  const lastSuccessAt =
    syncState?.lastSuccessAt ??
    syncState?.lastFullSyncAt ??
    syncState?.lastIncrementalSyncAt ??
    null;
  const freshnessMs = resolveRadarIndexFreshnessMs();
  const isFresh = lastSuccessAt ? now - lastSuccessAt.getTime() <= freshnessMs : false;

  lastRadarIndexStatusCache = {
    totalRows,
    lastSuccessAt,
    hasSuccessfulSync: Boolean(lastSuccessAt),
    isFresh
  };
  lastRadarIndexStatusCacheAt = now;

  return lastRadarIndexStatusCache;
}

function resolveRadarIndexFreshnessMs() {
  const rawMinutes = Number(process.env.RADAR_INDEX_STALE_MINUTES ?? "20");
  if (!Number.isFinite(rawMinutes) || rawMinutes < 5 || rawMinutes > 24 * 60) {
    return radarIndexFreshnessMsDefault;
  }

  return Math.trunc(rawMinutes) * 60_000;
}

function resolveRadarOpenLookaheadDays() {
  const rawDays = Number(process.env.RADAR_OPEN_LOOKAHEAD_DAYS ?? String(radarOpenLookaheadDaysDefault));
  if (!Number.isFinite(rawDays) || rawDays < 7 || rawDays > 1_460) {
    return radarOpenLookaheadDaysDefault;
  }

  return Math.trunc(rawDays);
}

function resolveRadarIndexSyncMaxPages(customMaxPages?: number) {
  const envMax = Number(process.env.RADAR_INDEX_SYNC_MAX_PAGES ?? "");
  const fallback =
    Number.isFinite(envMax) && envMax >= 10 && envMax <= 3_000
      ? Math.trunc(envMax)
      : radarIndexSyncMaxPagesDefault;
  const requested = Number(customMaxPages);

  if (!Number.isFinite(requested) || requested < 10 || requested > 3_000) {
    return fallback;
  }

  return Math.trunc(requested);
}

function resolveRadarIndexSyncBatchSize() {
  const envBatch = Number(process.env.RADAR_INDEX_SYNC_BATCH_SIZE ?? "");
  if (!Number.isFinite(envBatch) || envBatch < 1 || envBatch > 12) {
    return radarIndexSyncBatchSizeDefault;
  }

  return Math.trunc(envBatch);
}

function isRadarPncpSearchSupplementEnabled() {
  const raw = (process.env.RADAR_PNCP_SEARCH_ENABLED ?? "").trim().toLowerCase();
  if (!raw) {
    return radarPncpSearchSupplementEnabledDefault;
  }

  const normalized = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (["0", "false", "off", "no", "nao"].includes(normalized)) {
    return false;
  }

  return true;
}

function resolveRadarPncpSearchSupplementMaxPages() {
  const rawMaxPages = Number(process.env.RADAR_PNCP_SEARCH_MAX_PAGES ?? "");
  if (!Number.isFinite(rawMaxPages) || rawMaxPages < 1 || rawMaxPages > 20) {
    return radarPncpSearchSupplementMaxPagesDefault;
  }

  return Math.trunc(rawMaxPages);
}

function resolveRadarPncpSearchSupplementPageSize() {
  const rawPageSize = Number(process.env.RADAR_PNCP_SEARCH_PAGE_SIZE ?? "");
  if (!Number.isFinite(rawPageSize) || rawPageSize < 10 || rawPageSize > 100) {
    return radarPncpSearchSupplementPageSizeDefault;
  }

  return Math.trunc(rawPageSize);
}

function parsePncpDateTime(value: string | undefined | null) {
  if (!value) {
    return null;
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function sanitizeShortText(value: string | null, maxLength: number) {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  return trimmed.slice(0, maxLength);
}

function sanitizeLongText(value: string | null, maxLength: number) {
  if (!value) {
    return null;
  }

  const compact = value.replace(/\s+/g, " ").trim();
  if (!compact) {
    return null;
  }

  return compact.slice(0, maxLength);
}

function normalizePncpPriceRegistration(value: unknown) {
  if (typeof value === "boolean") return value;
  if (typeof value !== "string") return null;

  const normalized = normalizeSearchText(value);
  if (normalized === "sim" || normalized === "true") return true;
  if (normalized === "nao" || normalized === "não" || normalized === "false") return false;
  return null;
}

function mapIdentityToRadarPersistence(identity: PublicBiddingIdentity) {
  return {
    publicBiddingLabel: identity.publicBiddingLabel,
    publicBiddingNumber: identity.publicBiddingNumber,
    publicBiddingYear: identity.publicBiddingYear,
    publicBiddingModality: identity.publicBiddingModality,
    publicBiddingType: identity.publicBiddingType,
    publicBiddingIdentitySource: identity.source,
    publicBiddingIdentityConfidence: identity.confidence,
    pncpControlNumber: identity.pncpControlNumber
  };
}

function resolvePublicIdentityFromPncpItem(item: PncpSearchItem) {
  return resolvePublicBiddingIdentity({
    pncpApiData: item as unknown as Record<string, unknown>,
    objectText: item.objetoCompra,
    modalidadeNome: item.modalidadeNome,
    modalidadeId: item.modalidadeId,
    numeroCompra: item.numeroCompra,
    anoCompra: item.anoCompra,
    sequencialCompra: item.sequencialCompra,
    numeroControlePNCP: item.numeroControlePNCP
  });
}

function resolvePublicIdentityFromPurchaseDetail(
  detail: PncpPurchaseDetail,
  options?: {
    pncpVisibleTitle?: string | null;
    pncpHtml?: string | null;
  }
) {
  return resolvePublicBiddingIdentity({
    pncpApiData: detail as unknown as Record<string, unknown>,
    pncpVisibleTitle: options?.pncpVisibleTitle,
    pncpHtml: options?.pncpHtml,
    objectText: detail.objetoCompra,
    modalidadeNome: detail.modalidadeNome,
    modalidadeId: detail.modalidadeId,
    numeroCompra: detail.numeroCompra,
    anoCompra: detail.anoCompra,
    sequencialCompra: detail.sequencialCompra,
    numeroControlePNCP: detail.numeroControlePNCP,
    tipoInstrumentoConvocatorioNome: detail.tipoInstrumentoConvocatorioNome,
    tipoInstrumentoConvocatorioCodigo: detail.tipoInstrumentoConvocatorioCodigo
  });
}

function mapIndexedOpportunityToRadarCard(item: {
  numeroControlePncp: string;
  source: OpportunitySource;
  confidence: OpportunityConfidence;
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
  processo: string | null;
  sourceUrl: string | null;
  sourceRawText: string | null;
  externalProcessNumber: string | null;
  externalPortalName: string | null;
  editalAvailable: boolean;
  possibleDuplicateOf: string | null;
  duplicateCandidate: boolean;
  duplicateReason: string | null;
  duplicateScore: number | null;
  portalStatus: PortalEnrichmentStatus;
  portalSourceName: string | null;
  portalSourceUrl: string | null;
  portalRawMetadata: Prisma.JsonValue | null;
  portalEnrichedAt: Date | null;
  enrichmentCandidate: Prisma.JsonValue | null;
  enrichmentError: string | null;
  normalizedItemCount: number;
  normalizedItemsEstimatedTotalValue: number | null;
  normalizedItemsQuality: OpportunityItemDataQuality | null;
  processingStage: OpportunityProcessingStage;
  lastProcessedAt: Date | null;
  objetoCompra: string | null;
  agency: string | null;
  uf: string | null;
  city: string | null;
  modalidadeNome: string | null;
  valorTotalEstimado: number | null;
  dataPublicacaoPncp: Date | null;
  dataAberturaProposta: Date | null;
  dataEncerramentoProposta: Date | null;
  situacaoCompraNome: string | null;
  linkSistemaOrigem: string | null;
  linkProcessoEletronico: string | null;
}) {
  const normalizedObject = normalizeOpportunityObject(item.objetoCompra ?? item.sourceRawText ?? "", {
    modality: item.modalidadeNome,
    publicBiddingLabel: item.publicBiddingLabel
  });

  return {
    numeroControlePncp: item.numeroControlePncp,
    source: item.source,
    confidence: item.confidence,
    procurementNumber: item.procurementNumber,
    publicBiddingLabel: item.publicBiddingLabel,
    publicBiddingNumber: item.publicBiddingNumber,
    publicBiddingYear: item.publicBiddingYear,
    publicBiddingModality: item.publicBiddingModality,
    publicBiddingType: item.publicBiddingType,
    publicBiddingIdentitySource: item.publicBiddingIdentitySource,
    publicBiddingIdentityConfidence: item.publicBiddingIdentityConfidence,
    pncpControlNumber: item.pncpControlNumber ?? item.numeroControlePncp,
    pncpVisibleTitle: item.pncpVisibleTitle,
    caseName: buildOpportunityCaseName({
      numeroControlePNCP: item.numeroControlePncp,
      numeroCompra: item.procurementNumber ?? undefined,
      objetoCompra: item.objetoCompra ?? undefined,
      modalidadeNome: item.modalidadeNome ?? undefined
    }),
    agency: item.agency ?? "Orgao nao informado",
    uf: item.uf,
    city: item.city,
    modality: item.modalidadeNome,
    objectRaw: normalizedObject.raw || null,
    objectClean: normalizedObject.clean,
    objectSummary: normalizedObject.summary.slice(0, 420),
    objectCategory: normalizedObject.category ?? null,
    objectSubtype: normalizedObject.subtype ?? null,
    objectRemovedPrefix: normalizedObject.removedPrefix ?? null,
    estimatedValue: item.valorTotalEstimado,
    publishedAt: item.dataPublicacaoPncp?.toISOString() ?? null,
    openingAt: item.dataAberturaProposta?.toISOString() ?? null,
    closingAt: item.dataEncerramentoProposta?.toISOString() ?? null,
    status: sanitizePublicStatus(item.situacaoCompraNome ?? undefined),
    pncpUrl: buildPncpOpportunityUrl(item.numeroControlePncp),
    sourceUrl: item.sourceUrl ?? buildPncpOpportunityUrl(item.numeroControlePncp),
    sourceRawText: item.sourceRawText ?? (normalizedObject.raw || null),
    externalProcessNumber: item.externalProcessNumber ?? item.processo,
    externalPortalName: item.externalPortalName ?? "PNCP",
    editalAvailable: item.editalAvailable,
    possibleDuplicateOf: item.possibleDuplicateOf,
    duplicateCandidate: item.duplicateCandidate,
    duplicateReason: item.duplicateReason,
    duplicateScore: item.duplicateScore,
    portalStatus: item.portalStatus,
    portalSourceName: item.portalSourceName,
    portalSourceUrl: item.portalSourceUrl,
    portalRawMetadata: item.portalRawMetadata,
    portalEnrichedAt: item.portalEnrichedAt?.toISOString() ?? null,
    enrichmentCandidate: item.enrichmentCandidate,
    enrichmentError: item.enrichmentError,
    normalizedItemCount: item.normalizedItemCount,
    normalizedItemsEstimatedTotalValue: item.normalizedItemsEstimatedTotalValue,
    normalizedItemsQuality: item.normalizedItemsQuality,
    processingStage: item.processingStage,
    lastProcessedAt: item.lastProcessedAt?.toISOString() ?? null,
    processUrl: normalizeSafeExternalUrl(item.linkProcessoEletronico ?? item.linkSistemaOrigem)
  } satisfies RadarOpportunity;
}

function mapIndexedOpportunityToPurchaseDetail(
  item: {
    numeroControlePncp: string;
    anoCompra: number | null;
    sequencialCompra: number | null;
    procurementNumber: string | null;
    processo: string | null;
    objetoCompra: string | null;
    modalidadeNome: string | null;
    valorTotalEstimado: number | null;
    dataPublicacaoPncp: Date | null;
    dataAberturaProposta: Date | null;
    dataEncerramentoProposta: Date | null;
    situacaoCompraNome: string | null;
    linkSistemaOrigem: string | null;
    linkProcessoEletronico: string | null;
    cnpj: string | null;
    agency: string | null;
    uf: string | null;
    city: string | null;
  },
  parsedControl: {
    cnpj: string;
    sequencial: number;
    ano: number;
  }
): PncpPurchaseDetail {
  return {
    numeroControlePNCP: item.numeroControlePncp,
    anoCompra: item.anoCompra ?? parsedControl.ano,
    sequencialCompra: item.sequencialCompra ?? parsedControl.sequencial,
    numeroCompra: item.procurementNumber ?? undefined,
    processo: item.processo ?? undefined,
    objetoCompra: item.objetoCompra ?? undefined,
    modalidadeNome: item.modalidadeNome ?? undefined,
    valorTotalEstimado: item.valorTotalEstimado,
    dataPublicacaoPncp: item.dataPublicacaoPncp?.toISOString(),
    dataAberturaProposta: item.dataAberturaProposta?.toISOString(),
    dataEncerramentoProposta: item.dataEncerramentoProposta?.toISOString(),
    situacaoCompraNome: item.situacaoCompraNome ?? undefined,
    linkSistemaOrigem: item.linkSistemaOrigem,
    linkProcessoEletronico: item.linkProcessoEletronico,
    orgaoEntidade: {
      cnpj: item.cnpj ?? parsedControl.cnpj,
      razaoSocial: item.agency ?? undefined
    },
    unidadeOrgao: {
      ufSigla: item.uf ?? undefined,
      municipioNome: item.city ?? undefined,
      nomeUnidade: item.agency ?? undefined
    }
  };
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

function pruneRadarDetailCache() {
  const now = Date.now();

  for (const [key, entry] of radarDetailCache.entries()) {
    if (entry.expiresAt <= now) {
      radarDetailCache.delete(key);
    }
  }

  if (radarDetailCache.size <= radarDetailCacheMaxEntries) {
    return;
  }

  const overflow = radarDetailCache.size - radarDetailCacheMaxEntries;
  const keysToDrop = [...radarDetailCache.keys()].slice(0, overflow);

  for (const key of keysToDrop) {
    radarDetailCache.delete(key);
  }
}

function readRadarDetailCache(controlNumber: string) {
  pruneRadarDetailCache();
  const cached = radarDetailCache.get(controlNumber);

  if (!cached || cached.expiresAt <= Date.now()) {
    radarDetailCache.delete(controlNumber);
    return null;
  }

  return cached.result;
}

function writeRadarDetailCache(controlNumber: string, result: RadarOpportunityDetail) {
  pruneRadarDetailCache();
  radarDetailCache.set(controlNumber, {
    expiresAt: Date.now() + radarDetailCacheTtlMs,
    result
  });
}

function pruneRadarItemResultsCache() {
  const now = Date.now();

  for (const [key, entry] of radarItemResultsCache.entries()) {
    if (entry.expiresAt <= now) {
      radarItemResultsCache.delete(key);
    }
  }

  if (radarItemResultsCache.size <= radarItemResultsCacheMaxEntries) {
    return;
  }

  const overflow = radarItemResultsCache.size - radarItemResultsCacheMaxEntries;
  const keysToDrop = [...radarItemResultsCache.keys()].slice(0, overflow);

  for (const key of keysToDrop) {
    radarItemResultsCache.delete(key);
  }
}

function readRadarItemResultsCache(cacheKey: string) {
  pruneRadarItemResultsCache();
  const cached = radarItemResultsCache.get(cacheKey);

  if (!cached || cached.expiresAt <= Date.now()) {
    radarItemResultsCache.delete(cacheKey);
    return null;
  }

  return cached.results;
}

function writeRadarItemResultsCache(cacheKey: string, results: PncpPurchaseItemResult[]) {
  pruneRadarItemResultsCache();
  radarItemResultsCache.set(cacheKey, {
    expiresAt: Date.now() + radarItemResultsCacheTtlMs,
    results
  });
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
      `${radarPersistentCacheVersion}|UF:${ufScope}|MOD:${modalityScope}|DAYS:${input.daysBack}` +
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

function resolveModalityIdsForRadarSearch(input: RadarSearchInput) {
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

function resolveRadarOnlyOpenFlag(input: RadarSearchInput) {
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

  if (!normalizedCity) {
    return null;
  }

  const selectedUf =
    selectedUfs.length === 1
      ? selectedUfs[0]
      : selectedUfs.length === 0 && input.uf
        ? input.uf.trim().toUpperCase()
        : null;

  if (!selectedUf || !/^[A-Z]{2}$/.test(selectedUf)) {
    return null;
  }

  const cacheKey = `${selectedUf}|${normalizedCity}`;
  const cached = radarCityCodeCache.get(cacheKey);

  if (cached && cached.expiresAt > Date.now()) {
    return cached.code;
  }

  type IbgeCityItem = {
    id?: number;
    nome?: string;
  };

  try {
    const response = await fetch(
      `https://servicodados.ibge.gov.br/api/v1/localidades/estados/${selectedUf}/municipios`,
      {
        method: "GET",
        cache: "no-store",
        signal: AbortSignal.timeout(8_000)
      }
    );

    if (!response.ok) {
      radarCityCodeCache.set(cacheKey, {
        code: null,
        expiresAt: Date.now() + radarCityCodeCacheTtlMs
      });
      return null;
    }

    const data = (await response.json()) as IbgeCityItem[];
    const exact = data.find(
      (city) =>
        typeof city.id === "number" &&
        normalizeLooseText(city.nome) === normalizedCity
    );
    const partial = exact
      ? null
      : data.find(
          (city) =>
            typeof city.id === "number" &&
            normalizeLooseText(city.nome).includes(normalizedCity)
        );
    const code = exact?.id ?? partial?.id ?? null;

    radarCityCodeCache.set(cacheKey, {
      code,
      expiresAt: Date.now() + radarCityCodeCacheTtlMs
    });

    return code;
  } catch {
    return null;
  }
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

function buildRadarPncpSearchUrl(input: {
  somenteAbertas: boolean;
  uf: string | null;
  modalityId: number | null;
  cityIbgeCode?: number | null;
  startDate: string;
  endDate: string;
  page: number;
  pageSize: number;
  codigoModoDisputa?: number | null;
  cnpj?: string | null;
  codigoUnidadeAdministrativa?: string | null;
  idUsuario?: number | null;
}) {
  if (!input.somenteAbertas && typeof input.modalityId !== "number") {
    throw new Error("A modalidade e obrigatoria para consulta de publicacao no PNCP.");
  }

  const params = new URLSearchParams();
  params.set("dataFinal", input.endDate);
  params.set("pagina", String(input.page));
  params.set("tamanhoPagina", String(input.pageSize));

  if (!input.somenteAbertas) {
    params.set("dataInicial", input.startDate);
  }

  if (typeof input.modalityId === "number") {
    params.set("codigoModalidadeContratacao", String(input.modalityId));
  }

  if (!input.somenteAbertas && typeof input.codigoModoDisputa === "number") {
    params.set("codigoModoDisputa", String(input.codigoModoDisputa));
  }

  if (input.uf) {
    params.set("uf", input.uf);
  }

  if (typeof input.cityIbgeCode === "number" && Number.isFinite(input.cityIbgeCode)) {
    params.set("codigoMunicipioIbge", String(input.cityIbgeCode));
  }

  if (input.cnpj) {
    params.set("cnpj", input.cnpj);
  }

  if (input.codigoUnidadeAdministrativa) {
    params.set("codigoUnidadeAdministrativa", input.codigoUnidadeAdministrativa);
  }

  if (typeof input.idUsuario === "number" && Number.isFinite(input.idUsuario)) {
    params.set("idUsuario", String(input.idUsuario));
  }

  const endpoint = input.somenteAbertas ? "proposta" : "publicacao";
  return `https://pncp.gov.br/api/consulta/v1/contratacoes/${endpoint}?${params.toString()}`;
}

async function fetchRadarListingPageWithRetry(input: {
  somenteAbertas: boolean;
  uf: string | null;
  modalityId: number | null;
  cityIbgeCode?: number | null;
  startDate: string;
  endDate: string;
  page: number;
  pageSize: number;
  codigoModoDisputa?: number | null;
  cnpj?: string | null;
  codigoUnidadeAdministrativa?: string | null;
  idUsuario?: number | null;
}) {
  const pageSizes = [...new Set([input.pageSize, radarRetryPageSize])];
  let lastError: unknown = null;

  for (const pageSize of pageSizes) {
    for (let attempt = 1; attempt <= radarRateLimitRetryAttempts + 1; attempt += 1) {
      try {
        return await fetchJson<PncpSearchResponse>(
          buildRadarPncpSearchUrl({
            ...input,
            pageSize
          }),
          {
            provider: "pncp-radar",
            timeoutMs: radarRequestTimeoutMs
          }
        );
      } catch (error) {
        lastError = error;

        if (isRadarRateLimitError(error) && attempt <= radarRateLimitRetryAttempts) {
          const backoffMs = getRadarRateLimitBackoffMs(error, attempt);
          radarLogger.warn("PNCP radar request rate-limited. Retrying listing page.", {
            somenteAbertas: input.somenteAbertas,
            uf: input.uf,
            modalityId: input.modalityId,
            page: input.page,
            pageSize,
            attempt,
            backoffMs
          });
          await delay(backoffMs);
          continue;
        }

        break;
      }
    }
  }

  throw lastError ?? new Error("PNCP radar listing failed.");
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
  const responses: PncpIntegratedSearchResponse[] = [];

  for (const page of pageRequests) {
    const response = await fetchRadarIntegratedSearchPage({
      query: input.query,
      somenteAbertas: input.somenteAbertas,
      selectedUfs: input.selectedUfs,
      selectedModalityIds: input.selectedModalityIds,
      page,
      pageSize: input.pageSize
    })
      .then((result) => {
        successfulRequests += 1;
        return result;
      })
      .catch((error) => {
        radarLogger.warn("PNCP integrated search page failed.", {
          somenteAbertas: input.somenteAbertas,
          selectedUfs: input.selectedUfs,
          selectedModalityIds: input.selectedModalityIds,
          page,
          pageSize: input.pageSize,
          error
        });

        return { items: [] } satisfies PncpIntegratedSearchResponse;
      });

    responses.push(response);
  }

  const mappedItems = responses.flatMap((response) =>
    (response.items ?? [])
      .map(mapPncpIntegratedSearchItemToRadarSearchItem)
      .filter((item): item is PncpSearchItem => item != null)
  );

  return {
    items: dedupeByControlNumber(mappedItems),
    successfulRequests
  };
}

function buildRadarPncpIntegratedSearchUrl(input: {
  query?: string;
  somenteAbertas: boolean;
  selectedUfs: string[];
  selectedModalityIds: number[];
  page: number;
  pageSize: number;
}) {
  const params = new URLSearchParams();
  params.set("tipos_documento", "edital");
  params.set("ordenacao", "-data");
  params.set("pagina", String(input.page));
  params.set("tam_pagina", String(input.pageSize));

  const trimmedQuery = (input.query ?? "").trim();
  if (trimmedQuery) {
    params.set("q", trimmedQuery);
  }

  if (input.somenteAbertas) {
    params.set("status", "recebendo_proposta");
  }

  if (input.selectedUfs.length > 0) {
    params.set("ufs", input.selectedUfs.join(","));
  }

  if (input.selectedModalityIds.length > 0) {
    params.set("modalidades", input.selectedModalityIds.join(","));
  }

  return `https://pncp.gov.br/api/search/?${params.toString()}`;
}

async function fetchRadarIntegratedSearchPage(input: {
  query?: string;
  somenteAbertas: boolean;
  selectedUfs: string[];
  selectedModalityIds: number[];
  page: number;
  pageSize: number;
}) {
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= radarRateLimitRetryAttempts + 1; attempt += 1) {
    try {
      return await fetchJson<PncpIntegratedSearchResponse>(
        buildRadarPncpIntegratedSearchUrl(input),
        {
          provider: "pncp-radar",
          timeoutMs: radarRequestTimeoutMs
        }
      );
    } catch (error) {
      lastError = error;

      if (isRadarRateLimitError(error) && attempt <= radarRateLimitRetryAttempts) {
        const backoffMs = getRadarRateLimitBackoffMs(error, attempt);
        radarLogger.warn("PNCP integrated search rate-limited. Retrying page.", {
          somenteAbertas: input.somenteAbertas,
          selectedUfs: input.selectedUfs,
          selectedModalityIds: input.selectedModalityIds,
          page: input.page,
          pageSize: input.pageSize,
          attempt,
          backoffMs
        });
        await delay(backoffMs);
        continue;
      }

      throw error;
    }
  }

  throw lastError ?? new Error("PNCP integrated search failed.");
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
    dataAberturaProposta: sanitizeShortText(item.data_inicio_vigencia ?? null, 64) ?? undefined,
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

function buildPncpSearchItemUrl(value: string | null | undefined) {
  const raw = (value ?? "").trim();

  if (!raw) {
    return null;
  }

  if (/^https?:\/\//i.test(raw)) {
    return raw;
  }

  if (raw.startsWith("/")) {
    return `https://pncp.gov.br${raw}`;
  }

  return null;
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

async function readRadarPersistentCache(
  cacheKey: string,
  options?: {
    allowExpired?: boolean;
    maxAgeMs?: number;
  }
) {
  const record = await prisma.radarSearchCache.findUnique({
    where: {
      cacheKey
    },
    select: {
      payload: true,
      expiresAt: true,
      updatedAt: true
    }
  });

  if (!record) {
    return [] as PncpSearchItem[];
  }

  if (!options?.allowExpired && record.expiresAt <= new Date()) {
    return [] as PncpSearchItem[];
  }

  if (
    Number.isFinite(Number(options?.maxAgeMs)) &&
    Number(options?.maxAgeMs) > 0 &&
    Date.now() - record.updatedAt.getTime() > Number(options?.maxAgeMs)
  ) {
    return [] as PncpSearchItem[];
  }

  if (!Array.isArray(record.payload)) {
    return [] as PncpSearchItem[];
  }

  return record.payload
    .filter((item): item is PncpSearchItem => {
      if (!item || typeof item !== "object") {
        return false;
      }

      const value = item as PncpSearchItem;
      return typeof value.numeroControlePNCP === "string" && value.numeroControlePNCP.length > 0;
    })
    .map((item) => item);
}

async function writeRadarPersistentCache(input: {
  cacheKey: string;
  ufScope: string;
  modalityScope: string;
  daysBack: number;
  items: PncpSearchItem[];
  onlyOpen: boolean;
}) {
  const ttlMs = input.onlyOpen ? radarPersistentCacheOpenTtlMs : radarPersistentCachePublishedTtlMs;
  const expiresAt = new Date(Date.now() + ttlMs);
  await prisma.radarSearchCache.upsert({
    where: {
      cacheKey: input.cacheKey
    },
    update: {
      ufScope: input.ufScope,
      modalityScope: input.modalityScope,
      daysBack: input.daysBack,
      itemCount: input.items.length,
      payload: input.items as unknown as Prisma.InputJsonValue,
      expiresAt
    },
    create: {
      cacheKey: input.cacheKey,
      ufScope: input.ufScope,
      modalityScope: input.modalityScope,
      daysBack: input.daysBack,
      itemCount: input.items.length,
      payload: input.items as unknown as Prisma.InputJsonValue,
      expiresAt
    }
  });
}

async function pruneRadarPersistentCacheIfNeeded() {
  const now = Date.now();
  if (now - lastRadarPersistentCachePruneAt < 1000 * 60 * 2) {
    return;
  }

  lastRadarPersistentCachePruneAt = now;
  await prisma.radarSearchCache.deleteMany({
    where: {
      expiresAt: {
        lte: new Date()
      }
    }
  });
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

function pruneRadarPrefetchCache() {
  const now = Date.now();
  for (const [key, entry] of radarPrefetchCache.entries()) {
    if (entry.expiresAt <= now) {
      radarPrefetchCache.delete(key);
    }
  }

  if (radarPrefetchCache.size <= radarPrefetchCacheMaxEntries) {
    return;
  }

  const overflow = radarPrefetchCache.size - radarPrefetchCacheMaxEntries;
  for (const key of [...radarPrefetchCache.keys()].slice(0, overflow)) {
    radarPrefetchCache.delete(key);
  }
}

function readRadarPrefetchCache(numeroControlePncp: string) {
  pruneRadarPrefetchCache();
  const control = numeroControlePncp.trim();
  const cached = radarPrefetchCache.get(control);
  if (!cached || cached.expiresAt <= Date.now()) {
    if (cached) {
      radarPrefetchCache.delete(control);
    }
    return null;
  }

  return cached.value;
}

function writeRadarPrefetchCache(entry: RadarPrefetchEntry) {
  pruneRadarPrefetchCache();
  radarPrefetchCache.set(entry.numeroControlePncp, {
    expiresAt: Date.now() + radarPrefetchCacheTtlMs,
    value: entry
  });
}

async function fetchRadarImportDetail(
  control: string,
  parsedControl: NonNullable<ReturnType<typeof parseNumeroControlePncp>>,
  warnings: string[]
) {
  try {
    return await fetchJson<PncpPurchaseDetail>(
      `https://pncp.gov.br/api/consulta/v1/orgaos/${parsedControl.cnpj}/compras/${parsedControl.ano}/${parsedControl.sequencial}`,
      {
        provider: "pncp-radar",
        timeoutMs: 25_000
      }
    );
  } catch (error) {
    radarLogger.warn("PNCP detail endpoint failed for radar import. Falling back to indexed snapshot.", {
      numeroControlePncp: control,
      error
    });

    const indexed = await prisma.radarOpportunityIndex.findUnique({
      where: {
        numeroControlePncp: control
      },
      select: {
        numeroControlePncp: true,
        anoCompra: true,
        sequencialCompra: true,
        procurementNumber: true,
        processo: true,
        objetoCompra: true,
        modalidadeNome: true,
        valorTotalEstimado: true,
        dataPublicacaoPncp: true,
        dataAberturaProposta: true,
        dataEncerramentoProposta: true,
        situacaoCompraNome: true,
        linkSistemaOrigem: true,
        linkProcessoEletronico: true,
        cnpj: true,
        agency: true,
        uf: true,
        city: true
      }
    });

    if (!indexed) {
      throw new AppError({
        message: "Nao foi possivel carregar detalhes oficiais da licitacao no PNCP neste momento.",
        code: "RADAR_IMPORT_DETAIL_UNAVAILABLE",
        statusCode: 502,
        exposeMessage: true
      });
    }

    warnings.push("Detalhes completos indisponiveis no PNCP; analise criada com dados indexados.");
    return mapIndexedOpportunityToPurchaseDetail(indexed, parsedControl);
  }
}

async function readIndexedRadarImportDetail(
  control: string,
  parsedControl: NonNullable<ReturnType<typeof parseNumeroControlePncp>>
) {
  const indexed = await prisma.radarOpportunityIndex.findUnique({
    where: {
      numeroControlePncp: control
    },
    select: {
      numeroControlePncp: true,
      anoCompra: true,
      sequencialCompra: true,
      procurementNumber: true,
      processo: true,
      objetoCompra: true,
      modalidadeNome: true,
      valorTotalEstimado: true,
      dataPublicacaoPncp: true,
      dataAberturaProposta: true,
      dataEncerramentoProposta: true,
      situacaoCompraNome: true,
      linkSistemaOrigem: true,
      linkProcessoEletronico: true,
      cnpj: true,
      agency: true,
      uf: true,
      city: true
    }
  });

  return indexed ? mapIndexedOpportunityToPurchaseDetail(indexed, parsedControl) : null;
}

async function fetchRadarImportFiles(
  control: string,
  parsedControl: NonNullable<ReturnType<typeof parseNumeroControlePncp>>,
  warnings: string[]
) {
  return fetchJson<PncpFileReference[]>(
    `https://pncp.gov.br/api/pncp/v1/orgaos/${parsedControl.cnpj}/compras/${parsedControl.ano}/${parsedControl.sequencial}/arquivos`,
    {
      provider: "pncp-radar"
    }
  ).catch((error) => {
    radarLogger.warn("PNCP files endpoint failed for radar import.", {
      numeroControlePncp: control,
      error
    });
    warnings.push("Arquivos da licitacao indisponiveis no PNCP neste momento.");
    return [];
  });
}

async function prefetchRadarOpportunityDocuments(input: {
  files: PncpFileReference[];
  warnings: string[];
  maxDocuments: number;
}) {
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), "licitacheck-radar-prefetch-"));
  const documents: RadarPrefetchedDocument[] = [];

  try {
    for (const file of sortPncpFilesForEditalDiscovery(input.files).slice(0, input.maxDocuments)) {
      if (!file.url) {
        continue;
      }

      const downloaded = await downloadPncpFile(file.url, file.titulo);
      if (!downloaded) {
        input.warnings.push(`Falha ao pre-carregar arquivo: ${file.titulo ?? file.url}`);
        continue;
      }

      const flattenedFiles = await normalizeDownloadedFile(downloaded, tempRoot, input.warnings);
      for (const flattened of flattenedFiles) {
        const mimeType = inferMimeType(flattened.fileName, flattened.contentType, flattened.buffer);
        if (!isSupportedUploadMimeType(mimeType)) {
          continue;
        }

        documents.push({
          sourceFile: file,
          fileName: flattened.fileName,
          contentType: flattened.contentType,
          buffer: flattened.buffer
        });
      }
    }
  } finally {
    await rm(tempRoot, { recursive: true, force: true }).catch(() => undefined);
  }

  return documents;
}

export async function prefetchRadarOpportunity(input: {
  numeroControlePncp: string;
  maxDocuments?: number;
}) {
  const control = input.numeroControlePncp.trim();
  const cached = readRadarPrefetchCache(control);
  if (cached) {
    return cached;
  }

  const inFlight = radarPrefetchInflight.get(control);
  if (inFlight) {
    return inFlight;
  }

  const promise = (async () => {
    const parsedControl = parseNumeroControlePncp(control);
    if (!parsedControl) {
      return null;
    }

    const warnings: string[] = [];
    const detail = await fetchRadarImportDetail(control, parsedControl, warnings);
    const files = await fetchRadarImportFiles(control, parsedControl, warnings);
    const documents = await prefetchRadarOpportunityDocuments({
      files,
      warnings,
      maxDocuments: Math.max(
        0,
        Math.min(input.maxDocuments ?? radarPrefetchMaxDocuments, radarPrefetchMaxDocuments)
      )
    });

    const entry: RadarPrefetchEntry = {
      numeroControlePncp: control,
      detail,
      files,
      documents,
      warnings: [...new Set(warnings)],
      prefetchedAt: Date.now()
    };
    writeRadarPrefetchCache(entry);
    return entry;
  })()
    .catch((error) => {
      radarLogger.warn("Radar opportunity prefetch failed.", {
        numeroControlePncp: control,
        error
      });
      return null;
    })
    .finally(() => {
      radarPrefetchInflight.delete(control);
    });

  radarPrefetchInflight.set(control, promise);
  return promise;
}

export function prefetchTopRadarOpportunities(input: {
  items: Array<{
    numeroControlePncp: string;
    decisionAction?: string | null;
    decisionConfidence?: number | null;
    profileFitScore?: number | null;
    openingAt?: string | null;
  }>;
  limit?: number;
}) {
  const limit = Math.max(1, Math.min(input.limit ?? 8, 12));
  const now = Date.now();
  const candidates = input.items
    .filter((item) => {
      const openingAt = item.openingAt ? Date.parse(item.openingAt) : null;
      const isOpen = openingAt == null || !Number.isFinite(openingAt) || openingAt >= now;
      const fit = typeof item.profileFitScore === "number" ? item.profileFitScore : 0;
      const confidence = typeof item.decisionConfidence === "number" ? item.decisionConfidence : 0;
      return isOpen && (item.decisionAction === "PRIORIZAR" || fit >= 45 || confidence >= 0.55);
    })
    .sort((left, right) => {
      const leftConfidence = typeof left.decisionConfidence === "number" ? left.decisionConfidence : 0;
      const rightConfidence = typeof right.decisionConfidence === "number" ? right.decisionConfidence : 0;
      if (rightConfidence !== leftConfidence) {
        return rightConfidence - leftConfidence;
      }

      const leftFit = typeof left.profileFitScore === "number" ? left.profileFitScore : 0;
      const rightFit = typeof right.profileFitScore === "number" ? right.profileFitScore : 0;
      return rightFit - leftFit;
    })
    .slice(0, limit);

  for (const candidate of candidates) {
    if (readRadarPrefetchCache(candidate.numeroControlePncp)) {
      continue;
    }

    void prefetchRadarOpportunity({
      numeroControlePncp: candidate.numeroControlePncp
    });
  }
}

function toEstimatedCents(value: unknown) {
  const parsed = parseLooseNumber(value);
  return parsed != null && parsed > 0 ? Math.round(parsed * 100) : null;
}

function buildPncpFieldProvenance(input: {
  detail: PncpPurchaseDetail;
  files: PncpFileReference[];
  items: PncpPurchaseItem[];
  sessionDate: string;
}): Record<string, PncpFieldProvenance> {
  return {
    objeto: { value: input.detail.objetoCompra ?? null, source: "pncp" },
    numeroContratacao: {
      value: input.detail.numeroCompra ?? input.detail.numeroControlePNCP,
      source: "pncp"
    },
    orgaoComprador: {
      value: input.detail.orgaoEntidade?.razaoSocial ?? input.detail.unidadeOrgao?.nomeUnidade ?? null,
      source: "pncp"
    },
    modalidade: { value: input.detail.modalidadeNome ?? null, source: "pncp" },
    modoDisputa: { value: input.detail.modoDisputaNome ?? null, source: "pncp" },
    dataSessao: { value: input.sessionDate, source: "pncp" },
    dataLimiteProposta: { value: input.detail.dataEncerramentoProposta ?? null, source: "pncp" },
    valorEstimado: { value: input.detail.valorTotalEstimado ?? null, source: "pncp" },
    itens: { value: input.items.length, source: "pncp" },
    criterioJulgamento: {
      value: input.items.map((item) => item.criterioJulgamentoNome).find(Boolean) ?? null,
      source: input.items.some((item) => item.criterioJulgamentoNome) ? "pncp" : "inferred"
    },
    situacao: { value: input.detail.situacaoCompraNome ?? null, source: "pncp" },
    linksDocumentos: { value: input.files.map((file) => file.url).filter(Boolean), source: "pncp" }
  };
}

function buildPreliminaryOpportunityDecision(input: {
  detail: PncpPurchaseDetail;
  files: PncpFileReference[];
  items: PncpPurchaseItem[];
  sessionDate: string;
}) {
  const normalizedObject = normalizeOpportunityObject(input.detail.objetoCompra ?? "", {
    modality: input.detail.modalidadeNome,
    publicBiddingLabel: input.detail.numeroCompra ?? null
  });
  const itemSnapshots = input.items
    .map((item) => mapPurchaseItemToRadarDetailItem(item, new Map()))
    .filter((item): item is RadarOpportunityDetailItem => item !== null)
    .slice(0, 30);
  const estimatedTotalCents =
    toEstimatedCents(input.detail.valorTotalEstimado) ??
    (() => {
      const itemTotal = itemSnapshots
        .map((item) => item.estimatedTotalValue)
        .filter((value): value is number => typeof value === "number" && Number.isFinite(value) && value > 0)
        .reduce((sum, value) => sum + value, 0);
      return itemTotal > 0 ? Math.round(itemTotal * 100) : null;
    })();
  const now = Date.now();
  const closingTime = input.detail.dataEncerramentoProposta
    ? Date.parse(input.detail.dataEncerramentoProposta)
    : null;
  const hoursToClose =
    closingTime != null && Number.isFinite(closingTime)
      ? (closingTime - now) / (1000 * 60 * 60)
      : null;
  const missingValidations = [
    "Validar habilitação jurídica, fiscal e trabalhista no edital/TR.",
    "Confirmar exigências técnicas, atestados, registros e certificações.",
    "Validar prazo, local de entrega, instalação, garantia e suporte.",
    "Conferir cláusulas restritivas e inconsistências entre anexos."
  ];
  const positiveSignals = [
    input.detail.objetoCompra ? "Objeto identificado diretamente nos dados oficiais do PNCP." : null,
    estimatedTotalCents ? "Valor estimado disponível para triagem comercial imediata." : null,
    itemSnapshots.length > 0 ? `${itemSnapshots.length} item(ns)/lote(s) estruturado(s) identificados no PNCP.` : null,
    input.detail.dataAberturaProposta || input.detail.dataEncerramentoProposta
      ? "Datas principais disponíveis para decisão inicial."
      : null
  ].filter((item): item is string => Boolean(item));
  const risks = [
    hoursToClose != null && hoursToClose < 48
      ? "Prazo curto para validação documental antes da disputa."
      : null,
    input.files.length === 0 ? "Anexos do edital ainda não foram listados pelo PNCP." : null,
    itemSnapshots.length === 0 ? "Itens detalhados ainda pendem de enriquecimento." : null
  ].filter((item): item is string => Boolean(item));
  const scoreBase = 58;
  const score =
    scoreBase +
    (estimatedTotalCents ? 12 : 0) +
    (itemSnapshots.length > 0 ? 10 : 0) +
    (input.detail.objetoCompra ? 8 : 0) +
    (hoursToClose != null && hoursToClose < 48 ? -18 : 0);
  const commercialScore = Math.max(35, Math.min(92, Math.round(score)));
  const executiveStatus =
    commercialScore >= 72
      ? ("PRIORIZAR" as const)
      : commercialScore >= 52
        ? ("ENTRAR_COM_CAUTELA" as const)
        : ("NAO_PRIORIZAR" as const);
  const provenance = buildPncpFieldProvenance(input);
  const itemSummary = itemSnapshots.slice(0, 12).map((item) => ({
    itemLabel: item.itemNumber != null ? `Item ${item.itemNumber}` : "Item PNCP",
    itemKind: "ITEM",
    itemCode: item.itemNumber != null ? String(item.itemNumber) : null,
    itemDescription: item.description,
    source: "PNCP_STRUCTURED",
    sourceReference: "PNCP",
    quantity: item.quantity,
    unit: item.unit,
    confidence: 0.82,
    notes: [
      item.estimatedTotalValue != null
        ? `Valor estimado PNCP: ${item.estimatedTotalValue}`
        : "Valor do item pendente de validação documental."
    ]
  }));

  return {
    executiveStatus,
    commercialScore,
    procurementObject:
      normalizedObject.clean || (normalizeTextOrNull(input.detail.objetoCompra) ?? buildOpportunityCaseName(input.detail)),
    procurementContext: [
      "Pré-análise pronta com base nos dados do PNCP.",
      `Modalidade: ${input.detail.modalidadeNome ?? "Não informada"}.`,
      `Situação: ${input.detail.situacaoCompraNome ?? "Não informada"}.`
    ].join(" "),
    competitionLevel: "MANUAL_REVIEW" as const,
    competitionSummary:
      "Concorrência ainda depende de validação documental e histórico; a triagem inicial usa metadados oficiais do PNCP.",
    commercialRecommendation:
      executiveStatus === "PRIORIZAR"
        ? "Pré-análise indica boa oportunidade. Validar edital antes da proposta final."
        : executiveStatus === "ENTRAR_COM_CAUTELA"
          ? "Pré-análise recomenda seguir para validação documental antes de confirmar participação."
          : "Pré-análise recomenda cautela. Validar restrições e prazo antes de avançar.",
    pricingPositioningSummary:
      estimatedTotalCents != null
        ? "Valor estimado informado pelo PNCP permite triagem comercial imediata."
        : "Valor estimado não foi localizado no PNCP; validação documental pendente.",
    marketSourceSummary: "Fonte primária: metadados oficiais do PNCP. Edital/TR em processamento para enriquecimento.",
    estimatedTotalValueCents: estimatedTotalCents,
    itemsSnapshot: itemSummary,
    pricingInsights: [],
    clarificationPoints: risks.map((risk) => ({
      title: risk,
      description: risk,
      severity: "attention",
      suggestedAction: "Validar no edital/TR durante o enriquecimento documental.",
      legalBasis: "Dados PNCP usados como pré-análise; edital/TR confirma obrigações específicas."
    })),
    impugnationPoints: [],
    strategyActions: [
      "analysis_stage:preliminary",
      "source:pncp",
      "Proveniência dos campos principais registrada: PNCP.",
      ...positiveSignals,
      ...missingValidations
    ],
    requiredDocumentHighlights: missingValidations,
    technicalQualificationNote: "Validação do edital em andamento. Informações documentais sendo complementadas automaticamente.",
    provenance
  };
}

async function persistPreliminaryPncpAnalysis(input: {
  analysisId: string;
  detail: PncpPurchaseDetail;
  files: PncpFileReference[];
  items: PncpPurchaseItem[];
  sessionDate: string;
}) {
  const preliminary = buildPreliminaryOpportunityDecision(input);

  await prisma.opportunityAssessment.upsert({
    where: {
      analysisId: input.analysisId
    },
    create: {
      analysisId: input.analysisId,
      procurementObject: preliminary.procurementObject,
      procurementContext: preliminary.procurementContext,
      competitionLevel: preliminary.competitionLevel,
      competitionSummary: preliminary.competitionSummary,
      executiveStatus: preliminary.executiveStatus,
      commercialScore: preliminary.commercialScore,
      commercialRecommendation: preliminary.commercialRecommendation,
      pricingPositioningSummary: preliminary.pricingPositioningSummary,
      marketSourceSummary: preliminary.marketSourceSummary,
      estimatedTotalValueCents: preliminary.estimatedTotalValueCents,
      itemsSnapshot: preliminary.itemsSnapshot as unknown as Prisma.InputJsonValue,
      pricingInsights: preliminary.pricingInsights as unknown as Prisma.InputJsonValue,
      clarificationPoints: preliminary.clarificationPoints as unknown as Prisma.InputJsonValue,
      impugnationPoints: preliminary.impugnationPoints as unknown as Prisma.InputJsonValue,
      strategyActions: preliminary.strategyActions as unknown as Prisma.InputJsonValue,
      requiredDocumentHighlights: preliminary.requiredDocumentHighlights as unknown as Prisma.InputJsonValue,
      technicalQualificationNote: preliminary.technicalQualificationNote
    },
    update: {
      procurementObject: preliminary.procurementObject,
      procurementContext: preliminary.procurementContext,
      competitionLevel: preliminary.competitionLevel,
      competitionSummary: preliminary.competitionSummary,
      executiveStatus: preliminary.executiveStatus,
      commercialScore: preliminary.commercialScore,
      commercialRecommendation: preliminary.commercialRecommendation,
      pricingPositioningSummary: preliminary.pricingPositioningSummary,
      marketSourceSummary: preliminary.marketSourceSummary,
      estimatedTotalValueCents: preliminary.estimatedTotalValueCents,
      itemsSnapshot: preliminary.itemsSnapshot as unknown as Prisma.InputJsonValue,
      pricingInsights: preliminary.pricingInsights as unknown as Prisma.InputJsonValue,
      clarificationPoints: preliminary.clarificationPoints as unknown as Prisma.InputJsonValue,
      impugnationPoints: preliminary.impugnationPoints as unknown as Prisma.InputJsonValue,
      strategyActions: preliminary.strategyActions as unknown as Prisma.InputJsonValue,
      requiredDocumentHighlights: preliminary.requiredDocumentHighlights as unknown as Prisma.InputJsonValue,
      technicalQualificationNote: preliminary.technicalQualificationNote
    }
  });

  await prisma.analysis.update({
    where: {
      id: input.analysisId
    },
    data: {
      status: "OPEN",
      overallRisk: preliminary.executiveStatus === "NAO_PRIORIZAR" ? "HIGH" : "MEDIUM"
    }
  });

  radarLogger.info("PNCP preliminary analysis persisted.", {
    analysisId: input.analysisId,
    stage: "preliminary",
    source: "pncp",
    score: preliminary.commercialScore,
    itemCount: input.items.length,
    documentLinkCount: input.files.length
  });
}

async function primeRadarOpportunityInBackground(input: {
  userId: string;
  analysisId: string;
  numeroControlePncp: string;
  pncpId?: string;
  ano?: number;
  sequencialCompra?: number;
  sequencialArquivo?: number;
  detail: PncpPurchaseDetail;
  parsedControl: NonNullable<ReturnType<typeof parseNumeroControlePncp>>;
  files: PncpFileReference[];
  attachmentCollection: PncpAttachmentCollection | null;
  items: PncpPurchaseItem[];
  sessionDate: string;
  prefetched: RadarPrefetchEntry | null;
}) {
  try {
    const warnings: string[] = [];
    let detail = input.detail;
    let files = input.files;
    let attachmentCollection = input.attachmentCollection;
    let items = input.items;

    if (!input.prefetched) {
      detail = await fetchRadarImportDetail(input.numeroControlePncp, input.parsedControl, warnings).catch((error) => {
        radarLogger.warn("Background PNCP detail refresh failed after quick import.", {
          analysisId: input.analysisId,
          numeroControlePncp: input.numeroControlePncp,
          error
        });
        return input.detail;
      });
    }

    if (!attachmentCollection) {
      if (files.length === 0) {
        files = await fetchRadarImportFiles(input.numeroControlePncp, input.parsedControl, warnings);
      }

      files = filterPncpFilesBySequencial(files, input.sequencialArquivo);

      attachmentCollection = await persistPncpAttachments({
        editalId: input.numeroControlePncp,
        files
      });
      files = attachmentCollection.attachments.map(mapPersistedAttachmentToPncpFileReference);
    }

    if (items.length === 0) {
      items = await withTimeout(fetchPncpPurchaseItems(input.parsedControl), 2_500, [] as PncpPurchaseItem[]);
    }

    if (items.length > 0) {
      await saveNormalizedOpportunityItems({
        opportunityId: input.numeroControlePncp,
        source: "PNCP",
        rawItems: items
      }).catch((error) => {
        radarLogger.warn("Failed to persist PNCP structured items in background.", {
          numeroControlePncp: input.numeroControlePncp,
          error
        });
      });
    }

    await prisma.analysis.update({
      where: {
        id: input.analysisId
      },
    data: {
      caseName: buildOpportunityCaseName(detail),
      agency:
        detail.orgaoEntidade?.razaoSocial ??
        detail.unidadeOrgao?.nomeUnidade ??
        "Órgão não informado",
      editalNumber: resolvePublicIdentityFromPurchaseDetail(detail).publicBiddingLabel ?? "Não identificado",
      ...mapIdentityToRadarPersistence(resolvePublicIdentityFromPurchaseDetail(detail)),
      pncpEstimatedValue: detail.valorTotalEstimado ?? undefined,
      pncpProposalStartAt: parsePncpDateTime(detail.dataAberturaProposta) ?? undefined,
      pncpProposalEndAt: parsePncpDateTime(detail.dataEncerramentoProposta) ?? undefined,
      pncpDisputeMode: detail.modoDisputaNome ?? undefined,
      pncpPriceRegistration: normalizePncpPriceRegistration(detail.registroPreco) ?? undefined,
      pncpBuyerName: detail.orgaoEntidade?.razaoSocial ?? undefined,
      pncpBuyerUnit: detail.unidadeOrgao?.nomeUnidade ?? undefined,
      pncpLocation: [detail.unidadeOrgao?.municipioNome, detail.unidadeOrgao?.ufSigla].filter(Boolean).join("/") || undefined,
      pncpRawData: detail as unknown as Prisma.InputJsonValue,
      sourceReferences: buildSourceReferences(detail, files, attachmentCollection, items) as Prisma.InputJsonValue
    }
  });

    await persistPreliminaryPncpAnalysis({
      analysisId: input.analysisId,
      detail,
      files,
      items,
      sessionDate: input.sessionDate
    });

    await refreshReport(input.userId, input.analysisId, {
      aiMode: "DEFAULT",
      requireAiInsight: false
    });

    await processRadarImportDocumentsInBackground({
      userId: input.userId,
      analysisId: input.analysisId,
      numeroControlePncp: input.numeroControlePncp,
      pncpId: input.pncpId,
      ano: input.ano,
      sequencialCompra: input.sequencialCompra,
      sequencialArquivo: input.sequencialArquivo,
      files,
      prefetched: input.prefetched,
      skipSourceUrls: []
    });
  } catch (error) {
    radarLogger.error("Radar opportunity priming failed.", {
      analysisId: input.analysisId,
      numeroControlePncp: input.numeroControlePncp,
      error
    });
  }
}

export async function importRadarOpportunity(input: {
  userId: string;
  numeroControlePncp: string;
  pncpId?: string;
  ano?: number;
  sequencialCompra?: number;
  sequencialArquivo?: number;
  notes?: string;
}): Promise<RadarImportResult> {
  const control = input.numeroControlePncp.trim();
  const parsedControl = parseNumeroControlePncp(control);

  if (!parsedControl) {
    throw new AppError({
      message: "Numero de controle oficial invalido para importacao.",
      code: "RADAR_INVALID_CONTROL",
      statusCode: 400
    });
  }

  const warnings: string[] = [];
  const prefetched = readRadarPrefetchCache(control);
  const indexedDetail = prefetched ? null : await readIndexedRadarImportDetail(control, parsedControl);
  const detail =
    prefetched?.detail ??
    indexedDetail ??
    (await fetchRadarImportDetail(control, parsedControl, warnings));
  const existingAttachmentCollection = await readPncpAttachmentCollection(control);
  const initialFiles = filterPncpFilesBySequencial(
    existingAttachmentCollection?.attachments.map(mapPersistedAttachmentToPncpFileReference) ??
      prefetched?.files ??
      [],
    input.sequencialArquivo
  );

  if (existingAttachmentCollection) {
    radarLogger.info("attachmentsPersisted", {
      editalId: control,
      reusedPersistedAttachments: true,
      attachmentsPersisted: existingAttachmentCollection.attachments.length
    });
  }

  if (prefetched) {
    warnings.push(...prefetched.warnings);
    radarLogger.info("Using prefetched radar opportunity for import.", {
      numeroControlePncp: control,
      prefetchedDocuments: prefetched.documents.length,
      prefetchedAgeMs: Date.now() - prefetched.prefetchedAt
    });
  }

  if (indexedDetail) {
    warnings.push("Pré-análise criada com dados já indexados; documentos e itens seguem em processamento.");
    radarLogger.info("Using indexed radar opportunity for quick import.", {
      numeroControlePncp: control
    });
  }

  const pncpPage = await fetchPncpVisibleTitle(buildPncpOpportunityUrl(control));
  const publicIdentity = resolvePublicIdentityFromPurchaseDetail(detail, {
    pncpVisibleTitle: pncpPage?.title ?? null,
    pncpHtml: pncpPage?.html ?? null
  });
  const caseName = buildOpportunityCaseName(detail);
  const agency =
    detail.orgaoEntidade?.razaoSocial ??
    detail.unidadeOrgao?.nomeUnidade ??
    "Órgão não informado";
  const editalNumber = publicIdentity.publicBiddingLabel ?? "Não identificado";
  const sessionDateResolution = pickSessionDate(detail);
  const sessionDate = sessionDateResolution.value;
  const initialItems: PncpPurchaseItem[] = await withTimeout(
    fetchPncpPurchaseItems(parsedControl),
    3_500,
    [] as PncpPurchaseItem[]
  );

  if (initialItems.length > 0) {
    radarLogger.info("[proposal-assistant] PNCP items found during import.", {
      numeroControlePncp: control,
      itemCount: initialItems.length
    });
    await saveNormalizedOpportunityItems({
      opportunityId: control,
      source: "PNCP",
      rawItems: initialItems
    }).catch((error) => {
      radarLogger.warn("Failed to persist PNCP structured items during import.", {
        numeroControlePncp: control,
        error
      });
    });
  }

  if (sessionDateResolution.source === "fallback") {
    warnings.push(
      "PNCP nao informou data de disputa/abertura; a sessao foi registrada como data aproximada para permitir o cadastro."
    );
  } else if (sessionDateResolution.source === "closing") {
    warnings.push(
      "PNCP nao informou data de sessao; fim do recebimento de propostas usado como referencia operacional."
    );
  }

  const primaryAttachment = existingAttachmentCollection
    ? choosePrimaryPncpAttachment(existingAttachmentCollection)
    : null;
  if (primaryAttachment) {
    radarLogger.info("primaryAttachmentChosen", {
      editalId: control,
      primaryAttachment: {
        id: primaryAttachment.id,
        originalName: primaryAttachment.originalName,
        sanitizedName: primaryAttachment.sanitizedName,
        documentUrl: primaryAttachment.downloadUrl,
        priority: primaryAttachment.priority
      }
    });
  }

  const sourceReferences = buildSourceReferences(
    detail,
    initialFiles,
    existingAttachmentCollection,
    initialItems
  );
  const analysis = await createAnalysis(input.userId, {
    kind: "OPPORTUNITY_SCOUT",
    caseName,
    agency,
    editalNumber,
    publicBiddingLabel: publicIdentity.publicBiddingLabel,
    publicBiddingNumber: publicIdentity.publicBiddingNumber,
    publicBiddingYear: publicIdentity.publicBiddingYear,
    publicBiddingModality: publicIdentity.publicBiddingModality,
    publicBiddingType: publicIdentity.publicBiddingType,
    publicBiddingIdentitySource: publicIdentity.source,
    publicBiddingIdentityConfidence: publicIdentity.confidence,
    pncpControlNumber: publicIdentity.pncpControlNumber ?? control,
    pncpVisibleTitle: pncpPage?.title ?? null,
    pncpEstimatedValue: detail.valorTotalEstimado ?? null,
    pncpProposalStartAt: detail.dataAberturaProposta,
    pncpProposalEndAt: detail.dataEncerramentoProposta,
    pncpDisputeMode: detail.modoDisputaNome ?? null,
    pncpPriceRegistration: normalizePncpPriceRegistration(detail.registroPreco),
    pncpBuyerName: detail.orgaoEntidade?.razaoSocial ?? null,
    pncpBuyerUnit: detail.unidadeOrgao?.nomeUnidade ?? null,
    pncpLocation: [detail.unidadeOrgao?.municipioNome, detail.unidadeOrgao?.ufSigla].filter(Boolean).join("/") || null,
    pncpRawData: detail as unknown as Prisma.InputJsonValue,
    sessionDate,
    competitorCnpj: parsedControl.cnpj,
    skipInitialReport: true,
    notes:
      input.notes ||
      "Caso originado pelo Radar de licitacoes com leitura automatica inicial.",
    sourceReferences
  });

  await persistPreliminaryPncpAnalysis({
    analysisId: analysis.id,
    detail,
    files: initialFiles,
    items: initialItems,
    sessionDate
  });

  await prisma.radarOpportunityIndex.update({
    where: {
      numeroControlePncp: control
    },
    data: {
      ...mapIdentityToRadarPersistence(publicIdentity),
      pncpVisibleTitle: pncpPage?.title ?? undefined,
      pncpEstimatedValue: detail.valorTotalEstimado ?? undefined,
      pncpProposalStartAt: parsePncpDateTime(detail.dataAberturaProposta) ?? undefined,
      pncpProposalEndAt: parsePncpDateTime(detail.dataEncerramentoProposta) ?? undefined,
      pncpDisputeMode: detail.modoDisputaNome ?? undefined,
      pncpPriceRegistration: normalizePncpPriceRegistration(detail.registroPreco) ?? undefined,
      pncpBuyerName: detail.orgaoEntidade?.razaoSocial ?? undefined,
      pncpBuyerUnit: detail.unidadeOrgao?.nomeUnidade ?? undefined,
      pncpLocation: [detail.unidadeOrgao?.municipioNome, detail.unidadeOrgao?.ufSigla].filter(Boolean).join("/") || undefined,
      pncpRawData: detail as unknown as Prisma.InputJsonValue
    }
  }).catch((error) => {
    radarLogger.warn("Failed to persist public bidding identity on radar index.", {
      numeroControlePncp: control,
      error
    });
  });

  void primeRadarOpportunityInBackground({
    userId: input.userId,
    analysisId: analysis.id,
    numeroControlePncp: control,
    pncpId: input.pncpId,
    ano: input.ano,
    sequencialCompra: input.sequencialCompra,
    sequencialArquivo: input.sequencialArquivo,
    detail,
    parsedControl,
    files: initialFiles,
    attachmentCollection: existingAttachmentCollection,
    items: initialItems,
    sessionDate,
    prefetched,
  });

  warnings.push(
    input.sequencialArquivo
      ? "Arquivo enviado para analise. O PNCP foi vinculado e o processamento documental continua em segundo plano."
      : "Licitacao enviada para analise. O PNCP foi vinculado e o processamento documental continua em segundo plano."
  );

  return {
    analysisId: analysis.id,
    importedFiles: 0,
    warnings: [...new Set(warnings)],
    pncpUrl: buildPncpOpportunityUrl(control),
    asyncProcessing: true
  };
}

export async function startRadarOpportunityAnalysis(input: {
  userId: string;
  numeroControlePNCP: string;
  pncpId?: string;
  ano?: number;
  sequencialCompra?: number;
  sequencialArquivo?: number;
  reanalyze?: boolean;
}): Promise<RadarAnalysisStartResult> {
  const inFlightKey = [
    input.userId,
    input.numeroControlePNCP.trim(),
    typeof input.sequencialArquivo === "number" ? String(input.sequencialArquivo) : "all",
    Boolean(input.reanalyze) ? "reanalyze" : "fresh"
  ].join(":");
  const inFlight = radarAnalysisStartInFlight.get(inFlightKey);

  if (inFlight) {
    return inFlight;
  }

  const promise = startRadarOpportunityAnalysisUnchecked(input).finally(() => {
    radarAnalysisStartInFlight.delete(inFlightKey);
  });
  radarAnalysisStartInFlight.set(inFlightKey, promise);

  return promise;
}

export async function resolveRadarAnalysisStatesForControls(input: {
  userId: string;
  numeroControlePncp: string[];
}) {
  const controls = [...new Set(input.numeroControlePncp.map((control) => control.trim()).filter(Boolean))];

  if (controls.length === 0) {
    return {} as Record<string, AnalysisPipelineStateForControl>;
  }

  const controlLookup = new Map(
    controls.map((control) => [control, buildPncpOpportunityUrl(control)] as const)
  );
  const candidates = await findRadarAnalysisStateCandidates({
    userId: input.userId,
    controls
  });
  const states: Record<string, AnalysisPipelineStateForControl> = {};

  for (const analysis of candidates) {
    for (const [control, pncpUrl] of controlLookup) {
      if (states[control]) {
        continue;
      }

      if (analysisSourceReferencesIncludePncpControl(analysis.sourceReferences, control, pncpUrl)) {
        const status = resolveRadarAnalysisPipelineStatus({
          opportunityPipelineStage: analysis.opportunityPipelineStage,
          opportunityAssessment: analysis.opportunityAssessment,
          extractedRequirements: analysis.hasExtractedRequirements ? [{}] : [],
          editalParsedDocuments: analysis.hasParsedDocuments ? [{}] : [],
          activeDocumentJobCount: analysis.activeDocumentJobCount,
          updatedAt: analysis.updatedAt
        });

        if (!isAnalyzedRadarPipelineStatus(status)) {
          continue;
        }

        states[control] = {
          analysisId: analysis.id,
          status
        };
      }
    }
  }

  return states;
}

type RadarAnalysisStateCandidate = {
  id: string;
  sourceReferences: Prisma.JsonValue;
  opportunityPipelineStage: string | null;
  updatedAt: Date;
  opportunityAssessment: {
    strategyActions: Prisma.JsonValue | null;
  } | null;
  hasExtractedRequirements: boolean;
  hasParsedDocuments: boolean;
  activeDocumentJobCount: number;
};

type RadarAnalysisStateCandidateRow = {
  id: string;
  sourceReferences: Prisma.JsonValue;
  opportunityPipelineStage: string | null;
  updatedAt: Date;
  strategyActions: Prisma.JsonValue | null;
  hasExtractedRequirements: boolean;
  hasParsedDocuments: boolean;
  activeDocumentJobCount: bigint | number;
};

function escapeSqlLikePattern(value: string) {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`);
}

async function findRadarAnalysisStateCandidates(input: {
  userId: string;
  controls: string[];
}): Promise<RadarAnalysisStateCandidate[]> {
  const referencePredicates = input.controls.flatMap((control) => {
    const escapedControl = `%${escapeSqlLikePattern(control)}%`;
    const escapedUrl = `%${escapeSqlLikePattern(buildPncpOpportunityUrl(control))}%`;

    return [
      Prisma.sql`a."sourceReferences"::text LIKE ${escapedControl} ESCAPE '\\'`,
      Prisma.sql`a."sourceReferences"::text LIKE ${escapedUrl} ESCAPE '\\'`
    ];
  });

  if (referencePredicates.length === 0) {
    return [];
  }

  const rows = await prisma.$queryRaw<RadarAnalysisStateCandidateRow[]>(Prisma.sql`
    SELECT
      a."id",
      a."sourceReferences",
      a."opportunityPipelineStage"::text AS "opportunityPipelineStage",
      a."updatedAt",
      oa."strategyActions",
      EXISTS (
        SELECT 1
        FROM "ExtractedRequirement" er
        WHERE er."analysisId" = a."id"
        LIMIT 1
      ) AS "hasExtractedRequirements",
      EXISTS (
        SELECT 1
        FROM "EditalParsedDocument" epd
        WHERE epd."analysisId" = a."id"
        LIMIT 1
      ) AS "hasParsedDocuments",
      (
        SELECT COUNT(*)
        FROM "DocumentIngestionJob" dij
        WHERE dij."analysisId" = a."id"
          AND dij."status" IN ('QUEUED', 'PROCESSING', 'RETRY')
      ) AS "activeDocumentJobCount"
    FROM "Analysis" a
    LEFT JOIN "OpportunityAssessment" oa ON oa."analysisId" = a."id"
    WHERE a."userId" = ${input.userId}
      AND a."kind"::text = 'OPPORTUNITY_SCOUT'
      AND (a."opportunityPipelineStage" IS NULL OR a."opportunityPipelineStage"::text <> 'DESCARTADA')
      AND a."sourceReferences" IS NOT NULL
      AND (${Prisma.join(referencePredicates, " OR ")})
    ORDER BY a."createdAt" DESC
    LIMIT ${Math.min(Math.max(input.controls.length * 4, 80), 400)}
  `);

  return rows.map((row) => ({
    id: row.id,
    sourceReferences: row.sourceReferences,
    opportunityPipelineStage: row.opportunityPipelineStage,
    updatedAt: row.updatedAt,
    opportunityAssessment: row.strategyActions == null ? null : { strategyActions: row.strategyActions },
    hasExtractedRequirements: row.hasExtractedRequirements,
    hasParsedDocuments: row.hasParsedDocuments,
    activeDocumentJobCount: Number(row.activeDocumentJobCount)
  }));
}

type AnalysisPipelineStateForControl = {
  analysisId: string;
  status: Exclude<RadarAnalysisPipelineStatus, "NOT_ANALYZED">;
};

export type RadarAnalysisStatusResult = {
  analysisId: string;
  pipelineStatus: RadarAnalysisPipelineStatus;
  lifecycleStatus: "processing" | "completed" | "completed_preliminary" | "failed";
  analysisRunId: string | null;
  jobId: string | null;
  reportSource: RadarAnalysisReportSource;
  reportReady: boolean;
  pdfAvailable: boolean;
  reportUrl: string;
  pdfUrl: string | null;
  decision: string | null;
  summary: string | null;
  professionalReport: Record<string, unknown> | null;
  analysisDocumentBundle: Record<string, unknown> | null;
  updatedAt: string;
};

function hasStoredAiLabArtifacts(status: Pick<RadarAnalysisStatusResult, "analysisRunId" | "pdfAvailable" | "professionalReport" | "analysisDocumentBundle">) {
  return hasCompleteRadarAiLabReport({
    analysisRunId: status.analysisRunId,
    pdfAvailable: status.pdfAvailable,
    professionalReport: status.professionalReport,
    analysisDocumentBundle: status.analysisDocumentBundle
  });
}

function shouldReconcileRadarAnalysisWithAiLab(status: RadarAnalysisStatusResult) {
  if (status.reportSource === "ai_lab") {
    return false;
  }

  if (!status.reportReady && status.pipelineStatus !== "ANALYZED") {
    return false;
  }

  return !hasStoredAiLabArtifacts(status);
}

function pickPreferredRadarReportSnapshot(reports: Array<{ contentSnapshot: unknown }>) {
  const aiLabReport = reports.find((report) => {
    const aiInsight = readAiInsightFromSnapshot(report.contentSnapshot);
    const rawResponse = aiInsight?.aiLabRawResponse;
    const professionalReport =
      aiInsight?.aiLabProfessionalReport && isRecord(aiInsight.aiLabProfessionalReport)
        ? aiInsight.aiLabProfessionalReport
        : null;

    return hasCompleteRadarAiLabReport({
      analysisRunId: aiInsight?.aiLabAnalysisRunId,
      pdfAvailable: aiInsight?.aiLabPdfAvailable,
      professionalReport,
      analysisDocumentBundle: extractRadarAnalysisDocumentBundle({
        professionalReport,
        rawResponse: rawResponse ?? null
      })
    });
  });

  return aiLabReport?.contentSnapshot ?? reports[0]?.contentSnapshot ?? null;
}

async function buildRadarAnalysisStatusResult(input: {
  userId: string;
  analysisId: string;
}) {
  const analysis = await prisma.analysis.findUnique({
    where: {
      id: input.analysisId
    },
    select: {
      id: true,
      userId: true,
      kind: true,
      updatedAt: true,
      opportunityPipelineStage: true,
      generatedReports: {
        orderBy: {
          updatedAt: "desc"
        },
        take: 10,
        select: {
          contentSnapshot: true
        }
      },
      opportunityAssessment: {
        select: {
          strategyActions: true
        }
      },
      extractedRequirements: {
        select: {
          id: true
        },
        take: 1
      },
      editalParsedDocuments: {
        select: {
          id: true
        },
        take: 1
      }
    }
  });

  if (!analysis || analysis.userId !== input.userId || analysis.kind !== "OPPORTUNITY_SCOUT") {
    return null;
  }

  const activeDocumentJobCount = await prisma.documentIngestionJob.count({
    where: {
      analysisId: input.analysisId,
      status: {
        in: ["QUEUED", "PROCESSING", "RETRY"]
      }
    }
  });

  const pipelineStatus = resolveRadarAnalysisPipelineStatus({
    opportunityPipelineStage: analysis.opportunityPipelineStage,
    opportunityAssessment: analysis.opportunityAssessment,
    extractedRequirements: analysis.extractedRequirements,
    editalParsedDocuments: analysis.editalParsedDocuments,
    activeDocumentJobCount,
    updatedAt: analysis.updatedAt
  });

  const latestSnapshot = pickPreferredRadarReportSnapshot(analysis.generatedReports);
  const reportSnapshot = latestSnapshot ? parseReportSnapshot(latestSnapshot) : null;
  const aiInsight = latestSnapshot ? readAiInsightFromSnapshot(latestSnapshot) : null;
  const rawResponse = aiInsight?.aiLabRawResponse;
  const professionalReport =
    aiInsight?.aiLabProfessionalReport && isRecord(aiInsight.aiLabProfessionalReport)
      ? aiInsight.aiLabProfessionalReport
      : null;
  const analysisRunId = extractRadarAnalysisRunId({
    aiLabAnalysisRunId: aiInsight?.aiLabAnalysisRunId,
    aiLabRawResponse: rawResponse
  });
  const jobId = extractRadarJobId(rawResponse ?? null);
  const analysisDocumentBundle = extractRadarAnalysisDocumentBundle({
    professionalReport,
    rawResponse
  });
  const decision =
    aiInsight?.finalDecision?.decision ??
    reportSnapshot?.opportunity?.finalDecision?.decision ??
    null;
  const summary =
    aiInsight?.finalDecision?.summary ??
    aiInsight?.executiveSummary ??
    reportSnapshot?.opportunity?.finalDecision?.summary ??
    null;
  const hasGeneratedReport = Boolean(latestSnapshot);
  const reportReady = Boolean(latestSnapshot);
  const pdfAvailable = Boolean(aiInsight?.aiLabPdfAvailable || analysisRunId || professionalReport);
  const reportSource = resolveRadarAnalysisReportSource({
    reportReady,
    hasGeneratedReport,
    pdfAvailable,
    analysisRunId,
    professionalReport,
    analysisDocumentBundle
  });
  const lifecycleStatus =
    reportSource === "ai_lab"
      ? "completed"
      : reportReady
        ? "completed_preliminary"
        : "processing";

  return {
    analysisId: analysis.id,
    pipelineStatus,
    lifecycleStatus,
    analysisRunId,
    jobId,
    reportSource,
    reportReady,
    pdfAvailable,
    reportUrl: `/opportunities/${analysis.id}/report`,
    pdfUrl: reportSource === "ai_lab" && pdfAvailable ? `/api/analyses/${analysis.id}/ai-lab-report.pdf` : null,
    decision,
    summary,
    professionalReport,
    analysisDocumentBundle,
    updatedAt: analysis.updatedAt.toISOString()
  } satisfies RadarAnalysisStatusResult;
}

export async function getRadarAnalysisStatus(input: {
  userId: string;
  analysisId: string;
}, options?: { allowReconcile?: boolean }): Promise<RadarAnalysisStatusResult | null> {
  const status = await buildRadarAnalysisStatusResult(input);

  if (!status) {
    return null;
  }

  if (options?.allowReconcile === false || !shouldReconcileRadarAnalysisWithAiLab(status)) {
    return status;
  }

  radarLogger.info("Reconciling incomplete radar analysis with AI Lab.", {
    analysisId: status.analysisId,
    pipelineStatus: status.pipelineStatus,
    lifecycleStatus: status.lifecycleStatus,
    reportSource: status.reportSource,
    analysisRunId: status.analysisRunId,
    jobId: status.jobId,
    hasProfessionalReport: hasNonEmptyRecord(status.professionalReport),
    hasAnalysisDocumentBundle: hasNonEmptyRecord(status.analysisDocumentBundle),
    pdfAvailable: status.pdfAvailable
  });

  await refreshReport(input.userId, input.analysisId, {
    aiMode: "AI_ONLY",
    requireAiInsight: false,
    aiLabResponseSource: "status-reconciliation"
  }).catch((error) => {
    radarLogger.warn("Radar status reconciliation with AI Lab failed.", {
      analysisId: input.analysisId,
      error
    });
  });

  return buildRadarAnalysisStatusResult(input);
}

async function startRadarOpportunityAnalysisUnchecked(input: {
  userId: string;
  numeroControlePNCP: string;
  pncpId?: string;
  ano?: number;
  sequencialCompra?: number;
  sequencialArquivo?: number;
  reanalyze?: boolean;
}): Promise<RadarAnalysisStartResult> {
  const control = input.numeroControlePNCP.trim();
  const parsedControl = parseNumeroControlePncp(control);
  const selectedFileOnly =
    typeof input.sequencialArquivo === "number" ? Math.trunc(input.sequencialArquivo) : undefined;

  if (!parsedControl) {
    throw new AppError({
      message: "Numero de controle oficial invalido para analise.",
      code: "ANALYSIS_START_INVALID_EDITAL",
      statusCode: 400,
      exposeMessage: true
    });
  }

  const existing = selectedFileOnly
    ? null
    : await findExistingRadarAnalysis({
        userId: input.userId,
        numeroControlePncp: control
      });

  if (existing) {
    const status = resolveFreshRadarAnalysisPipelineStatus(existing);

    if (status === "PROCESSING") {
      return {
        editalId: control,
        analysisId: existing.id,
        status,
        message: "Este edital ja esta em analise."
      };
    }

    if (!input.reanalyze) {
      return {
        editalId: control,
        analysisId: existing.id,
        status,
        message: "Este edital ja possui analise."
      };
    }

    void rerunAnalysis(input.userId, existing.id).catch((error) => {
      radarLogger.error("Radar reanalysis failed after explicit start request.", {
        analysisId: existing.id,
        numeroControlePncp: control,
        error
      });
    });

    return {
      editalId: control,
      analysisId: existing.id,
      status: "PROCESSING",
      message: "Edital reenviado para analise."
    };
  }

  const imported = await importRadarOpportunity({
    userId: input.userId,
    numeroControlePncp: control,
    pncpId: input.pncpId,
    ano: input.ano,
    sequencialCompra: input.sequencialCompra,
    sequencialArquivo: selectedFileOnly
  });

  return {
    editalId: control,
    analysisId: imported.analysisId,
    status: imported.asyncProcessing ? "PROCESSING" : "ANALYZED",
    message: selectedFileOnly ? "Arquivo enviado para analise." : "Edital enviado para analise."
  };
}

async function findExistingRadarAnalysis(input: {
  userId: string;
  numeroControlePncp: string;
}) {
  const pncpUrl = buildPncpOpportunityUrl(input.numeroControlePncp);
  const candidates = await prisma.analysis.findMany({
    where: {
      userId: input.userId,
      kind: "OPPORTUNITY_SCOUT",
      opportunityPipelineStage: {
        not: "DESCARTADA"
      },
      sourceReferences: {
        not: Prisma.JsonNull
      }
    },
    orderBy: {
      createdAt: "desc"
    },
    take: 500,
    include: {
      opportunityAssessment: {
        // Only strategyActions is needed by isPreliminaryOpportunityAssessment.
        // Excluding all other Json fields (itemsSnapshot, pricingInsights, etc.)
        // avoids loading MBs of data across 500 analyses.
        select: {
          strategyActions: true
        }
      },
      extractedRequirements: {
        select: {
          id: true
        },
        take: 1
      },
      editalParsedDocuments: {
        select: {
          id: true
        },
        take: 1
      }
    }
  });

  return (
    candidates.find((analysis) =>
      analysisSourceReferencesIncludePncpControl(
        analysis.sourceReferences,
        input.numeroControlePncp,
        pncpUrl
      )
    ) ?? null
  );
}

function resolveRadarAnalysisPipelineStatus(input: {
  opportunityPipelineStage?: string | null;
  opportunityAssessment: unknown | null;
  extractedRequirements: unknown[];
  editalParsedDocuments: unknown[];
  activeDocumentJobCount?: number;
  updatedAt?: Date | string | null;
}): RadarAnalysisPipelineStatus {
  if (input.opportunityPipelineStage === "DESCARTADA") {
    return "NOT_ANALYZED";
  }

  if (
    input.extractedRequirements.length > 0 ||
    input.editalParsedDocuments.length > 0
  ) {
    return "ANALYZED";
  }

  if (input.opportunityAssessment && !isPreliminaryOpportunityAssessment(input.opportunityAssessment)) {
    return "ANALYZED";
  }

  if ((input.activeDocumentJobCount ?? 0) > 0) {
    return "PROCESSING";
  }

  const updatedAt = input.updatedAt ? new Date(input.updatedAt).getTime() : NaN;
  if (
    Number.isFinite(updatedAt) &&
    Date.now() - updatedAt <= radarAnalysisProcessingFreshWindowMs
  ) {
    return "PROCESSING";
  }

  return "NOT_ANALYZED";
}

function isAnalyzedRadarPipelineStatus(
  status: RadarAnalysisPipelineStatus
): status is Exclude<RadarAnalysisPipelineStatus, "NOT_ANALYZED"> {
  return status !== "NOT_ANALYZED";
}

function resolveFreshRadarAnalysisPipelineStatus(input: {
  opportunityPipelineStage?: string | null;
  opportunityAssessment: unknown | null;
  extractedRequirements: unknown[];
  editalParsedDocuments: unknown[];
}): Exclude<RadarAnalysisPipelineStatus, "NOT_ANALYZED"> {
  const status = resolveRadarAnalysisPipelineStatus({
    ...input,
    updatedAt: new Date()
  });

  if (isAnalyzedRadarPipelineStatus(status)) {
    return status;
  }

  return "PROCESSING";
}

function isPreliminaryOpportunityAssessment(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const strategyActions = (value as { strategyActions?: unknown }).strategyActions;
  if (!Array.isArray(strategyActions)) {
    return false;
  }

  return strategyActions.some((item) => String(item).trim().toLowerCase() === "analysis_stage:preliminary");
}

function analysisSourceReferencesIncludePncpControl(
  sourceReferences: Prisma.JsonValue,
  numeroControlePncp: string,
  pncpUrl: string
) {
  if (!Array.isArray(sourceReferences)) {
    return false;
  }

  return sourceReferences.some((reference) => {
    if (!reference || typeof reference !== "object" || Array.isArray(reference)) {
      return false;
    }

    const url = "url" in reference ? String(reference.url ?? "") : "";

    return url === pncpUrl || url.includes(numeroControlePncp);
  });
}

async function processRadarImportDocumentsInBackground(input: {
  userId: string;
  analysisId: string;
  numeroControlePncp: string;
  pncpId?: string;
  ano?: number;
  sequencialCompra?: number;
  sequencialArquivo?: number;
  files: PncpFileReference[];
  prefetched: RadarPrefetchEntry | null;
  skipSourceUrls?: string[];
}) {
  const warnings: string[] = [];
  let importedFiles = 0;
  const prefetchedSourceUrls = new Set<string>();
  const skippedSourceUrls = new Set(input.skipSourceUrls ?? []);

  try {
    // ─── Fast path: let AI Lab download and analyze directly from PNCP ────────
    // This eliminates ~30-60s of download + re-upload overhead.
    if (serverEnv.AI_LAB_ENABLED) {
      try {
        const userRecord = await prisma.user.findUnique({
          where: { id: input.userId },
          select: { aiLabApiKey: true, name: true, email: true }
        });

        const aiLabKey = await getOrProvisionAiLabKey({
          userId: input.userId,
          userName: userRecord?.name ?? "",
          userEmail: userRecord?.email ?? "",
          plan: "FREE",
          currentKey: userRecord?.aiLabApiKey ?? null
        });

        if (aiLabKey) {
          radarLogger.info("Radar: trying fast path via AI Lab analyze-pncp.", {
            analysisId: input.analysisId,
            numeroControlePncp: input.numeroControlePncp,
          });

          const pncpResult = await analyzePncpDirectly({
            apiKey: aiLabKey,
            numeroControlePNCP: input.numeroControlePncp,
            pncpId: input.pncpId,
            ano: input.ano,
            sequencialCompra: input.sequencialCompra,
            sequencialArquivo: input.sequencialArquivo,
            analysisId: input.analysisId,
          });

          if (pncpResult?.result) {
            radarLogger.info("Radar: fast path succeeded via AI Lab analyze-pncp.", {
              analysisId: input.analysisId,
              numeroControlePncp: input.numeroControlePncp,
              aiLabStatus: pncpResult.status,
              jobId: pncpResult.jobId ?? null,
              analysisRunId:
                typeof pncpResult.result.analysisRunId === "string" ? pncpResult.result.analysisRunId : null,
              pdfAvailable: pncpResult.result.pdfAvailable ?? false,
              hasProfessionalReport: Boolean(pncpResult.result.professionalReport)
            });

            // Refresh the report with the AI Lab result already available
            await refreshReport(input.userId, input.analysisId, {
              aiMode: "AI_ONLY",
              requireAiInsight: false,
              precomputedAiLabResult: {
                ...pncpResult.result,
                jobId: pncpResult.jobId ?? pncpResult.result.jobId ?? null,
                status: pncpResult.status
              },
              aiLabResponseSource: "radar-fast-path"
            });

            await createUserNotification({
              userId: input.userId,
              type: "ANALYSIS_UPDATED",
              title: "Analise do edital concluida",
              message: "A leitura do edital terminou. Clique para abrir o relatório completo.",
              linkUrl: `/opportunities/${input.analysisId}/report`,
              metadata: {
                popup: "analysis-ready",
                analysisId: input.analysisId,
                numeroControlePncp: input.numeroControlePncp
              }
            });
            return;
          }

          radarLogger.info("Radar: fast path returned no result, falling back to local download.", {
            analysisId: input.analysisId,
            numeroControlePncp: input.numeroControlePncp,
          });
        }
      } catch (fastPathError) {
        radarLogger.warn("Radar: fast path failed, falling back to local download.", {
          analysisId: input.analysisId,
          numeroControlePncp: input.numeroControlePncp,
          error: fastPathError
        });
      }
    }

    // ─── Fallback: download files locally and send to AI Lab ──────────────────
    for (const prefetchedDocument of input.prefetched?.documents ?? []) {
      if (skippedSourceUrls.has(prefetchedDocument.sourceFile.url)) {
        continue;
      }

      prefetchedSourceUrls.add(prefetchedDocument.sourceFile.url);
      importedFiles += await ingestPrefetchedRadarDocument({
        userId: input.userId,
        analysisId: input.analysisId,
        numeroControlePncp: input.numeroControlePncp,
        document: prefetchedDocument,
        warnings
      });
    }

    const remainingDownloadLimit = input.prefetched
      ? Math.max(0, radarImportMaxDocumentsWhenPrefetched - prefetchedSourceUrls.size)
      : maxDocumentsToDownload;
    const filesToDownload = input.files
      .slice()
      .sort((left, right) => scorePncpFileForEditalDiscovery(right) - scorePncpFileForEditalDiscovery(left))
      .filter((file) => !prefetchedSourceUrls.has(file.url) && !skippedSourceUrls.has(file.url))
      .slice(0, remainingDownloadLimit);
    const tempRoot = await mkdtemp(path.join(os.tmpdir(), "licitacheck-radar-"));

    try {
      for (const file of filesToDownload) {
        if (!file.url) {
          continue;
        }

        importedFiles += await ingestRadarDownloadedFile({
          userId: input.userId,
          analysisId: input.analysisId,
          numeroControlePncp: input.numeroControlePncp,
          file,
          tempRoot,
          warnings
        });
      }
    } finally {
      await rm(tempRoot, { recursive: true, force: true }).catch(() => undefined);
    }

    try {
      await rerunAnalysis(input.userId, input.analysisId);
    } catch (error) {
      await markRadarEnrichmentFailed(input.analysisId, "analysis_stage:failed_enrichment");
      radarLogger.error("Radar import analysis rerun failed after background document processing.", {
        analysisId: input.analysisId,
        numeroControlePncp: input.numeroControlePncp,
        importedFiles,
        error
      });
      try {
        const report = await refreshReport(input.userId, input.analysisId, {
          aiMode: "AI_ONLY",
          requireAiInsight: false
        });

        if (report) {
          radarLogger.info("Radar import report refreshed after local rerun failure.", {
            analysisId: input.analysisId,
            numeroControlePncp: input.numeroControlePncp,
            importedFiles
          });
        }
      } catch (reportError) {
        radarLogger.warn("Radar import report refresh failed after local rerun failure.", {
          analysisId: input.analysisId,
          numeroControlePncp: input.numeroControlePncp,
          importedFiles,
          error: reportError
        });
      }
      return;
    }

    radarLogger.info("Radar import background processing completed.", {
      analysisId: input.analysisId,
      numeroControlePncp: input.numeroControlePncp,
      importedFiles,
      warnings: [...new Set(warnings)]
    });

    await createUserNotification({
      userId: input.userId,
      type: "ANALYSIS_UPDATED",
      title: "Analise do edital concluida",
      message: "A leitura do edital terminou. Clique para abrir o relatório completo.",
      linkUrl: `/opportunities/${input.analysisId}/report`,
      metadata: {
        popup: "analysis-ready",
        analysisId: input.analysisId,
        numeroControlePncp: input.numeroControlePncp
      }
    });
  } catch (error) {
    await markRadarEnrichmentFailed(input.analysisId, "analysis_stage:failed_enrichment");
    radarLogger.error("Radar import background processing failed.", {
      analysisId: input.analysisId,
      numeroControlePncp: input.numeroControlePncp,
      importedFiles,
      error
    });
  }
}

async function markRadarEnrichmentFailed(analysisId: string, stageMarker: string) {
  const assessment = await prisma.opportunityAssessment.findUnique({
    where: {
      analysisId
    },
    select: {
      strategyActions: true
    }
  });
  const currentActions = Array.isArray(assessment?.strategyActions)
    ? assessment.strategyActions.map((item) => String(item))
    : [];

  await prisma.opportunityAssessment.updateMany({
    where: {
      analysisId
    },
    data: {
      strategyActions: [stageMarker, "Validação documental pendente; tentativa automática será refeita.", ...currentActions] as Prisma.InputJsonValue,
      technicalQualificationNote:
        "Validação do edital pendente. A pré-análise PNCP permanece disponível e o enriquecimento documental pode ser reprocessado."
    }
  });
}

async function ingestPrimaryRadarAttachmentBeforeReturning(input: {
  userId: string;
  analysisId: string;
  numeroControlePncp: string;
  primaryAttachment: PncpPersistedAttachment | null;
  prefetched: RadarPrefetchEntry | null;
}) {
  const warnings: string[] = [];
  const processedSourceUrls = new Set<string>();
  let importedFiles = 0;

  const primaryAttachment = input.primaryAttachment;
  const primaryUrl = primaryAttachment?.downloadUrl?.trim();
  if (!primaryAttachment || !primaryUrl) {
    return {
      importedFiles,
      warnings,
      processedSourceUrls
    };
  }

  const prefetchedMatches =
    input.prefetched?.documents.filter((document) => document.sourceFile.url === primaryUrl) ?? [];

  for (const document of prefetchedMatches) {
    importedFiles += await ingestPrefetchedRadarDocument({
      userId: input.userId,
      analysisId: input.analysisId,
      numeroControlePncp: input.numeroControlePncp,
      document,
      warnings
    });
  }

  if (importedFiles === 0) {
    const tempRoot = await mkdtemp(path.join(os.tmpdir(), "licitacheck-radar-primary-"));

    try {
      importedFiles += await ingestRadarDownloadedFile({
        userId: input.userId,
        analysisId: input.analysisId,
        numeroControlePncp: input.numeroControlePncp,
        file: mapPersistedAttachmentToPncpFileReference(primaryAttachment),
        tempRoot,
        warnings
      });
    } finally {
      await rm(tempRoot, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  if (importedFiles > 0) {
    processedSourceUrls.add(primaryUrl);

    try {
      await rerunAnalysis(input.userId, input.analysisId);
    } catch (error) {
      warnings.push("O edital principal foi salvo, mas a reanalise inicial nao concluiu nesta etapa.");
      radarLogger.error("Primary radar attachment rerun failed.", {
        analysisId: input.analysisId,
        numeroControlePncp: input.numeroControlePncp,
        primaryUrl,
        error
      });
    }
  }

  return {
    importedFiles,
    warnings,
    processedSourceUrls
  };
}

async function ingestPrefetchedRadarDocument(input: {
  userId: string;
  analysisId: string;
  numeroControlePncp: string;
  document: RadarPrefetchedDocument;
  warnings: string[];
}) {
  await updatePncpAttachmentDownloadState({
    editalId: input.numeroControlePncp,
    downloadUrl: input.document.sourceFile.url,
    status: "DOWNLOADING"
  });

  const mimeType = inferMimeType(
    input.document.fileName,
    input.document.contentType,
    input.document.buffer
  );

  if (!isSupportedUploadMimeType(mimeType)) {
    return 0;
  }

  try {
    const created = await ingestDocumentFromBuffer({
      userId: input.userId,
      analysisId: input.analysisId,
      bucket: inferDocumentBucket(input.document.sourceFile, input.document.fileName),
      originalName: input.document.fileName,
      mimeType,
      buffer: input.document.buffer
    });
    await updatePncpAttachmentDownloadState({
      editalId: input.numeroControlePncp,
      downloadUrl: input.document.sourceFile.url,
      status: "DOWNLOADED",
      storageKey: created.storagePath,
      filePath: created.storagePath,
      uploadedDocumentId: created.id,
      mimeType: created.mimeType
    });
    radarLogger.info("documentLinkedToAnalysis", {
      editalId: input.numeroControlePncp,
      analysisId: input.analysisId,
      documentUrl: input.document.sourceFile.url,
      uploadedDocumentId: created.id,
      storageKey: created.storagePath
    });
    return 1;
  } catch (error) {
    input.warnings.push(`Arquivo ignorado por validação: ${input.document.fileName}`);
    await updatePncpAttachmentDownloadState({
      editalId: input.numeroControlePncp,
      downloadUrl: input.document.sourceFile.url,
      status: "FAILED",
      error: error instanceof Error ? error.message : "Falha ao ingerir arquivo."
    });
    radarLogger.warn("Prefetched radar file ingestion failed.", {
      analysisId: input.analysisId,
      fileName: input.document.fileName,
      error
    });
    return 0;
  }
}

async function ingestRadarDownloadedFile(input: {
  userId: string;
  analysisId: string;
  numeroControlePncp: string;
  file: PncpFileReference;
  tempRoot: string;
  warnings: string[];
}) {
  if (!input.file.url) {
    return 0;
  }

  let importedFiles = 0;

  radarLogger.info("downloadAttempted", {
    editalId: input.numeroControlePncp,
    analysisId: input.analysisId,
    documentUrl: input.file.url,
    originalName: input.file.titulo ?? null
  });
  await updatePncpAttachmentDownloadState({
    editalId: input.numeroControlePncp,
    downloadUrl: input.file.url,
    status: "DOWNLOADING"
  });
  const downloaded = await downloadPncpFile(input.file.url, input.file.titulo);
  if (!downloaded) {
    input.warnings.push(`Falha ao baixar arquivo: ${input.file.titulo ?? input.file.url}`);
    await updatePncpAttachmentDownloadState({
      editalId: input.numeroControlePncp,
      downloadUrl: input.file.url,
      status: "FAILED",
      error: "download_returned_null"
    });
    return 0;
  }

  radarLogger.info("downloadSucceeded", {
    editalId: input.numeroControlePncp,
    analysisId: input.analysisId,
    documentUrl: input.file.url,
    fileName: downloaded.fileName,
    bytes: downloaded.buffer.byteLength,
    contentType: downloaded.contentType
  });

  const flattenedFiles = await normalizeDownloadedFile(downloaded, input.tempRoot, input.warnings);
  for (const flattened of flattenedFiles) {
    const mimeType = inferMimeType(flattened.fileName, flattened.contentType, flattened.buffer);

    if (!isSupportedUploadMimeType(mimeType)) {
      continue;
    }

    try {
      const created = await ingestDocumentFromBuffer({
        userId: input.userId,
        analysisId: input.analysisId,
        bucket: inferDocumentBucket(input.file, flattened.fileName),
        originalName: flattened.fileName,
        mimeType,
        buffer: flattened.buffer
      });
      await updatePncpAttachmentDownloadState({
        editalId: input.numeroControlePncp,
        downloadUrl: input.file.url,
        status: "DOWNLOADED",
        storageKey: created.storagePath,
        filePath: created.storagePath,
        uploadedDocumentId: created.id,
        mimeType: created.mimeType
      });
      radarLogger.info("documentLinkedToAnalysis", {
        editalId: input.numeroControlePncp,
        analysisId: input.analysisId,
        documentUrl: input.file.url,
        uploadedDocumentId: created.id,
        storageKey: created.storagePath
      });
      importedFiles += 1;
    } catch (error) {
      input.warnings.push(`Arquivo ignorado por validação: ${flattened.fileName}`);
      await updatePncpAttachmentDownloadState({
        editalId: input.numeroControlePncp,
        downloadUrl: input.file.url,
        status: "FAILED",
        error: error instanceof Error ? error.message : "Falha ao ingerir arquivo."
      });
      radarLogger.warn("Radar file ingestion failed.", {
        analysisId: input.analysisId,
        fileName: flattened.fileName,
        error
      });
    }
  }

  return importedFiles;
}

function mapPurchaseDetailToRadarOpportunity(
  detail: PncpPurchaseDetail,
  options?: {
    objectSummaryLimit?: number;
    fallbackControl?: string;
  }
): RadarOpportunity {
  const controlNumber = (detail.numeroControlePNCP ?? options?.fallbackControl ?? "").trim();
  const summaryLimit =
    Number.isFinite(Number(options?.objectSummaryLimit)) && Number(options?.objectSummaryLimit) > 0
      ? Math.trunc(Number(options?.objectSummaryLimit))
      : 420;
  const normalizedObject = normalizeOpportunityObject(detail.objetoCompra ?? "", {
    modality: detail.modalidadeNome,
    publicBiddingLabel: detail.numeroCompra ?? null
  });
  const publicIdentity = resolvePublicIdentityFromPurchaseDetail(detail);

  return {
    numeroControlePncp: controlNumber,
    source: "PNCP",
    confidence: "HIGH",
    procurementNumber: detail.numeroCompra ?? null,
    publicBiddingLabel: publicIdentity.publicBiddingLabel,
    publicBiddingNumber: publicIdentity.publicBiddingNumber,
    publicBiddingYear: publicIdentity.publicBiddingYear,
    publicBiddingModality: publicIdentity.publicBiddingModality,
    publicBiddingType: publicIdentity.publicBiddingType,
    publicBiddingIdentitySource: publicIdentity.source,
    publicBiddingIdentityConfidence: publicIdentity.confidence,
    pncpControlNumber: publicIdentity.pncpControlNumber ?? controlNumber,
    pncpVisibleTitle: null,
    caseName: buildOpportunityCaseName(detail),
    agency:
      detail.orgaoEntidade?.razaoSocial ?? detail.unidadeOrgao?.nomeUnidade ?? "Orgao nao informado",
    uf: detail.unidadeOrgao?.ufSigla ?? null,
    city: detail.unidadeOrgao?.municipioNome ?? null,
    modality: detail.modalidadeNome ?? null,
    objectRaw: normalizedObject.raw || null,
    objectClean: normalizedObject.clean,
    objectSummary: normalizedObject.summary.slice(0, summaryLimit),
    objectCategory: normalizedObject.category ?? null,
    objectSubtype: normalizedObject.subtype ?? null,
    objectRemovedPrefix: normalizedObject.removedPrefix ?? null,
    estimatedValue: typeof detail.valorTotalEstimado === "number" ? detail.valorTotalEstimado : null,
    publishedAt: detail.dataPublicacaoPncp ?? null,
    openingAt: detail.dataAberturaProposta ?? null,
    closingAt: detail.dataEncerramentoProposta ?? null,
    status: sanitizePublicStatus(detail.situacaoCompraNome),
    pncpUrl: buildPncpOpportunityUrl(controlNumber),
    sourceUrl: buildPncpOpportunityUrl(controlNumber),
    sourceRawText: normalizedObject.raw || null,
    externalProcessNumber: normalizeTextOrNull(detail.processo ?? detail.numeroCompra),
    externalPortalName: "PNCP",
    editalAvailable: true,
    possibleDuplicateOf: null,
    duplicateCandidate: false,
    duplicateReason: null,
    duplicateScore: null,
    portalStatus: "PENDING",
    portalSourceName: null,
    portalSourceUrl: null,
    portalRawMetadata: null,
    portalEnrichedAt: null,
    enrichmentCandidate: null,
    enrichmentError: null,
    normalizedItemCount: 0,
    normalizedItemsEstimatedTotalValue: null,
    normalizedItemsQuality: null,
    processingStage: "BASIC",
    lastProcessedAt: new Date().toISOString(),
    processUrl: normalizeSafeExternalUrl(detail.linkProcessoEletronico ?? detail.linkSistemaOrigem)
  };
}

function parseLooseNumber(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value !== "string") {
    return null;
  }

  const compact = value.trim().replace(/\s+/g, "");

  if (!compact) {
    return null;
  }

  const normalized = compact
    .replace(/[Rr]\$/g, "")
    .replace(/[^0-9,.\-]/g, "");

  if (!normalized) {
    return null;
  }

  const hasComma = normalized.includes(",");
  const hasDot = normalized.includes(".");
  let candidate = normalized;

  if (hasComma && hasDot) {
    candidate = normalized.replace(/\./g, "").replace(",", ".");
  } else if (hasComma) {
    candidate = normalized.replace(",", ".");
  } else {
    candidate = normalized;
  }

  const parsed = Number(candidate);

  if (!Number.isFinite(parsed)) {
    return null;
  }

  return parsed;
}

function normalizeTextOrNull(value: unknown) {
  const raw =
    typeof value === "string"
      ? value
      : typeof value === "number" || typeof value === "boolean"
        ? String(value)
        : "";
  const clean = stripHtmlToText(raw).replace(/\s+/g, " ").trim();
  return clean || null;
}

function collectItemReference(
  results: PncpPurchaseItemResult[]
): RadarOpportunityItemReference | null {
  if (results.length === 0) {
    return null;
  }

  const unitValues = results
    .map((result) => parseLooseNumber(result.valorUnitarioHomologado))
    .filter((value): value is number => value !== null);
  const uniqueSuppliers = new Set(
    results
      .map((result) => (result.niFornecedor ?? result.nomeRazaoSocialFornecedor ?? "").trim())
      .filter((value) => value.length > 0)
  );
  const resultDates = results
    .map((result) => parsePncpDateTime(result.dataResultado))
    .filter((value): value is Date => value instanceof Date && !Number.isNaN(value.getTime()))
    .sort((left, right) => right.getTime() - left.getTime());

  const averageUnitValue =
    unitValues.length > 0
      ? Number(
          (unitValues.reduce((accumulator, current) => accumulator + current, 0) / unitValues.length).toFixed(2)
        )
      : null;

  return {
    resultCount: results.length,
    suppliersCount: uniqueSuppliers.size,
    averageUnitValue,
    minimumUnitValue: unitValues.length > 0 ? Math.min(...unitValues) : null,
    maximumUnitValue: unitValues.length > 0 ? Math.max(...unitValues) : null,
    latestResultAt: resultDates[0]?.toISOString() ?? null
  };
}

function mapPurchaseItemToRadarDetailItem(
  item: PncpPurchaseItem,
  resultsByItemNumber: Map<number, PncpPurchaseItemResult[]>
): RadarOpportunityDetailItem | null {
  const itemNumberRaw = parseLooseNumber(item.numeroItem);
  const itemNumber = itemNumberRaw != null ? Math.trunc(itemNumberRaw) : null;
  const quantity = parseLooseNumber(item.quantidade);
  const estimatedUnitValue = parseLooseNumber(item.valorUnitarioEstimado);
  const parsedEstimatedTotalValue = parseLooseNumber(item.valorTotal);
  const fallbackTotalValue =
    quantity != null && estimatedUnitValue != null
      ? Number((quantity * estimatedUnitValue).toFixed(2))
      : null;
  const estimatedTotalValue = parsedEstimatedTotalValue ?? fallbackTotalValue;
  const reference = itemNumber != null ? collectItemReference(resultsByItemNumber.get(itemNumber) ?? []) : null;
  const description = normalizeTextOrNull(item.descricao);

  if (!description) {
    return null;
  }

  return {
    itemNumber,
    description,
    additionalInfo: normalizeTextOrNull(item.informacaoComplementar),
    quantity,
    unit: normalizeTextOrNull(item.unidadeMedida),
    estimatedUnitValue,
    estimatedTotalValue,
    judgmentCriteria: normalizeTextOrNull(item.criterioJulgamentoNome),
    status: normalizeTextOrNull(item.situacaoCompraItem),
    hasPublishedResult: item.temResultado === true || (reference?.resultCount ?? 0) > 0,
    reference
  };
}

function buildRadarDetailSummary(items: RadarOpportunityDetailItem[]): RadarOpportunityDetailSummary {
  const totalEstimatedValues = items
    .map((item) => item.estimatedTotalValue)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  const referenceAverageValues = items
    .map((item) => item.reference?.averageUnitValue ?? null)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));

  return {
    itemsCount: items.length,
    totalEstimatedItemsValue:
      totalEstimatedValues.length > 0
        ? Number(totalEstimatedValues.reduce((accumulator, current) => accumulator + current, 0).toFixed(2))
        : null,
    itemsWithPublishedResult: items.filter((item) => item.hasPublishedResult).length,
    averageReferenceUnitValue:
      referenceAverageValues.length > 0
        ? Number(
            (
              referenceAverageValues.reduce((accumulator, current) => accumulator + current, 0) /
              referenceAverageValues.length
            ).toFixed(2)
          )
        : null,
    itemDataQuality: resolveRadarItemsQuality(items)
  };
}

function resolveRadarItemsQuality(items: Array<Pick<RadarOpportunityDetailItem, "description" | "quantity" | "unit" | "estimatedUnitValue" | "estimatedTotalValue" | "itemDataQuality">>) {
  const explicitQuality = items
    .map((item) => item.itemDataQuality ?? null)
    .filter((quality): quality is OpportunityItemDataQuality => quality !== null);
  if (explicitQuality.length > 0) {
    if (explicitQuality.filter((quality) => quality === "HIGH").length / explicitQuality.length >= 0.7) return "HIGH";
    if (explicitQuality.filter((quality) => quality !== "LOW").length / explicitQuality.length >= 0.7) return "MEDIUM";
    return "LOW";
  }

  if (items.length === 0) {
    return null;
  }

  const scored = items.map((item) => {
    const hasDescription = Boolean(item.description?.trim());
    const hasQuantity = typeof item.quantity === "number" && item.quantity > 0;
    const hasUnit = Boolean(item.unit?.trim());
    const hasValue =
      (typeof item.estimatedUnitValue === "number" && item.estimatedUnitValue > 0) ||
      (typeof item.estimatedTotalValue === "number" && item.estimatedTotalValue > 0);
    if (hasDescription && hasQuantity && hasUnit && hasValue) return "HIGH";
    if (hasDescription && (hasQuantity || hasUnit)) return "MEDIUM";
    return "LOW";
  });
  if (scored.filter((quality) => quality === "HIGH").length / scored.length >= 0.7) return "HIGH";
  if (scored.filter((quality) => quality !== "LOW").length / scored.length >= 0.7) return "MEDIUM";
  return "LOW";
}

function resolvePncpFileSequencialDocumento(file: Pick<PncpFileReference, "url" | "sequencialDocumento">) {
  if (typeof file.sequencialDocumento === "number" && Number.isFinite(file.sequencialDocumento)) {
    return file.sequencialDocumento;
  }

  const normalizedUrl = file.url.trim();
  const match = normalizedUrl.match(/\/arquivos\/(\d+)(?:$|[?#/])/i) ?? normalizedUrl.match(/\/arquivos\/(\d+)$/i);
  if (!match) {
    return undefined;
  }

  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function mapPncpFileToDocumentLink(file: PncpFileReference): RadarOpportunityDocumentLink | null {
  const safeUrl = normalizeSafeExternalUrl(file.url);

  if (!safeUrl) {
    return null;
  }

  const sequencialDocumento = resolvePncpFileSequencialDocumento(file);

  const title =
    normalizeTextOrNull(file.titulo) ??
    normalizeTextOrNull(file.tipoDocumentoNome) ??
    `Documento ${sequencialDocumento ?? ""}`.trim();

  return {
    title,
    type: normalizeTextOrNull(file.tipoDocumentoNome),
    url: safeUrl,
    sequencialArquivo: sequencialDocumento
  };
}

function filterPncpFilesBySequencial(files: PncpFileReference[], sequencialArquivo?: number) {
  if (typeof sequencialArquivo !== "number") {
    return files;
  }

  return files.filter((file) => resolvePncpFileSequencialDocumento(file) === sequencialArquivo);
}

function mapPurchaseDetailToRadarOpportunityDetail(
  detail: PncpPurchaseDetail,
  options?: {
    objectSummaryLimit?: number;
    fallbackControl?: string;
    items?: PncpPurchaseItem[];
    itemResultsByItemNumber?: Map<number, PncpPurchaseItemResult[]>;
    files?: PncpFileReference[];
    attachmentCollection?: PncpAttachmentCollection | null;
    warnings?: string[];
  }
): RadarOpportunityDetail {
  const base = mapPurchaseDetailToRadarOpportunity(detail, options);
  const resultsByItemNumber = options?.itemResultsByItemNumber ?? new Map<number, PncpPurchaseItemResult[]>();
  const items = (options?.items ?? [])
    .map((item) => mapPurchaseItemToRadarDetailItem(item, resultsByItemNumber))
    .filter((item): item is RadarOpportunityDetailItem => item !== null)
    .sort((left, right) => {
      if (left.itemNumber == null && right.itemNumber == null) {
        return 0;
      }

      if (left.itemNumber == null) {
        return 1;
      }

      if (right.itemNumber == null) {
        return -1;
      }

      return left.itemNumber - right.itemNumber;
    });

  const documents = options?.attachmentCollection
    ? mapPersistedAttachmentsToDocumentLinks(options.attachmentCollection.attachments)
    : mapPncpFilesToDocumentLinks(options?.files ?? []);

  return {
    ...base,
    editalAvailable: documents.length > 0,
    items,
    portalItems: [],
    summary: buildRadarDetailSummary(items),
    portalItemSummary: buildRadarDetailSummary([]),
    documents,
    warnings: [...new Set((options?.warnings ?? []).filter((warning) => warning.trim().length > 0))]
  };
}

function mapNormalizedOpportunityItemToRadarDetailItem(item: {
  itemNumber: string | null;
  description: string;
  quantity: number | null;
  unit: string | null;
  estimatedUnitValue: number | null;
  estimatedTotalValue: number | null;
  requirementFlags: Prisma.JsonValue;
  itemDataQuality: OpportunityItemDataQuality;
}): RadarOpportunityDetailItem {
  const parsedItemNumber = parseLooseNumber(item.itemNumber);
  return {
    itemNumber: parsedItemNumber != null ? Math.trunc(parsedItemNumber) : null,
    description: item.description,
    additionalInfo: null,
    quantity: item.quantity,
    unit: item.unit,
    estimatedUnitValue: item.estimatedUnitValue,
    estimatedTotalValue: item.estimatedTotalValue,
    judgmentCriteria: null,
    status: null,
    hasPublishedResult: false,
    reference: null,
    requirementFlags: item.requirementFlags,
    itemDataQuality: item.itemDataQuality
  };
}

function mapPersistedAttachmentsToDocumentLinks(attachments: PncpPersistedAttachment[]) {
  return attachments.map((attachment) => {
    const persistedSequencialDocumento = Number(attachment.id.split(":").at(-1)) || undefined;

    return {
      title: attachment.originalName,
      type: attachment.documentType,
      url: attachment.downloadUrl,
      sequencialArquivo: resolvePncpFileSequencialDocumento({
        url: attachment.downloadUrl,
        sequencialDocumento: persistedSequencialDocumento
      }),
      isPrimary: attachment.isPrimary,
      downloadStatus: attachment.downloadStatus,
      storageKey: attachment.storageKey
    };
  });
}

function mergePortalDocumentLinks(
  documents: RadarOpportunityDocumentLink[],
  portalRawMetadata: Prisma.JsonValue | null
) {
  const portalDocuments = extractPortalDocumentLinks(portalRawMetadata);
  if (portalDocuments.length === 0) {
    return documents;
  }

  const seenUrls = new Set(documents.map((document) => document.url));
  return [
    ...documents,
    ...portalDocuments.filter((document) => {
      if (seenUrls.has(document.url)) {
        return false;
      }
      seenUrls.add(document.url);
      return true;
    })
  ];
}

function extractPortalDocumentLinks(portalRawMetadata: Prisma.JsonValue | null): RadarOpportunityDocumentLink[] {
  if (!portalRawMetadata || typeof portalRawMetadata !== "object" || Array.isArray(portalRawMetadata)) {
    return [];
  }

  const metadata = portalRawMetadata as Record<string, unknown>;
  const documentRows = Array.isArray(metadata.documents) ? metadata.documents : [];
  const documentLinks = documentRows
    .map((row): RadarOpportunityDocumentLink | null => {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        return null;
      }
      const document = row as Record<string, unknown>;
      const url = typeof document.url === "string" ? normalizeSafeExternalUrl(document.url) : null;
      if (!url) {
        return null;
      }

      return {
        title:
          typeof document.nome === "string"
            ? document.nome
            : typeof document.tituloDocumento === "string"
              ? document.tituloDocumento
              : "Documento do portal",
        type: typeof document.tipo === "string" ? document.tipo : "Portal",
        url,
        isPrimary: /edital/i.test(`${document.tipo ?? ""} ${document.nome ?? ""} ${document.tituloDocumento ?? ""}`)
      } satisfies RadarOpportunityDocumentLink;
    })
    .filter((document): document is RadarOpportunityDocumentLink => document !== null);

  if (documentLinks.length > 0) {
    return documentLinks;
  }

  const editalLinks = Array.isArray(metadata.editalLinks) ? metadata.editalLinks : [];
  return editalLinks
    .map((url) => (typeof url === "string" ? normalizeSafeExternalUrl(url) : null))
    .filter((url): url is string => Boolean(url))
    .map((url, index) => ({
      title: index === 0 ? "Edital do portal" : `Anexo do portal ${index + 1}`,
      type: "Portal",
      url,
      isPrimary: index === 0
    }));
}

function mapPncpFilesToDocumentLinks(files: PncpFileReference[]) {
  const seenDocumentUrls = new Set<string>();

  return files
    .map((file) => mapPncpFileToDocumentLink(file))
    .filter((file): file is RadarOpportunityDocumentLink => file !== null)
    .filter((file) => {
      if (seenDocumentUrls.has(file.url)) {
        return false;
      }

      seenDocumentUrls.add(file.url);
      return true;
    });
}

function mapPersistedAttachmentToPncpFileReference(
  attachment: PncpPersistedAttachment
): PncpFileReference {
  const persistedSequencialDocumento = Number(attachment.id.split(":").at(-1)) || undefined;

  return {
    url: attachment.downloadUrl,
    titulo: attachment.sanitizedName,
    tipoDocumentoNome: attachment.documentType ?? undefined,
    tipoDocumentoId: attachment.documentTypeId ?? undefined,
    sequencialDocumento: resolvePncpFileSequencialDocumento({
      url: attachment.downloadUrl,
      sequencialDocumento: persistedSequencialDocumento
    })
  };
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), timeoutMs);

    promise
      .then((value) => resolve(value))
      .catch(() => resolve(fallback))
      .finally(() => clearTimeout(timer));
  });
}

async function fetchPncpPurchaseItems(parsedControl: {
  cnpj: string;
  sequencial: number;
  ano: number;
}) {
  try {
    return await fetchJson<PncpPurchaseItem[]>(
      `https://pncp.gov.br/api/pncp/v1/orgaos/${parsedControl.cnpj}/compras/${parsedControl.ano}/${parsedControl.sequencial}/itens`,
      {
        provider: "pncp-radar-items",
        timeoutMs: 12_000
      }
    );
  } catch (error) {
    radarLogger.warn("PNCP items endpoint failed for radar detail page.", {
      parsedControl,
      error
    });

    return [];
  }
}

async function fetchPncpPurchaseItemResults(
  parsedControl: {
    cnpj: string;
    sequencial: number;
    ano: number;
  },
  itemNumber: number
) {
  const cacheKey = `${parsedControl.cnpj}:${parsedControl.ano}:${parsedControl.sequencial}:${itemNumber}`;
  const cached = readRadarItemResultsCache(cacheKey);

  if (cached) {
    return cached;
  }

  try {
    const results = await fetchJson<PncpPurchaseItemResult[]>(
      `https://pncp.gov.br/api/pncp/v1/orgaos/${parsedControl.cnpj}/compras/${parsedControl.ano}/${parsedControl.sequencial}/itens/${itemNumber}/resultados`,
      {
        provider: "pncp-radar-item-results",
        timeoutMs: 10_000
      }
    );

    writeRadarItemResultsCache(cacheKey, results);
    return results;
  } catch (error) {
    radarLogger.warn("PNCP item results endpoint failed for radar detail page.", {
      parsedControl,
      itemNumber,
      error
    });

    return [];
  }
}

async function fetchPncpPurchaseFiles(parsedControl: {
  cnpj: string;
  sequencial: number;
  ano: number;
}) {
  try {
    const files = await fetchJson<PncpFileReference[]>(
      `https://pncp.gov.br/api/pncp/v1/orgaos/${parsedControl.cnpj}/compras/${parsedControl.ano}/${parsedControl.sequencial}/arquivos`,
      {
        provider: "pncp-radar-files",
        timeoutMs: 12_000
      }
    );

    return Array.isArray(files)
      ? files.map((file) => ({
          ...file,
          sequencialDocumento: resolvePncpFileSequencialDocumento(file)
        }))
      : [];
  } catch (error) {
    radarLogger.warn("PNCP files endpoint failed for radar detail page.", {
      parsedControl,
      error
    });

    return [];
  }
}

export async function getRadarOpportunityByControl(
  numeroControlePncp: string
): Promise<RadarOpportunityDetail> {
  const control = numeroControlePncp.trim();
  const cachedDetail = readRadarDetailCache(control);

  if (cachedDetail) {
    return cachedDetail;
  }

  const parsedControl = parseNumeroControlePncp(control);

  if (!parsedControl) {
    throw new AppError({
      message: "Numero de controle oficial invalido para consulta de detalhe.",
      code: "RADAR_INVALID_CONTROL",
      statusCode: 400
    });
  }

  let detail: PncpPurchaseDetail | null = null;
  const warnings: string[] = [];
  const existingAttachmentCollectionPromise = readPncpAttachmentCollection(control).catch(() => null);
  const itemsPromise = withTimeout(
    fetchPncpPurchaseItems(parsedControl),
    radarDetailItemsTimeoutMs,
    [] as PncpPurchaseItem[]
  );
  const filesPromise = withTimeout(
    fetchPncpPurchaseFiles(parsedControl),
    radarDetailFilesTimeoutMs,
    [] as PncpFileReference[]
  );

  try {
    detail = await fetchJson<PncpPurchaseDetail>(
      `https://pncp.gov.br/api/consulta/v1/orgaos/${parsedControl.cnpj}/compras/${parsedControl.ano}/${parsedControl.sequencial}`,
      {
        provider: "pncp-radar",
        timeoutMs: 25_000
      }
    );
  } catch (error) {
    radarLogger.warn("PNCP detail endpoint failed for radar detail page. Falling back to indexed snapshot.", {
      numeroControlePncp: control,
      error
    });

    const indexed = await prisma.radarOpportunityIndex.findUnique({
      where: {
        numeroControlePncp: control
      },
      select: {
        numeroControlePncp: true,
        anoCompra: true,
        sequencialCompra: true,
        procurementNumber: true,
        processo: true,
        objetoCompra: true,
        modalidadeNome: true,
        valorTotalEstimado: true,
        dataPublicacaoPncp: true,
        dataAberturaProposta: true,
        dataEncerramentoProposta: true,
        situacaoCompraNome: true,
        linkSistemaOrigem: true,
        linkProcessoEletronico: true,
        cnpj: true,
        agency: true,
        uf: true,
        city: true
      }
    });

    if (indexed) {
      detail = mapIndexedOpportunityToPurchaseDetail(indexed, parsedControl);
    }
  }

  if (!detail) {
    throw new AppError({
      message: "Nao foi possivel localizar os detalhes desta licitacao no PNCP.",
      code: "RADAR_OPPORTUNITY_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  const [items, files, existingAttachmentCollection] = await Promise.all([
    itemsPromise,
    filesPromise,
    existingAttachmentCollectionPromise
  ]);
  radarLogger.info("attachmentsListedFromPortal", {
    editalId: control,
    attachmentsListedFromPortal: files.length,
    urls: files.map((file) => file.url).slice(0, 20)
  });
  const attachmentCollection =
    existingAttachmentCollection ??
    (files.length > 0
      ? await persistPncpAttachments({
          editalId: control,
          files
        })
      : null);

  if (items.length === 0) {
    warnings.push("Itens detalhados ainda indisponiveis ou lentos no PNCP. O resumo inicial foi carregado primeiro.");
  }

  if ((attachmentCollection?.attachments.length ?? 0) === 0 && files.length === 0) {
    warnings.push("Documentos do edital ainda indisponiveis ou lentos no PNCP neste momento.");
  }

  const itemNumbersToFetchResults = [...new Set(
    items
      .filter((item) => item.temResultado === true)
      .map((item) => parseLooseNumber(item.numeroItem))
      .filter((value): value is number => value !== null)
      .map((value) => Math.trunc(value))
  )]
    .filter((item) => {
      return Number.isFinite(item) && item > 0;
    })
    .slice(0, radarDetailMaxItemResultsLookups);

  const itemResultsByItemNumber = new Map<number, PncpPurchaseItemResult[]>();

  for (
    let index = 0;
    index < itemNumbersToFetchResults.length;
    index += radarDetailItemResultsBatchSize
  ) {
    const batch = itemNumbersToFetchResults.slice(index, index + radarDetailItemResultsBatchSize);
    const batchResults = await withTimeout(
      Promise.all(
      batch.map(async (itemNumber) => ({
        itemNumber,
        results: await fetchPncpPurchaseItemResults(parsedControl, itemNumber)
      }))
      ),
      radarDetailItemResultsTimeoutMs,
      [] as Array<{ itemNumber: number; results: PncpPurchaseItemResult[] }>
    );

    for (const entry of batchResults) {
      itemResultsByItemNumber.set(entry.itemNumber, entry.results);
    }
  }

  if (itemNumbersToFetchResults.length > 0 && itemResultsByItemNumber.size === 0) {
    warnings.push("Resultados por item ainda nao responderam no tempo esperado. A pagina carregou sem esperar essa etapa.");
  }

  const result = mapPurchaseDetailToRadarOpportunityDetail(detail, {
    objectSummaryLimit: 5000,
    fallbackControl: control,
    items,
    itemResultsByItemNumber,
    files,
    attachmentCollection,
    warnings
  });

  const [portalMetadata, normalizedPortalItems] = await Promise.all([
    prisma.radarOpportunityIndex
    .findUnique({
      where: { numeroControlePncp: control },
      select: {
        portalStatus: true,
        portalSourceName: true,
        portalSourceUrl: true,
        portalRawMetadata: true,
        portalEnrichedAt: true,
        enrichmentCandidate: true,
        enrichmentError: true,
        normalizedItemCount: true,
        normalizedItemsEstimatedTotalValue: true,
        normalizedItemsQuality: true,
        processingStage: true,
        lastProcessedAt: true
      }
    })
    .catch(() => null),
    prisma.radarOpportunityItem
      .findMany({
        where: {
          opportunityId: control,
          source: "PORTAL"
        },
        orderBy: [{ itemNumber: "asc" }, { createdAt: "asc" }],
        take: 200
      })
      .catch(() => [])
  ]);

  if (portalMetadata) {
    result.portalStatus = portalMetadata.portalStatus;
    result.portalSourceName = portalMetadata.portalSourceName;
    result.portalSourceUrl = portalMetadata.portalSourceUrl;
    result.portalRawMetadata = portalMetadata.portalRawMetadata;
    result.portalEnrichedAt = portalMetadata.portalEnrichedAt?.toISOString() ?? null;
    result.enrichmentCandidate = portalMetadata.enrichmentCandidate;
    result.enrichmentError = portalMetadata.enrichmentError;
    result.normalizedItemCount = portalMetadata.normalizedItemCount;
    result.normalizedItemsEstimatedTotalValue = portalMetadata.normalizedItemsEstimatedTotalValue;
    result.normalizedItemsQuality = portalMetadata.normalizedItemsQuality;
    result.processingStage = portalMetadata.processingStage;
    result.lastProcessedAt = portalMetadata.lastProcessedAt?.toISOString() ?? null;
    result.documents = mergePortalDocumentLinks(result.documents, portalMetadata.portalRawMetadata);
  }

  if (normalizedPortalItems.length > 0) {
    result.portalItems = normalizedPortalItems.map(mapNormalizedOpportunityItemToRadarDetailItem);
    result.portalItemSummary = buildRadarDetailSummary(result.portalItems);
  }

  void prisma.radarOpportunityIndex
    .update({
      where: {
        numeroControlePncp: control
      },
      data: {
        source: "PNCP",
        confidence: "HIGH",
        sourceUrl: result.sourceUrl,
        sourceRawText: result.sourceRawText,
        externalProcessNumber: result.externalProcessNumber,
        externalPortalName: result.externalPortalName,
        editalAvailable: result.editalAvailable,
        possibleDuplicateOf: null,
        duplicateCandidate: false,
        duplicateReason: null,
        duplicateScore: null,
        lastProcessedAt: new Date()
      }
    })
    .catch(() => undefined);

  writeRadarDetailCache(control, result);
  return result;
}

function mapSearchItemToRadarCard(item: PncpSearchItem): RadarOpportunity {
  const publicIdentity = resolvePublicIdentityFromPncpItem(item);
  const normalizedObject = normalizeOpportunityObject(item.objetoCompra ?? "", {
    modality: item.modalidadeNome,
    publicBiddingLabel: publicIdentity.publicBiddingLabel
  });

  return {
    numeroControlePncp: item.numeroControlePNCP,
    source: "PNCP",
    confidence: "HIGH",
    procurementNumber: item.numeroCompra ?? null,
    publicBiddingLabel: publicIdentity.publicBiddingLabel,
    publicBiddingNumber: publicIdentity.publicBiddingNumber,
    publicBiddingYear: publicIdentity.publicBiddingYear,
    publicBiddingModality: publicIdentity.publicBiddingModality,
    publicBiddingType: publicIdentity.publicBiddingType,
    publicBiddingIdentitySource: publicIdentity.source,
    publicBiddingIdentityConfidence: publicIdentity.confidence,
    pncpControlNumber: publicIdentity.pncpControlNumber ?? item.numeroControlePNCP,
    pncpVisibleTitle: null,
    caseName: buildOpportunityCaseName(item),
    agency:
      item.orgaoEntidade?.razaoSocial ?? item.unidadeOrgao?.nomeUnidade ?? "Órgão não informado",
    uf: item.unidadeOrgao?.ufSigla ?? null,
    city: item.unidadeOrgao?.municipioNome ?? null,
    modality: item.modalidadeNome ?? null,
    objectRaw: normalizedObject.raw || null,
    objectClean: normalizedObject.clean,
    objectSummary: normalizedObject.summary.slice(0, 420),
    objectCategory: normalizedObject.category ?? null,
    objectSubtype: normalizedObject.subtype ?? null,
    objectRemovedPrefix: normalizedObject.removedPrefix ?? null,
    estimatedValue: typeof item.valorTotalEstimado === "number" ? item.valorTotalEstimado : null,
    publishedAt: item.dataPublicacaoPncp ?? null,
    openingAt: item.dataAberturaProposta ?? null,
    closingAt: item.dataEncerramentoProposta ?? null,
    status: sanitizePublicStatus(item.situacaoCompraNome),
    pncpUrl: buildPncpOpportunityUrl(item.numeroControlePNCP),
    sourceUrl: buildPncpOpportunityUrl(item.numeroControlePNCP),
    sourceRawText: normalizedObject.raw || null,
    externalProcessNumber: item.processo ?? item.numeroCompra ?? null,
    externalPortalName: "PNCP",
    editalAvailable: true,
    possibleDuplicateOf: null,
    duplicateCandidate: false,
    duplicateReason: null,
    duplicateScore: null,
    portalStatus: "PENDING",
    portalSourceName: null,
    portalSourceUrl: null,
    portalRawMetadata: null,
    portalEnrichedAt: null,
    enrichmentCandidate: null,
    enrichmentError: null,
    normalizedItemCount: 0,
    normalizedItemsEstimatedTotalValue: null,
    normalizedItemsQuality: null,
    processingStage: "BASIC",
    lastProcessedAt: null,
    processUrl: normalizeSafeExternalUrl(
      item.linkProcessoEletronico ?? item.linkSistemaOrigem
    )
  };
}

function dedupeByControlNumber(items: PncpSearchItem[]) {
  const map = new Map<string, PncpSearchItem>();

  for (const item of items) {
    if (!item.numeroControlePNCP) {
      continue;
    }

    map.set(item.numeroControlePNCP, item);
  }

  return [...map.values()];
}

function isActiveRadarOpportunity(
  item: PncpSearchItem,
  options?: {
    onlyOpen?: boolean;
    referenceDate?: Date;
  }
) {
  const status = normalizeLooseText(item.situacaoCompraNome);
  if (isTerminalRadarOpportunityStatus({ situacaoNormalized: status })) {
    return false;
  }

  if (options?.onlyOpen) {
    const referenceDate = options.referenceDate ?? new Date();
    const openingAt = parsePncpDateTime(item.dataAberturaProposta);
    const closingAt = parsePncpDateTime(item.dataEncerramentoProposta);

    if (closingAt) {
      return closingAt >= referenceDate;
    }

    if (openingAt) {
      return openingAt >= referenceDate;
    }

    return true;
  }

  return true;
}

function matchesRadarFilter(item: PncpSearchItem, input: RadarSearchInput) {
  const queryGroups = extractRadarQueryGroups(input.query);
  const normalizedObject = normalizeLooseText(item.objetoCompra);
  const normalizedAgency = normalizeLooseText(item.orgaoEntidade?.razaoSocial);
  const normalizedControl = normalizeLooseText(item.numeroControlePNCP);
  const normalizedCity = normalizeLooseText(item.unidadeOrgao?.municipioNome);
  const normalizedModality = normalizeLooseText(item.modalidadeNome);
  const selectedUfs = new Set((input.ufs ?? []).map((value) => value.trim().toUpperCase()));
  const selectedModalities = (input.modalities ?? []).map((value) => normalizeLooseText(value));
  const uf = (item.unidadeOrgao?.ufSigla ?? "").toUpperCase();
  const selectedCnpj = String(input.cnpj ?? "").replace(/\D/g, "");
  const itemCnpj = String(item.orgaoEntidade?.cnpj ?? "").replace(/\D/g, "");
  const selectedUnit = (input.codigoUnidadeAdministrativa ?? "").trim();
  const itemUnit = (item.unidadeOrgao?.codigoUnidade ?? "").trim();
  const selectedDispute = Number(input.codigoModoDisputa);

  if (queryGroups.length > 0) {
    const searchableText = [normalizedObject, normalizedAgency, normalizedControl].join(" ");
    const matchesAnyGroup = queryGroups.some((groupTokens) =>
      groupTokens.every((token) => searchableText.includes(token))
    );

    if (!matchesAnyGroup) {
      return false;
    }
  }

  if (selectedUfs.size > 0) {
    if (!selectedUfs.has(uf)) {
      return false;
    }
  } else if (input.uf && uf !== input.uf.toUpperCase()) {
    return false;
  }

  if (input.city && !normalizedCity.includes(normalizeLooseText(input.city))) {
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

function parseNumeroControlePncp(value: string) {
  const match = value.match(/^(\d{14})-\d+-(\d+)\/(\d{4})$/);

  if (!match) {
    return null;
  }

  return {
    cnpj: match[1],
    sequencial: Number(match[2]),
    ano: Number(match[3])
  };
}

function buildOpportunityCaseName(item: {
  numeroControlePNCP: string;
  objetoCompra?: unknown;
  numeroCompra?: string;
  modalidadeNome?: string;
}) {
  const base = item.numeroCompra?.trim() ? item.numeroCompra.trim() : item.numeroControlePNCP.trim();
  const objectSnippet =
    typeof item.objetoCompra === "string" || typeof item.objetoCompra === "number" || typeof item.objetoCompra === "boolean"
      ? normalizeOpportunityObject(String(item.objetoCompra), {
          modality: item.modalidadeNome ?? null,
          publicBiddingLabel: item.numeroCompra ?? null
        }).summary
      : "";

  if (!objectSnippet) {
    return base;
  }

  return objectSnippet;
}

async function fetchPncpVisibleTitle(pageUrl: string) {
  const safeUrl = normalizeSafeExternalUrl(pageUrl);
  if (!safeUrl) return null;

  try {
    const response = await fetch(safeUrl, {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000)
    });

    if (!response.ok) {
      return null;
    }

    const html = await response.text();
    const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1];
    const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
    const visible = stripHtmlToText(h1 ?? title ?? "").replace(/\s+/g, " ").trim();

    if (!visible || /portal nacional de contrata/i.test(visible)) {
      return {
        title: null,
        html
      };
    }

    return {
      title: visible.slice(0, 240),
      html
    };
  } catch (error) {
    radarLogger.warn("Failed to fetch PNCP public page title.", {
      pageUrl: safeUrl,
      error
    });
    return null;
  }
}

function pickSessionDate(detail: PncpPurchaseDetail): {
  value: string;
  source: "session" | "opening" | "closing" | "fallback";
} {
  const explicitSessionDate = (detail as Record<string, unknown>).dataSessao;

  if (typeof explicitSessionDate === "string" && explicitSessionDate.trim()) {
    return {
      value: new Date(explicitSessionDate).toISOString(),
      source: "session"
    };
  }

  if (detail.dataEncerramentoProposta) {
    return {
      value: new Date(detail.dataEncerramentoProposta).toISOString(),
      source: "closing"
    };
  }

  if (detail.dataAberturaProposta) {
    return {
      value: new Date(detail.dataAberturaProposta).toISOString(),
      source: "opening"
    };
  }

  return {
    value: new Date().toISOString(),
    source: "fallback"
  };
}

function inferPlatformFromSourceUrl(value: string | null | undefined) {
  const normalized = normalizeSafeExternalUrl(value)?.toLowerCase() ?? "";

  if (!normalized) {
    return null;
  }

  if (normalized.includes("bll")) {
    return "BLL Compras";
  }

  if (normalized.includes("licitar") && normalized.includes("digital")) {
    return "Licitar Digital";
  }

  if (normalized.includes("compras.gov") || normalized.includes("comprasnet")) {
    return "Compras.gov.br";
  }

  if (normalized.includes("bnc")) {
    return "BNC";
  }

  if (normalized.includes("portalcompraspublicas")) {
    return "Portal de Compras Públicas";
  }

  return null;
}

function buildSourceReferences(
  detail: PncpPurchaseDetail,
  files: PncpFileReference[],
  attachmentCollection?: PncpAttachmentCollection | null,
  items: PncpPurchaseItem[] = []
) {
  const pageUrl = buildPncpOpportunityUrl(detail.numeroControlePNCP);
  const judgmentCriteria = items.map((item) => item.criterioJulgamentoNome).find(Boolean) ?? null;
  const links: Array<{
    label: string;
    url: string;
    type?: "page" | "document";
    pageUrl?: string;
    documentUrl?: string;
    fileName?: string | null;
    isPrimary?: boolean;
    source?: "pncp" | "edital" | "inferred";
    pncp_raw?: PncpPurchaseDetail;
    pncp_normalized?: Record<string, unknown>;
    edital_fetch_status?: "pending" | "processing" | "completed" | "failed";
  }> = [
    {
      label: "Portal oficial (PNCP)",
      url: pageUrl,
      type: "page",
      pageUrl,
      source: "pncp",
      pncp_raw: detail,
      pncp_normalized: {
        procurementId: detail.numeroControlePNCP,
        objeto: detail.objetoCompra ?? null,
        numeroContratacao: detail.numeroCompra ?? detail.numeroControlePNCP,
        orgaoComprador: detail.orgaoEntidade?.razaoSocial ?? detail.unidadeOrgao?.nomeUnidade ?? null,
        modalidade: detail.modalidadeNome ?? null,
        modoDisputa: detail.modoDisputaNome ?? null,
        dataInicioProposta: detail.dataAberturaProposta ?? null,
        dataSessao:
          typeof (detail as Record<string, unknown>).dataSessao === "string"
            ? ((detail as Record<string, unknown>).dataSessao as string)
            : null,
        dataLimiteProposta: detail.dataEncerramentoProposta ?? null,
        valorEstimado: detail.valorTotalEstimado ?? null,
        criterioJulgamento: judgmentCriteria,
        plataforma: inferPlatformFromSourceUrl(detail.linkSistemaOrigem),
        registroPreco:
          typeof (detail as Record<string, unknown>).registroPreco === "boolean"
            ? (detail as Record<string, unknown>).registroPreco
              ? "Sim"
              : "Não"
            : typeof (detail as Record<string, unknown>).registroPreco === "string"
              ? (detail as Record<string, unknown>).registroPreco
              : null,
        situacao: detail.situacaoCompraNome ?? null,
        itemCount: items.length,
        linksAnexos: files.map((file) => file.url).filter(Boolean)
      },
      edital_fetch_status: files.length > 0 ? "pending" : "failed"
    }
  ];

  const processUrl = normalizeSafeExternalUrl(detail.linkProcessoEletronico);

  if (processUrl) {
    links.push({
      label: "Processo eletronico",
      url: processUrl
    });
  }

  const sourceSystemUrl = normalizeSafeExternalUrl(detail.linkSistemaOrigem);

  if (sourceSystemUrl) {
    links.push({
      label: "Sistema de origem",
      url: sourceSystemUrl
    });
  }

  const attachmentByUrl = new Map(
    (attachmentCollection?.attachments ?? []).map((attachment) => [attachment.downloadUrl, attachment])
  );
  const fallbackPrimaryFileUrl =
    attachmentCollection?.primaryAttachmentId
      ? null
      : normalizeSafeExternalUrl(sortPncpFilesForEditalDiscovery(files)[0]?.url ?? null);

  for (const file of files.slice(0, maxDocumentsToDownload)) {
    const fileUrl = normalizeSafeExternalUrl(file.url);

    if (!fileUrl) {
      continue;
    }
    const attachment = attachmentByUrl.get(fileUrl);

    links.push({
      label: `Arquivo da publicacao: ${file.titulo ?? `Documento ${file.sequencialDocumento ?? "-"}`}`,
      url: fileUrl,
      type: "document",
      pageUrl,
      documentUrl: fileUrl,
      fileName: attachment?.sanitizedName ?? file.titulo ?? null,
      isPrimary: attachment?.isPrimary ?? fileUrl === fallbackPrimaryFileUrl
    });
  }

  return links;
}

async function downloadPncpFile(url: string, title?: string) {
  try {
    const trustedUrl = await assertTrustedDownloadUrl(url);

    if (isKnownPublicEditalPageUrl(trustedUrl)) {
      radarLogger.warn("PNCP page URL ignored as document download source.", {
        pageUrl: trustedUrl,
        title
      });
      return null;
    }

    const response = await fetch(trustedUrl, {
      method: "GET",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(remoteDownloadTimeoutMs)
    });

    if (!response.ok) {
      return null;
    }

    const contentType = response.headers.get("content-type");
    const contentDisposition = response.headers.get("content-disposition");
    const rawBuffer = await readResponseBufferWithLimit(response, maxRemoteDownloadBytes);
    const detected = detectDocumentFormat(rawBuffer);

    radarLogger.info("PNCP file download inspected.", {
      documentUrl: trustedUrl,
      httpStatus: response.status,
      contentType,
      contentLength: response.headers.get("content-length"),
      fileSignature: detected.signatureAscii,
      detectedFormat: detected.format,
      detectedMimeType: detected.mimeType
    });

    const fileName = sanitizeDownloadedFileName(
      parseFileNameFromContentDisposition(contentDisposition) ??
        normalizeSuggestedFileName(title) ??
        `${randomUUID()}.bin`
    );

    return {
      fileName,
      buffer: rawBuffer,
      contentType
    };
  } catch (error) {
    radarLogger.warn("PNCP file download failed.", {
      url,
      error
    });
    return null;
  }
}

const RADAR_STOP_WORDS = new Set([
  "para",
  "com",
  "dos",
  "das",
  "nos",
  "nas",
  "de",
  "da",
  "do",
  "em",
  "por",
  "sem",
  "sob",
  "uma",
  "uns",
  "umas",
  "que"
]);

function tokenizePhrase(phrase: string): string[] {
  return phrase
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !RADAR_STOP_WORDS.has(t));
}

/**
 * Splits a query into groups (OR) each containing phrase tokens (AND).
 * Comma-separated segments become independent groups so that
 * "engenharia, projetos tecnicos" matches documents that have
 * "engenharia" OR ("projetos" AND "tecnicos").
 */
function extractRadarQueryGroups(value: string | undefined): string[][] {
  const raw = String(value ?? "").trim();
  if (!raw) return [];

  const segments = raw.split(/,/).map((segment) => normalizeLooseText(segment));
  const groups: string[][] = [];

  for (const seg of segments) {
    const tokens = [...new Set(tokenizePhrase(seg))];
    if (tokens.length > 0) {
      groups.push(tokens);
    }
  }

  return groups.slice(0, 20);
}

function extractRadarQueryTokens(value: string | undefined) {
  const normalized = normalizeLooseText(value ?? "");
  if (!normalized) {
    return [] as string[];
  }

  const tokens = normalized
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 3 && !RADAR_STOP_WORDS.has(token));

  return [...new Set(tokens)].slice(0, 20);
}

function sanitizeDownloadedFileName(value: string) {
  const baseName = sanitizePncpAttachmentFileName(value).slice(0, 140);

  return baseName || `${randomUUID()}.bin`;
}

function resolvePathInsideRoot(root: string, ...segments: string[]) {
  const candidate = path.resolve(root, ...segments);

  if (candidate !== root && !candidate.startsWith(`${root}${path.sep}`)) {
    throw new AppError({
      message: "Caminho de arquivo remoto invalido para importacao.",
      code: "RADAR_IMPORT_INVALID_PATH",
      statusCode: 400
    });
  }

  return candidate;
}

async function assertTrustedDownloadUrl(rawUrl: string) {
  const normalizedUrl = normalizeSafeExternalUrl(rawUrl);

  if (!normalizedUrl) {
    throw new AppError({
      message: "URL de download invalida para importacao do Radar.",
      code: "RADAR_IMPORT_INVALID_DOWNLOAD_URL",
      statusCode: 400
    });
  }

  const parsed = new URL(normalizedUrl);

  if (parsed.protocol !== "https:") {
    throw new AppError({
      message: "A importacao do Radar aceita apenas URLs HTTPS.",
      code: "RADAR_IMPORT_UNSAFE_PROTOCOL",
      statusCode: 400
    });
  }

  const cacheKey = parsed.hostname.toLowerCase();
  const cached = trustedResolvedHostCache.get(cacheKey);

  if (cached && cached.expiresAt > Date.now()) {
    if (!cached.allowed) {
      throw new AppError({
        message: "Host remoto bloqueado por politica de seguranca do Radar.",
        code: "RADAR_IMPORT_BLOCKED_HOST",
        statusCode: 400
      });
    }

    return parsed.toString();
  }

  const allowed = await isTrustedRemoteHost(parsed.hostname);

  trustedResolvedHostCache.set(cacheKey, {
    allowed,
    expiresAt: Date.now() + trustedResolvedHostCacheTtlMs
  });

  if (!allowed) {
    throw new AppError({
      message: "Host remoto bloqueado por politica de seguranca do Radar.",
      code: "RADAR_IMPORT_BLOCKED_HOST",
      statusCode: 400
    });
  }

  return parsed.toString();
}

async function isTrustedRemoteHost(hostname: string) {
  const normalizedHost = hostname.trim().toLowerCase();

  if (
    !normalizedHost ||
    normalizedHost === "localhost" ||
    normalizedHost.endsWith(".localhost") ||
    normalizedHost.endsWith(".local")
  ) {
    return false;
  }

  const directIpVersion = isIP(normalizedHost);

  if (directIpVersion > 0) {
    return !isPrivateIp(normalizedHost);
  }

  try {
    const records = await lookup(normalizedHost, {
      all: true
    });

    if (records.length === 0) {
      return false;
    }

    return records.every((record) => !isPrivateIp(record.address));
  } catch {
    return false;
  }
}

function isPrivateIp(address: string) {
  const normalized = address.trim().toLowerCase();
  const ipVersion = isIP(normalized);

  if (ipVersion === 4) {
    const octets = normalized.split(".").map((value) => Number(value));

    if (octets.length !== 4 || octets.some((value) => Number.isNaN(value))) {
      return true;
    }

    if (octets[0] === 10) {
      return true;
    }

    if (octets[0] === 127) {
      return true;
    }

    if (octets[0] === 169 && octets[1] === 254) {
      return true;
    }

    if (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) {
      return true;
    }

    if (octets[0] === 192 && octets[1] === 168) {
      return true;
    }

    if (octets[0] === 100 && octets[1] >= 64 && octets[1] <= 127) {
      return true;
    }

    if (octets[0] === 0) {
      return true;
    }

    if (octets[0] >= 224) {
      return true;
    }

    return false;
  }

  if (ipVersion === 6) {
    if (normalized === "::1" || normalized === "::") {
      return true;
    }

    if (normalized.startsWith("fc") || normalized.startsWith("fd")) {
      return true;
    }

    if (normalized.startsWith("fe80")) {
      return true;
    }

    if (normalized.startsWith("::ffff:127.")) {
      return true;
    }

    return false;
  }

  return true;
}

async function readResponseBufferWithLimit(response: Response, maxBytes: number) {
  const contentLengthHeader = response.headers.get("content-length");
  const declaredLength = contentLengthHeader ? Number(contentLengthHeader) : Number.NaN;

  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new AppError({
      message: "Arquivo remoto excede o limite permitido para importacao.",
      code: "RADAR_IMPORT_REMOTE_FILE_TOO_LARGE",
      statusCode: 413
    });
  }

  if (!response.body) {
    const fallbackBuffer = Buffer.from(await response.arrayBuffer());

    if (fallbackBuffer.byteLength > maxBytes) {
      throw new AppError({
        message: "Arquivo remoto excede o limite permitido para importacao.",
        code: "RADAR_IMPORT_REMOTE_FILE_TOO_LARGE",
        statusCode: 413
      });
    }

    return fallbackBuffer;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();

    if (done) {
      break;
    }

    if (!value) {
      continue;
    }

    totalBytes += value.byteLength;

    if (totalBytes > maxBytes) {
      await reader.cancel("radar_download_limit_exceeded").catch(() => undefined);
      throw new AppError({
        message: "Arquivo remoto excede o limite permitido para importacao.",
        code: "RADAR_IMPORT_REMOTE_FILE_TOO_LARGE",
        statusCode: 413
      });
    }

    chunks.push(value);
  }

  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
}

async function normalizeDownloadedFile(
  downloaded: {
    fileName: string;
    buffer: Buffer;
    contentType: string | null;
  },
  tempRoot: string,
  warnings: string[]
) {
  const extension = path.extname(downloaded.fileName).toLowerCase();

  if (!isArchiveExtension(extension)) {
    return [downloaded];
  }

  const archiveTempDir = resolvePathInsideRoot(tempRoot, randomUUID());
  const archiveFile = resolvePathInsideRoot(
    archiveTempDir,
    sanitizeDownloadedFileName(downloaded.fileName)
  );
  const extractionDir = resolvePathInsideRoot(archiveTempDir, "extracted");

  await mkdir(extractionDir, { recursive: true });
  await writeFile(archiveFile, downloaded.buffer);

  const extracted = await extractArchiveWith7z(archiveFile, extractionDir).catch((error) => {
    warnings.push(
      `Arquivo compactado não processado (${downloaded.fileName}). A extração automática .zip/.rar/.7z falhou nesta execução.`
    );
    radarLogger.warn("Archive extraction failed.", {
      archiveFile: downloaded.fileName,
      error
    });
    return [];
  });

  const flattened: Array<{ fileName: string; buffer: Buffer; contentType: string | null }> = [];
  let extractedTotalBytes = 0;

  for (const filePath of extracted.slice(0, maxExtractedFilesPerArchive)) {
    let safeFilePath: string;

    try {
      safeFilePath = resolvePathInsideRoot(
        extractionDir,
        path.relative(extractionDir, filePath)
      );
    } catch {
      warnings.push(`Arquivo extraido fora da pasta permitida foi ignorado: ${path.basename(filePath)}`);
      continue;
    }

    const fileName = sanitizeDownloadedFileName(path.basename(safeFilePath));
    const mimeType = inferMimeType(fileName);
    const fileStats = await stat(safeFilePath).catch(() => null);

    if (!isSupportedUploadMimeType(mimeType)) {
      continue;
    }

    if (!fileStats || !fileStats.isFile()) {
      continue;
    }

    if (fileStats.size > maxExtractedFileBytes) {
      warnings.push(`Arquivo extraído ignorado por tamanho: ${fileName}`);
      continue;
    }

    if (extractedTotalBytes + fileStats.size > maxExtractedArchiveBytes) {
      warnings.push(`Limite total de extração atingido para ${downloaded.fileName}.`);
      break;
    }

    extractedTotalBytes += fileStats.size;

    flattened.push({
      fileName,
      buffer: await readFile(safeFilePath),
      contentType: mimeType
    });
  }

  if (flattened.length === 0) {
    warnings.push(
      `Nenhum PDF/TXT útil encontrado dentro de ${downloaded.fileName}.`
    );
  }

  return flattened;
}

async function extractArchiveWith7z(archivePath: string, outputDir: string) {
  await runCommand(path7za, ["x", "-y", `-o${outputDir}`, archivePath], {
    timeoutMs: archiveExtractionTimeoutMs
  });
  return listFilesRecursively(outputDir);
}

function runCommand(
  command: string,
  args: string[],
  options: {
    timeoutMs?: number;
  } = {}
) {
  return new Promise<void>((resolve, reject) => {
    const process = spawn(command, args, {
      stdio: "ignore"
    });
    const timeoutMs = options.timeoutMs ?? 20_000;
    let settled = false;
    const timeout = setTimeout(() => {
      if (settled) {
        return;
      }

      settled = true;
      process.kill("SIGKILL");
      reject(new Error(`${command} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    process.on("error", (error) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timeout);
      reject(error);
    });
    process.on("exit", (code) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timeout);

      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`${command} exited with code ${code ?? -1}`));
      }
    });
  });
}

async function listFilesRecursively(directory: string) {
  const entries = await readdir(directory, {
    withFileTypes: true
  });
  const files: string[] = [];

  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      const nested = await listFilesRecursively(entryPath);
      files.push(...nested);
      continue;
    }

    if (entry.isFile()) {
      files.push(entryPath);
    }
  }

  return files;
}

function inferDocumentBucket(file: PncpFileReference, fileName: string) {
  const typeName = normalizeLooseText(file.tipoDocumentoNome);
  const title = normalizeLooseText(file.titulo);
  const normalizedFile = normalizeLooseText(fileName);
  const merged = `${typeName} ${title} ${normalizedFile}`;

  if (merged.includes("termo de referencia") || merged.includes("termo referencia")) {
    return "TERMO_REFERENCIA" as const;
  }

  if (
    merged.includes("estudo tecnico preliminar") ||
    merged.includes("estudo tecnico") ||
    merged.includes("etp") ||
    merged.includes("ato autorizador")
  ) {
    return "TERMO_REFERENCIA" as const;
  }

  if (merged.includes("edital") || file.tipoDocumentoId === 2) {
    return "EDITAL" as const;
  }

  return "PROPOSTA_CATALOGO" as const;
}

function sortPncpFilesForEditalDiscovery(files: PncpFileReference[]) {
  return files
    .slice()
    .sort((left, right) => scorePncpFileForEditalDiscovery(right) - scorePncpFileForEditalDiscovery(left));
}

function scorePncpFileForEditalDiscovery(file: PncpFileReference) {
  const merged = [
    file.tipoDocumentoNome,
    file.titulo,
    file.url,
    file.sequencialDocumento,
    file.tipoDocumentoId
  ]
    .map((value) => String(value ?? "").toLowerCase())
    .join(" ");

  let score = 0;

  if (merged.includes("edital")) {
    score += 100;
  }

  if (merged.includes("instrumento convocatorio") || merged.includes("aviso")) {
    score += 40;
  }

  if (file.tipoDocumentoId === 2) {
    score += 35;
  }

  if (merged.includes(".pdf")) {
    score += 14;
  }

  if (merged.includes(".zip")) {
    score += 10;
  }

  return score;
}

function inferMimeType(fileName: string, contentType?: string | null, buffer?: Buffer) {
  if (buffer) {
    const detected = detectDocumentFormat(buffer);

    if (detected.format === "pdf") {
      return "application/pdf";
    }

    if (detected.format === "text") {
      return "text/plain";
    }
  }

  const normalizedContentType = contentType?.split(";")[0]?.trim().toLowerCase();

  if (normalizedContentType === "application/pdf" || normalizedContentType === "text/plain") {
    return normalizedContentType;
  }

  const extension = path.extname(fileName).toLowerCase();

  if (extension === ".pdf") {
    return "application/pdf";
  }

  if (extension === ".txt") {
    return "text/plain";
  }

  return normalizedContentType ?? "application/octet-stream";
}

function isSupportedUploadMimeType(mimeType: string) {
  return mimeType === "application/pdf" || mimeType === "text/plain";
}

function isArchiveExtension(extension: string) {
  return extension === ".zip" || extension === ".rar" || extension === ".7z";
}

function parseFileNameFromContentDisposition(value: string | null) {
  if (!value) {
    return null;
  }

  const utf8Match = value.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1]).trim();
    } catch {
      return null;
    }
  }

  const basicMatch = value.match(/filename=\"?([^\";]+)\"?/i);
  if (basicMatch?.[1]) {
    return basicMatch[1].trim();
  }

  return null;
}

function normalizeSuggestedFileName(value: string | undefined) {
  if (!value) {
    return null;
  }

  const normalized = value
    .trim()
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/\s+/g, " ");

  return normalized || null;
}

function buildPncpOpportunityUrl(numeroControlePncp: string) {
  const parsed = parseNumeroControlePncp(numeroControlePncp.trim());

  if (!parsed) {
    return "https://pncp.gov.br/app/editais";
  }

  return `https://pncp.gov.br/app/editais/${parsed.cnpj}/${parsed.ano}/${parsed.sequencial}`;
}

function sanitizePublicStatus(value: string | undefined) {
  const clean = (value ?? "").trim();

  if (!clean) {
    return null;
  }

  if (/\bpncp\b/i.test(clean)) {
    return "Divulgada em base oficial";
  }

  return clean;
}

function formatPncpDate(date: Date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}${month}${day}`;
}

function normalizeLooseText(value: string | undefined | null) {
  return normalizeSearchText(value);
}
