/**
 * State Portal Ingestion Service — ingests opportunities from state procurement portals
 * into the RadarOpportunityIndex, following the same pattern as Licitanet.
 *
 * Uses the connector infrastructure from src/tenders/ for scraping,
 * then persists via the radar pipeline with proper deduplication.
 */

import { createHash } from "node:crypto";
import { Prisma, type OpportunityConfidence } from "@prisma/client";

import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import {
  classifyOpportunityDuplicate,
  extractImportantObjectTokens,
  normalizeAgencyName,
  normalizeModalityName,
  normalizeNoticeNumber,
  normalizeProcessNumber,
  normalizeSearchText,
  type OpportunityDuplicateMatch
} from "@/server/services/radar/opportunity-normalization";

import type { TenderSearchResult, TenderSearchParams } from "@/src/tenders/types";
import { getConnector, getEnabledConnectors, getConnectorsByIds } from "@/src/tenders/connectorRegistry";
import { tenderConfig } from "@/src/tenders/config";

const portalLogger = logger.child({ scope: "state-portal-ingestion" });
const duplicateLookbackDays = 365;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type StatePortalIngestionInput = {
  sourceIds?: string[];
  maxPages?: number;
  dryRun?: boolean;
  keyword?: string | null;
};

export type StatePortalIngestionSummary = {
  sources: string[];
  found: number;
  inserted: number;
  skipped: number;
  duplicateCandidatesMarked: number;
  errors: number;
  errorDetails: Array<{ sourceId: string; error: string }>;
  dryRun: boolean;
  durationMs: number;
};

type PortalOpportunityCandidate = {
  id: string;
  agency: string | null;
  objectSummary: string;
  modality: string | null;
  processNumber: string | null;
  procurementNumber: string | null;
  publicationDate: Date | null;
  openingDate: Date | null;
  closingDate: Date | null;
  estimatedValue: number | null;
  status: string | null;
  sourceUrl: string | null;
  portalUrl: string | null;
  editalUrl: string | null;
  rawText: string;
  confidence: OpportunityConfidence;
  uf: string | null;
  portalName: string;
  sourceId: string;
};

// ---------------------------------------------------------------------------
// Main ingestion function
// ---------------------------------------------------------------------------

export async function ingestStatePortalOpportunities(
  input: StatePortalIngestionInput = {}
): Promise<StatePortalIngestionSummary> {
  const startedAt = Date.now();
  const dryRun = input.dryRun === true;

  // Resolve which connectors to use
  const connectors = input.sourceIds
    ? getConnectorsByIds(input.sourceIds).filter((c) => c.enabled)
    : getEnabledConnectors().filter((c) => c.id !== "pncp"); // Exclude PNCP (already handled by radar)

  const summary: StatePortalIngestionSummary = {
    sources: connectors.map((c) => c.id),
    found: 0,
    inserted: 0,
    skipped: 0,
    duplicateCandidatesMarked: 0,
    errors: 0,
    errorDetails: [],
    dryRun,
    durationMs: 0
  };

  portalLogger.info("State portal ingestion starting.", {
    sources: summary.sources,
    maxPages: input.maxPages,
    dryRun
  });

  // Build search params — fetch everything (no keyword filter at connector level)
  const params: TenderSearchParams = {
    keywords: input.keyword ? [input.keyword] : [],
    maxPages: input.maxPages ?? tenderConfig.maxPagesPerSource
  };

  // Run each connector
  for (const connector of connectors) {
    try {
      portalLogger.info("Fetching from connector.", { sourceId: connector.id, name: connector.name });

      const results = await connector.search(params);
      summary.found += results.length;

      portalLogger.info("Connector fetch completed.", {
        sourceId: connector.id,
        found: results.length
      });

      // Fetch details (valor, prazo, etc.) from detail pages when available
      let enrichedResults = results;
      if (typeof connector.fetchDetails === "function") {
        const detailLimit = Math.min(results.length, 50); // Cap to avoid overload
        const detailPromises = results.slice(0, detailLimit).map((r) =>
          connector.fetchDetails!(r).catch(() => r)
        );
        const detailed = await Promise.all(detailPromises);
        enrichedResults = [...detailed, ...results.slice(detailLimit)];
      }

      // Ingest each result
      let processedCount = 0;
      let skippedNoObject = 0;
      let skippedDuplicate = 0;
      for (const result of enrichedResults) {
        const candidate = mapResultToCandidate(result, connector.name);

        if (!candidate.objectSummary || candidate.objectSummary.length < 10) {
          skippedNoObject += 1;
          continue; // Skip entries with no meaningful object text
        }

        const duplicate = dryRun
          ? buildNoDuplicateMatch()
          : await findDuplicateOpportunity(candidate);

        if (duplicate.kind === "STRONG") {
          summary.skipped += 1;
          skippedDuplicate += 1;
          continue;
        }

        if (duplicate.kind === "PROBABLE") {
          summary.duplicateCandidatesMarked += 1;
        }

        if (!dryRun) {
          await persistPortalOpportunity(candidate, duplicate);
        }
        processedCount += 1;
      }
      // Force log to stderr so it appears in journalctl
      console.error(`[portal-ingestion] ${connector.id}: processed=${processedCount} skipped=${summary.skipped} no_object=${skippedNoObject} duplicate=${skippedDuplicate} results=${enrichedResults.length}`);
      portalLogger.info(`Connector ${connector.id}: processed=${processedCount}, skipped=${summary.skipped}`, {});
      summary.inserted += processedCount;
    } catch (err) {
      summary.errors += 1;
      summary.errorDetails.push({
        sourceId: connector.id,
        error: err instanceof Error ? err.message : String(err)
      });
      portalLogger.error("Connector failed.", {
        sourceId: connector.id,
        error: err instanceof Error ? err.message : String(err)
      });
      // Continue with other connectors
    }
  }

  summary.durationMs = Date.now() - startedAt;

  portalLogger.info("State portal ingestion completed.", {
    ...summary,
    errorDetails: undefined // Don't log full details in summary
  });

  return summary;
}

