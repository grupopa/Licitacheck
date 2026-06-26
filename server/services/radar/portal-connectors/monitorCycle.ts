/**
 * Tender Monitor Cycle — orchestrates a full monitoring cycle.
 *
 * This is a convenience wrapper that combines:
 * 1. The connector search (portal-connectors/) for scraping portals
 * 2. The radar ingestion (server/services/radar/) for persistence
 *
 * For production use, prefer `ingestStatePortalOpportunities` directly.
 * This module is kept for the CLI tools.
 */

import type { MonitorCycleOptions, TenderSearchParams, TenderSearchResult } from "./types";
import { tenderConfig } from "./config";
import { tenderLogger } from "./logger";
import { MINING_ENVIRONMENTAL_KEYWORDS } from "./relevanceClassifier";
import { searchAllSources } from "./connectorRegistry";

const log = tenderLogger.child({ module: "cycle" });

// ---------------------------------------------------------------------------
// Segment keyword presets
// ---------------------------------------------------------------------------

const SEGMENT_KEYWORDS: Record<string, string[]> = {
  "mining-environmental": MINING_ENVIRONMENTAL_KEYWORDS
};

// ---------------------------------------------------------------------------
// Monitor cycle (search-only, no persistence — use ingest:portals for full pipeline)
// ---------------------------------------------------------------------------

export type MonitorCycleResult = {
  startedAt: Date;
  finishedAt: Date;
  params: TenderSearchParams;
  totalFound: number;
  highScoreResults: TenderSearchResult[];
  sourceBreakdown: Record<string, number>;
  connectorErrors: Array<{ sourceId: string; error: string }>;
};

export async function runMonitorCycle(options: MonitorCycleOptions): Promise<MonitorCycleResult> {
  const startedAt = new Date();

  // Resolve keywords (optional — for filtering results display only)
  const keywords = resolveKeywords(options);

  // Resolve date range
  const { dateFrom, dateTo } = resolveDateRange(options);

  // Build search params
  const params: TenderSearchParams = {
    keywords,
    dateFrom,
    dateTo,
    uf: options.uf,
    sourceIds: options.sourceIds,
    maxPages: options.maxPages ?? tenderConfig.maxPagesPerSource,
    maxResults: options.maxResults,
    ignoreCache: options.ignoreCache
  };

  log.info("monitor cycle starting", {
    segment: options.segment,
    keywords: keywords.length,
    dateFrom,
    dateTo,
    sources: options.sourceIds || "all enabled"
  });

  // Execute search across all sources
  const searchResult = await searchAllSources(params, options.sourceIds);

  // Filter by minimum score for display purposes
  const minScore = options.minScore ?? 0;
  const highScoreResults = searchResult.results
    .filter((r) => r.relevanceScore >= minScore)
    .sort((a, b) => b.relevanceScore - a.relevanceScore)
    .slice(0, 50);

  const connectorErrors: Array<{ sourceId: string; error: string }> = [];
  for (const run of searchResult.runs) {
    if (run.status === "failed" && run.errorMessage) {
      connectorErrors.push({ sourceId: run.sourceId, error: run.errorMessage });
    }
  }

  const finishedAt = new Date();

  log.info("monitor cycle completed", {
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    totalFound: searchResult.results.length,
    highScore: highScoreResults.length,
    errors: connectorErrors.length
  });

  return {
    startedAt,
    finishedAt,
    params,
    totalFound: searchResult.results.length,
    highScoreResults,
    sourceBreakdown: searchResult.summary.sourceBreakdown,
    connectorErrors
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function resolveKeywords(options: MonitorCycleOptions): string[] {
  if (options.keywords && options.keywords.length > 0) {
    return options.keywords;
  }

  if (options.segment && SEGMENT_KEYWORDS[options.segment]) {
    return SEGMENT_KEYWORDS[options.segment]!;
  }

  // Default: empty (fetch everything)
  return [];
}

function resolveDateRange(options: MonitorCycleOptions): { dateFrom: string; dateTo: string } {
  const now = new Date();

  if (options.dateFrom && options.dateTo) {
    return { dateFrom: options.dateFrom, dateTo: options.dateTo };
  }

  const daysAhead = options.daysAhead ?? tenderConfig.defaultDaysAhead;

  const dateFrom = options.dateFrom || formatDate(now);
  const futureDate = new Date(now);
  futureDate.setDate(futureDate.getDate() + daysAhead);
  const dateTo = options.dateTo || formatDate(futureDate);

  return { dateFrom, dateTo };
}

function formatDate(date: Date): string {
  return date.toISOString().split("T")[0]!;
}
