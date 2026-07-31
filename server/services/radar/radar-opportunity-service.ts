/**
 * Radar Opportunity Service — Thin Facade.
 *
 * This file is the public API for the radar opportunity module.
 * All logic is delegated to focused modules in server/application/radar/.
 *
 * @module radar-opportunity-service
 */

import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";

// Search orchestrator
import {
  searchRadarOpportunities,
  resolveModalityIdsFromText,
} from "@/server/application/radar/search/radar-search-orchestrator";
import { readPrefetchCache as readRadarPrefetchCache } from "@/server/application/radar/cache/radar-cache-service";

// Cache service
import {
  readSearchCache,
  writeSearchCache,
  readPrefetchCache,
  writePrefetchCache,
  readCityCodeCache,
  writeCityCodeCache,
  readStatsCache,
  writeStatsCache,
  readPersistentCache,
  writePersistentCache,
  prunePersistentCacheIfNeeded,
} from "@/server/application/radar/cache/radar-cache-service";

// Import service
import {
  fetchRadarImportDetail,
  readIndexedRadarImportDetail,
  fetchRadarImportFiles,
} from "@/server/application/radar/import/radar-import-service";

// Prefetch service
import {
  prefetchRadarOpportunity,
  prefetchTopRadarOpportunities,
} from "@/server/application/radar/prefetch/radar-prefetch-service";

// Sync service
import {
  getRadarOpportunityIndexStatus,
} from "@/server/application/radar/sync/radar-sync-service";

// Re-exports from radar-index-sync (sync operations used by consumers)
export {
  syncRadarOpportunityIndex,
  triggerRadarIndexSyncInBackground,
  getRadarIndexStatusCached,
  upsertRadarOpportunityIndexBatch,
  isRadarIndexSyncInFlight,
  isRadarPncpSearchSupplementEnabled,
  resolveRadarPncpSearchSupplementMaxPages,
  resolveRadarPncpSearchSupplementPageSize,
  resolveRadarOpenLookaheadDays,
} from "@/server/services/radar/radar-index-sync";

// Re-exports from radar-analysis-pipeline (search orchestrator re-exports these)
export {
  importRadarOpportunity,
  startRadarOpportunityAnalysis,
  resolveRadarAnalysisStatesForControls,
  getRadarAnalysisStatus,
} from "@/server/services/radar/radar-analysis-pipeline";

export type {
  RadarAnalysisStatusResult,
} from "@/server/services/radar/radar-analysis-pipeline";

// Re-export types used by consumers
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
  RadarSearchSource,
} from "@/server/services/radar/radar-server-types";

// Re-export detail service helpers used by consumers
export {
  getRadarOpportunityByControl,
  buildRadarDetailSummary,
  buildOpportunityCaseName,
  resolvePublicIdentityFromPurchaseDetail,
  mapPurchaseDetailToRadarOpportunity,
  mapPurchaseDetailToRadarOpportunityDetail,
  mapPurchaseItemToRadarDetailItem,
  mapIndexedOpportunityToPurchaseDetail,
  fetchPncpPurchaseItems,
  fetchPncpPurchaseFiles,
  parseLooseNumber,
  normalizeTextOrNull,
  withTimeout,
  filterPncpFilesBySequencial,
  mapPersistedAttachmentToPncpFileReference,
  resolvePncpFileSequencialDocumento,
} from "@/server/services/radar/radar-detail-service";

// ─── Public API — Search ────────────────────────────────────────────────────

export { searchRadarOpportunities, resolveModalityIdsFromText, readRadarPrefetchCache };
export { searchRadarOpportunitiesFromIndex } from "@/server/application/radar/search/radar-search-orchestrator";


// ─── Public API — Sync ──────────────────────────────────────────────────────

export { getRadarOpportunityIndexStatus };

// ─── Public API — Import ────────────────────────────────────────────────────

export { fetchRadarImportDetail, readIndexedRadarImportDetail, fetchRadarImportFiles };

// ─── Public API — Prefetch ──────────────────────────────────────────────────

export { prefetchRadarOpportunity, prefetchTopRadarOpportunities };