// ---------------------------------------------------------------------------
// Mapping connector results to candidates
// ---------------------------------------------------------------------------

function mapResultToCandidate(
  result: TenderSearchResult,
  portalName: string
): PortalOpportunityCandidate {
  const confidence: OpportunityConfidence =
    result.orgao && result.objeto && (result.dataAbertura || result.dataPublicacao)
      ? "HIGH"
      : result.objeto && result.objeto.length > 30
        ? "MEDIUM"
        : "LOW";

  const id = buildPortalOpportunityId(result);

  return {
    id,
    agency: result.orgao || null,
    objectSummary: result.objeto,
    modality: result.modalidade || null,
    processNumber: result.processo || null,
    procurementNumber: result.numero || null,
    publicationDate: parseIsoDate(result.dataPublicacao),
    openingDate: parseIsoDate(result.dataAbertura),
    closingDate: parseIsoDate(result.dataEncerramento),
    estimatedValue: typeof result.valorEstimado === "number" ? result.valorEstimado : null,
    status: result.status || null,
    sourceUrl: result.processUrl || result.portalUrl || null,
    portalUrl: result.portalUrl || null,
    editalUrl: result.editalUrl || null,
    rawText: result.rawText || result.objeto,
    confidence,
    uf: result.uf || null,
    portalName,
    sourceId: result.sourceId
  };
}

function buildPortalOpportunityId(result: TenderSearchResult): string {
  // Generate a stable ID based on the result's fingerprint
  const prefix = `PORTAL-${result.sourceId.toUpperCase()}`;
  return `${prefix}-${result.fingerprint}`;
}

// ---------------------------------------------------------------------------
// Deduplication (same pattern as Licitanet)
// ---------------------------------------------------------------------------

async function findDuplicateOpportunity(candidate: PortalOpportunityCandidate) {
  const since = candidate.publicationDate ?? candidate.openingDate ?? new Date();
  const lookback = new Date(since);
  lookback.setDate(lookback.getDate() - duplicateLookbackDays);

  const agencyNormalized = normalizeAgencyName(candidate.agency);
  const modalityNormalized = normalizeModalityName(candidate.modality);
  const processNumber = normalizeProcessNumber(candidate.processNumber);
  const procurementNumber = normalizeNoticeNumber(candidate.procurementNumber);
  const objectTokens = extractImportantObjectTokens(candidate.objectSummary);

  const duplicateWhereClauses = [
    processNumber ? { externalProcessNumber: { contains: processNumber } } : undefined,
    procurementNumber ? { procurementNumber: { contains: procurementNumber } } : undefined,
    agencyNormalized ? { agencyNormalized: { contains: agencyNormalized.slice(0, 80) } } : undefined,
    objectTokens[0] ? { queryTextNormalized: { contains: objectTokens[0] } } : undefined
  ].filter(Boolean) as Prisma.RadarOpportunityIndexWhereInput[];

  if (duplicateWhereClauses.length === 0) {
    return buildNoDuplicateMatch();
  }

  const rows = await prisma.radarOpportunityIndex.findMany({
    where: {
      OR: duplicateWhereClauses,
      dataPublicacaoPncp: { gte: lookback }
    },
    select: {
      numeroControlePncp: true,
      source: true,
      agency: true,
      agencyNormalized: true,
      modalidadeNome: true,
      modalidadeNormalized: true,
      procurementNumber: true,
      externalProcessNumber: true,
      objetoCompra: true,
      dataPublicacaoPncp: true,
      dataAberturaProposta: true
    },
    take: 80
  });

  let bestMatch: OpportunityDuplicateMatch = buildNoDuplicateMatch();

  for (const row of rows) {
    const duplicate = classifyOpportunityDuplicate(
      {
        id: candidate.id,
        source: "PORTAL",
        agency: candidate.agency,
        agencyNormalized,
        modality: candidate.modality,
        modalidadeNormalized: modalityNormalized,
        processNumber,
        procurementNumber,
        objectSummary: candidate.objectSummary,
        publicationDate: candidate.publicationDate,
        openingDate: candidate.openingDate
      },
      {
        id: row.numeroControlePncp,
        source: row.source,
        agency: row.agency,
        agencyNormalized: row.agencyNormalized,
        modality: row.modalidadeNome,
        modalidadeNormalized: row.modalidadeNormalized,
        externalProcessNumber: normalizeProcessNumber(row.externalProcessNumber),
        procurementNumber: normalizeNoticeNumber(row.procurementNumber),
        objetoCompra: row.objetoCompra,
        dataPublicacaoPncp: row.dataPublicacaoPncp,
        dataAberturaProposta: row.dataAberturaProposta
      }
    );

    if (duplicate.kind === "STRONG") {
      return duplicate;
    }

    if (
      duplicateRank(duplicate.kind) > duplicateRank(bestMatch.kind) ||
      (duplicateRank(duplicate.kind) === duplicateRank(bestMatch.kind) && duplicate.score > bestMatch.score)
    ) {
      bestMatch = duplicate;
    }
  }

  return bestMatch;
}

