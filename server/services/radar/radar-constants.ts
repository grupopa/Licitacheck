/**
 * Shared constants for the radar opportunity service modules.
 */

// PNCP API fetch settings
export const radarPageFetchSize = 50;
export const radarRetryPageSize = 20;
export const radarRequestTimeoutMs = 20_000;
export const radarRateLimitRetryAttempts = 3;
export const radarRateLimitBackoffMs = 1_000;
export const radarRateLimitBackoffMaxMs = 10_000;
// OTIMIZAÇÃO: Aumentar batch size de 3 para 5 para reduzir overhead de batches sequenciais
// Cada batch é um await Promise.all, então menos batches = menos latência
export const radarRequestBatchSize = 5;

// Search scope settings
export const radarPagesPerScopeOpenDefault = 5;
export const radarPagesPerScopeOpenFocused = 12;
export const radarPagesPerScopeOpenWithKeyword = 20;
export const radarPagesPerScopePublishedDefault = 3;
export const radarPagesPerScopePublishedFocused = 8;
export const radarPagesPerScopePublishedWithKeyword = 15;
export const radarMaxUfScopesWithExpandedPages = 3;

// In-memory cache settings
// OTIMIZAÇÃO: Aumentar TTL de 3 para 5 minutos para reduzir chamadas à API
// Buscas similares (mesma query + filtros) serão servidas do cache
export const radarSearchCacheTtlMs = 300_000; // 5 minutos
export const radarSearchCacheMaxEntries = 150;
export const radarDetailCacheTtlMs = 1000 * 60 * 4;
export const radarDetailCacheMaxEntries = 120;
export const radarItemResultsCacheTtlMs = 1000 * 60 * 30;
export const radarItemResultsCacheMaxEntries = 400;

// Persistent (DB) cache settings
export const radarPersistentCacheOpenTtlMs = 1000 * 60 * 20;
export const radarPersistentCachePublishedTtlMs = 1000 * 60 * 60 * 24;
export const radarPersistentCacheVersion = "v6";

// Prefetch settings
export const radarPrefetchCacheTtlMs = 1000 * 60 * 60 * 6;
export const radarPrefetchCacheMaxEntries = 80;
export const radarPrefetchMaxDocuments = 4;
export const radarImportMaxDocumentsWhenPrefetched = 6;

// Detail page settings
export const radarDetailMaxItemResultsLookups = 6;
export const radarDetailItemResultsBatchSize = 4;
export const radarDetailItemsTimeoutMs = 15_000;
export const radarDetailFilesTimeoutMs = 15_000;
export const radarDetailItemResultsTimeoutMs = 10_000;

// Index sync settings
export const radarIndexSyncStateKey = "pncp-opportunities-open";
export const radarIndexSyncPageSize = 100;
export const radarIndexSyncMaxPagesDefault = 50;
export const radarIndexSyncBatchSizeDefault = 3;
export const radarIndexFreshnessMsDefault = 1000 * 60 * 45;
export const radarOpenLookaheadDaysDefault = 365;

// Supplement / primary search settings
export const radarPncpSearchSupplementEnabledDefault = true;
export const radarPncpSearchSupplementMaxPagesDefault = 10;
export const radarPncpSearchSupplementPageSizeDefault = 50;
export const radarPncpSearchPrimaryMaxPages = 40;

// Document download settings
export const maxDocumentsToDownload = 20;
export const maxExtractedFilesPerArchive = 40;
export const maxRemoteDownloadBytes = 12 * 1024 * 1024;
export const maxExtractedArchiveBytes = 18 * 1024 * 1024;
export const maxExtractedFileBytes = 8 * 1024 * 1024;
export const remoteDownloadTimeoutMs = 12_000;
export const archiveExtractionTimeoutMs = 25_000;

// Analysis processing
export const radarAnalysisProcessingFreshWindowMs = 30 * 60 * 1000;

// Default modality IDs
export const defaultModalityIds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];

// 28 UFs do Brasil (27 estados + DF) para sync por estado
export const allBrazilianUfs = [
  "AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS",
  "MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC",
  "SP","SE","TO"
] as const;

// Máximo de páginas por UF no sync (cada UF retorna ~50 itens/página)
export const radarSyncMaxPagesPerUf = 100;
