/**
 * Radar Prefetch Service — Opportunity document prefetching.
 *
 * Extracted from radar-opportunity-service.ts (M5C).
 * Downloads and caches opportunity documents for fast analysis.
 */

import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { logger } from "@/server/infra/logging/logger";
import { radarPrefetchMaxDocuments } from "@/server/services/radar/radar-constants";
import {
  sortPncpFilesForEditalDiscovery,
  downloadPncpFile,
  normalizeDownloadedFile,
  inferMimeType,
  isSupportedUploadMimeType,
} from "@/server/services/radar/radar-file-download";
import { parseNumeroControlePncp } from "@/server/services/radar/radar-search-helpers";
import { fetchRadarImportDetail, fetchRadarImportFiles } from "@/server/application/radar/import/radar-import-service";
import {
  readPrefetchCache,
  writePrefetchCache,
  getPrefetchInflight,
  setPrefetchInflight,
  deletePrefetchInflight,
} from "@/server/application/radar/cache/radar-cache-service";
import type {
  PncpFileReference,
  RadarPrefetchedDocument,
  RadarPrefetchEntry,
} from "@/server/services/radar/radar-server-types";

const radarPrefetchLogger = logger.child({ scope: "radar-prefetch-service" });

async function prefetchRadarOpportunityDocuments(input: {
  files: PncpFileReference[];
  warnings: string[];
  maxDocuments: number;
}): Promise<RadarPrefetchedDocument[]> {
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), "licitacheck-radar-prefetch-"));
  const documents: RadarPrefetchedDocument[] = [];

  try {
    for (const file of sortPncpFilesForEditalDiscovery(input.files).slice(0, input.maxDocuments)) {
      if (!file.url) continue;

      const downloaded = await downloadPncpFile(file.url, file.titulo);
      if (!downloaded) {
        input.warnings.push(`Falha ao pre-carregar arquivo: ${file.titulo ?? file.url}`);
        continue;
      }

      const flattenedFiles = await normalizeDownloadedFile(downloaded, tempRoot, input.warnings);
      for (const flattened of flattenedFiles) {
        const mimeType = inferMimeType(flattened.fileName, flattened.contentType, flattened.buffer);
        if (!isSupportedUploadMimeType(mimeType)) continue;

        documents.push({
          sourceFile: file,
          fileName: flattened.fileName,
          contentType: flattened.contentType,
          buffer: flattened.buffer,
        });
      }
    }
  } finally {
    await rm(tempRoot, { recursive: true, force: true }).catch(() => undefined);
  }

  return documents;
}

/**
 * Prefetch an opportunity's detail, files, and documents.
 * Returns cached entry if already prefetched.
 */
export async function prefetchRadarOpportunity(input: {
  numeroControlePncp: string;
  maxDocuments?: number;
}): Promise<RadarPrefetchEntry | null> {
  const control = input.numeroControlePncp.trim();
  const cached = readPrefetchCache(control);
  if (cached) return cached;

  const inFlight = getPrefetchInflight(control);
  if (inFlight) return inFlight;

  const promise = (async () => {
    const parsedControl = parseNumeroControlePncp(control);
    if (!parsedControl) return null;

    const warnings: string[] = [];
    const detail = await fetchRadarImportDetail(control, parsedControl, warnings);
    const files = await fetchRadarImportFiles(control, parsedControl, warnings);
    const documents = await prefetchRadarOpportunityDocuments({
      files,
      warnings,
      maxDocuments: Math.max(
        0,
        Math.min(input.maxDocuments ?? radarPrefetchMaxDocuments, radarPrefetchMaxDocuments)
      ),
    });

    const entry: RadarPrefetchEntry = {
      numeroControlePncp: control,
      detail,
      files,
      documents,
      warnings: [...new Set(warnings)],
      prefetchedAt: Date.now(),
    };
    writePrefetchCache(entry);
    return entry;
  })()
    .catch((error) => {
      radarPrefetchLogger.warn("Radar opportunity prefetch failed.", {
        numeroControlePncp: control,
        error,
      });
      return null;
    })
    .finally(() => {
      deletePrefetchInflight(control);
    });

  setPrefetchInflight(control, promise);
  return promise;
}

/**
 * Prefetch top-ranked opportunities (fire-and-forget).
 */
export function prefetchTopRadarOpportunities(input: {
  items: Array<{
    numeroControlePncp: string;
    decisionAction?: string | null;
    decisionConfidence?: number | null;
    profileFitScore?: number | null;
    openingAt?: string | null;
  }>;
  limit?: number;
}): void {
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
      if (rightConfidence !== leftConfidence) return rightConfidence - leftConfidence;
      const leftFit = typeof left.profileFitScore === "number" ? left.profileFitScore : 0;
      const rightFit = typeof right.profileFitScore === "number" ? right.profileFitScore : 0;
      return rightFit - leftFit;
    })
    .slice(0, limit);

  for (const candidate of candidates) {
    if (readPrefetchCache(candidate.numeroControlePncp)) continue;
    void prefetchRadarOpportunity({ numeroControlePncp: candidate.numeroControlePncp });
  }
}