// ---------------------------------------------------------------------------
// Persistence
// ---------------------------------------------------------------------------

async function persistPortalOpportunity(
  candidate: PortalOpportunityCandidate,
  duplicate: OpportunityDuplicateMatch
) {
  const data = buildPortalOpportunityData(candidate, duplicate);

  await prisma.radarOpportunityIndex.upsert({
    where: { numeroControlePncp: candidate.id },
    create: data,
    update: {
      ...data,
      sourceCapturedAt: new Date()
    }
  });
}

function buildPortalOpportunityData(
  candidate: PortalOpportunityCandidate,
  duplicate: OpportunityDuplicateMatch
) {
  // Use LICITARDIGITAL source for Licitar Digital portal
  const source = candidate.sourceId === "licitardigital" ? "LICITARDIGITAL" : "PORTAL";

  return {
    numeroControlePncp: candidate.id,
    source: source as "PORTAL" | "LICITARDIGITAL",
    confidence: candidate.confidence,
    procurementNumber: candidate.procurementNumber,
    processo: candidate.processNumber,
    sourceUrl: candidate.sourceUrl,
    sourceRawText: candidate.rawText.slice(0, 5000),
    externalProcessNumber: candidate.processNumber ?? candidate.procurementNumber,
    externalPortalName: candidate.portalName,
    editalAvailable: true,
    possibleDuplicateOf: duplicate.kind === "PROBABLE" ? duplicate.matchedId : null,
    duplicateCandidate: duplicate.kind === "PROBABLE",
    duplicateReason: duplicate.kind === "PROBABLE" ? duplicate.reason : null,
    duplicateScore: duplicate.kind === "PROBABLE" ? duplicate.score : null,
    processingStage: "BASIC" as const,
    lastProcessedAt: new Date(),
    objetoCompra: candidate.objectSummary.slice(0, 2000),
    queryTextNormalized: normalizeSearchText(
      [
        candidate.agency,
        candidate.modality,
        candidate.processNumber,
        candidate.procurementNumber,
        candidate.objectSummary,
        candidate.uf
      ]
        .filter(Boolean)
        .join(" ")
    )?.slice(0, 2600) ?? null,
    agency: candidate.agency ?? "Órgão não informado",
    agencyNormalized: normalizeAgencyName(candidate.agency),
    uf: candidate.uf?.toUpperCase() ?? null,
    modalidadeNome: candidate.modality,
    modalidadeNormalized: normalizeModalityName(candidate.modality),
    situacaoCompraNome: candidate.status,
    situacaoNormalized: normalizeSearchText(candidate.status),
    dataPublicacaoPncp: candidate.publicationDate,
    dataAberturaProposta: candidate.openingDate,
    dataEncerramentoProposta: candidate.closingDate,
    valorTotalEstimado: candidate.estimatedValue,
    linkSistemaOrigem: candidate.editalUrl || candidate.sourceUrl,
    linkProcessoEletronico: candidate.sourceUrl,
    portalSourceUrl: candidate.editalUrl || candidate.portalUrl,
    sourceKind: `portal:${candidate.sourceId}`,
    sourceUpdatedAt: candidate.publicationDate ?? candidate.openingDate,
    sourceCapturedAt: new Date()
  } satisfies Prisma.RadarOpportunityIndexCreateInput;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildNoDuplicateMatch(): OpportunityDuplicateMatch {
  return {
    kind: "NONE",
    matchedId: null,
    matchedSource: null,
    score: 0,
    reason: "no duplicate signal"
  };
}

function duplicateRank(kind: string): number {
  switch (kind) {
    case "STRONG": return 3;
    case "PROBABLE": return 2;
    case "WEAK": return 1;
    default: return 0;
  }
}

function parseIsoDate(dateStr?: string | null): Date | null {
  if (!dateStr) return null;
  const parsed = new Date(dateStr);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}
