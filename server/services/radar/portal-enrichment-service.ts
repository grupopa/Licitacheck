import { PortalEnrichmentStatus, Prisma } from "@prisma/client";

import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import {
  classifyOpportunityDuplicate,
  type OpportunityDuplicateMatch
} from "@/server/services/radar/opportunity-normalization";
import { saveNormalizedOpportunityItems } from "@/server/services/radar/opportunity-item-normalization";
import { portalConnectors } from "@/server/services/radar/portal-connectors/origin-url-portal-connectors";
import type {
  PortalConnector,
  PortalOpportunityMatch,
  PortalOpportunitySnapshot
} from "@/server/services/radar/portal-connectors/portal-connector";

const portalLogger = logger.child({
  scope: "portal-enrichment"
});

const defaultPortalEnrichmentLimit = 25;
const defaultPortalEnrichmentConcurrency = 2;

export type PortalEnrichmentInput = {
  portal?: string | null;
};

export type PortalEnrichmentResult = {
  opportunityId: string;
  checkedPortals: number;
  disabledSkipped: number;
  strongMatches: number;
  candidates: number;
  enriched: boolean;
  status: PortalEnrichmentStatus;
  error: string | null;
  durationMs: number;
};

export type PortalEnrichmentBatchSummary = {
  opportunitiesChecked: number;
  portalSearched: number;
  strongMatches: number;
  candidates: number;
  enriched: number;
  failed: number;
  disabledSkipped: number;
  averageProcessingTimeMs: number;
};

export async function enrichOpportunityFromPortals(
  opportunityId: string,
  input: PortalEnrichmentInput = {}
): Promise<PortalEnrichmentResult> {
  const startedAt = Date.now();
  const opportunity = await prisma.radarOpportunityIndex.findUnique({
    where: {
      numeroControlePncp: opportunityId
    },
    select: {
      numeroControlePncp: true,
      portalStatus: true,
      sourceUrl: true,
      editalAvailable: true,
      linkSistemaOrigem: true,
      enrichmentAttemptCount: true,
      agency: true,
      agencyNormalized: true,
      modalidadeNome: true,
      modalidadeNormalized: true,
      processo: true,
      externalProcessNumber: true,
      procurementNumber: true,
      objetoCompra: true,
      dataPublicacaoPncp: true,
      dataAberturaProposta: true,
      uf: true,
      city: true,
      linkProcessoEletronico: true
    }
  });

  if (!opportunity) {
    return {
      opportunityId,
      checkedPortals: 0,
      disabledSkipped: 0,
      strongMatches: 0,
      candidates: 0,
      enriched: false,
      status: "FAILED",
      error: "Opportunity not found",
      durationMs: Date.now() - startedAt
    };
  }

  const connectors = resolvePortalConnectors(input.portal);
  const result: PortalEnrichmentResult = {
    opportunityId,
    checkedPortals: 0,
    disabledSkipped: 0,
    strongMatches: 0,
    candidates: 0,
    enriched: false,
    status: opportunity.portalStatus,
    error: null,
    durationMs: 0
  };

  await prisma.radarOpportunityIndex.update({
    where: { numeroControlePncp: opportunityId },
    data: {
      portalStatus: "PENDING",
      processingStage: "ENRICHING",
      lastProcessedAt: new Date(),
      enrichmentAttemptCount: {
        increment: 1
      },
      nextEnrichmentAttemptAt: null,
      enrichmentError: null
    }
  });

  try {
    const matches: Array<{ connector: PortalConnector; match: PortalOpportunityMatch; duplicate: OpportunityDuplicateMatch }> = [];

    for (const connector of connectors) {
      if (!connector.isEnabled()) {
        result.disabledSkipped += 1;
        portalLogger.info("Portal enrichment connector skipped because disabled.", {
          opportunityId,
          portal: connector.key
        });
        continue;
      }

      result.checkedPortals += 1;
      const candidates = await withTimeout(
        connector.searchOpportunity(opportunity),
        connector.timeoutMs,
        [] as PortalOpportunityMatch[]
      );

      portalLogger.info("Portal enrichment searched connector.", {
        opportunityId,
        portal: connector.key,
        candidates: candidates.length,
        status: connector.status
      });

      for (const match of candidates) {
        const duplicate = classifyPortalMatch(opportunity, match);
        portalLogger.info("Portal enrichment candidate classified.", {
          opportunityId,
          portal: connector.key,
          sourceUrl: match.sourceUrl,
          classification: duplicate.kind,
          score: duplicate.score,
          reason: duplicate.reason
        });
        if (duplicate.kind === "STRONG" || duplicate.kind === "PROBABLE") {
          matches.push({ connector, match, duplicate });
        }
      }
    }

    const strong = matches.find((item) => item.duplicate.kind === "STRONG");
    if (strong) {
      portalLogger.info("Portal enrichment selected strong match.", {
        opportunityId,
        portal: strong.connector.key,
        sourceUrl: strong.match.sourceUrl,
        score: strong.duplicate.score,
        reason: strong.duplicate.reason
      });
      result.strongMatches += 1;
      const metadata = await strong.connector.extractLightweightMetadata(strong.match);
      const editalLinks = await strong.connector.getEditalLinks(strong.match);
      const itemList =
        Array.isArray(metadata.itemList) && metadata.itemList.length > 0
          ? metadata.itemList
          : await strong.connector.getItemList(strong.match);
      const sourceUrl = strong.connector.getSourceUrl(strong.match) ?? metadata.sourceUrl;
      const connectorNeedsManualAccess = strong.connector.status !== "active";
      const rawMetadata = toPrismaJson({
        ...metadata.rawMetadata,
        portal: strong.connector.key,
        portalStatus: strong.connector.status,
        editalLinks,
        itemList,
        matchReason: strong.duplicate.reason,
        matchScore: strong.duplicate.score
      });

      await prisma.radarOpportunityIndex.update({
        where: { numeroControlePncp: opportunityId },
        data: {
          portalStatus: connectorNeedsManualAccess ? "DISABLED" : "ENRICHED",
          processingStage: connectorNeedsManualAccess ? "BASIC" : "ENRICHED",
          portalSourceName: strong.connector.name,
          portalSourceUrl: sourceUrl,
          portalRawMetadata: rawMetadata,
          portalEnrichedAt: new Date(),
          lastProcessedAt: new Date(),
          lastEnrichmentDurationMs: Date.now() - startedAt,
          nextEnrichmentAttemptAt: null,
          enrichmentCandidate: Prisma.JsonNull,
          enrichmentError: connectorNeedsManualAccess
            ? `Portal ${strong.connector.name} exige acesso manual/captcha ou endpoint estável não mapeado.`
            : null,
          sourceUrl: sourceUrl ?? opportunity.sourceUrl,
          externalPortalName: strong.connector.name,
          editalAvailable: opportunity.editalAvailable || editalLinks.length > 0,
          linkSistemaOrigem: sourceUrl ?? opportunity.linkSistemaOrigem
        }
      });

      if (!connectorNeedsManualAccess && itemList.length > 0) {
        await saveNormalizedOpportunityItems({
          opportunityId,
          source: "PORTAL",
          rawItems: itemList
        });
      }

      result.enriched = !connectorNeedsManualAccess;
      result.status = connectorNeedsManualAccess ? "DISABLED" : "ENRICHED";
      result.durationMs = Date.now() - startedAt;
      portalLogger.info("Portal enrichment strong match processed.", {
        opportunityId,
        portal: strong.connector.key,
        status: result.status,
        sourceUrl,
        durationMs: result.durationMs
      });
      return result;
    }

    const probable = matches.find((item) => item.duplicate.kind === "PROBABLE");
    if (probable) {
      portalLogger.info("Portal enrichment selected candidate match.", {
        opportunityId,
        portal: probable.connector.key,
        sourceUrl: probable.match.sourceUrl,
        score: probable.duplicate.score,
        reason: probable.duplicate.reason
      });
      result.candidates += 1;
      await prisma.radarOpportunityIndex.update({
        where: { numeroControlePncp: opportunityId },
        data: {
          portalStatus: "CANDIDATE",
          processingStage: "ENRICHED",
          portalSourceName: probable.connector.name,
          portalSourceUrl: probable.match.sourceUrl,
          enrichmentCandidate: toPrismaJson({
            portal: probable.connector.key,
            portalName: probable.connector.name,
            sourceUrl: probable.match.sourceUrl,
            connectorStatus: probable.connector.status,
            matchReason: probable.duplicate.reason,
            matchScore: probable.duplicate.score,
            rawMetadata: probable.match.rawMetadata
          }),
          portalEnrichedAt: new Date(),
          lastProcessedAt: new Date(),
          lastEnrichmentDurationMs: Date.now() - startedAt,
          nextEnrichmentAttemptAt: null,
          enrichmentError: null
        }
      });
      result.status = "CANDIDATE";
      result.durationMs = Date.now() - startedAt;
      return result;
    }

    const nextAttemptAt = computeNextEnrichmentAttemptAt(opportunity.enrichmentAttemptCount + 1);
    await prisma.radarOpportunityIndex.update({
      where: { numeroControlePncp: opportunityId },
      data: {
        portalStatus: result.disabledSkipped > 0 && result.checkedPortals === 0 ? "DISABLED" : "FAILED",
        processingStage: "BASIC",
        portalEnrichedAt: new Date(),
        lastProcessedAt: new Date(),
        lastEnrichmentDurationMs: Date.now() - startedAt,
        nextEnrichmentAttemptAt: result.disabledSkipped > 0 && result.checkedPortals === 0 ? null : nextAttemptAt,
        enrichmentError:
          result.disabledSkipped > 0 && result.checkedPortals === 0
            ? "All requested portal connectors are disabled."
            : "No portal match found."
      }
    });
    result.status = result.disabledSkipped > 0 && result.checkedPortals === 0 ? "DISABLED" : "FAILED";
    result.error = result.disabledSkipped > 0 && result.checkedPortals === 0 ? null : "No portal match found.";
    result.durationMs = Date.now() - startedAt;
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown portal enrichment error";
    const nextAttemptAt = computeNextEnrichmentAttemptAt(opportunity.enrichmentAttemptCount + 1);
    await prisma.radarOpportunityIndex.update({
      where: { numeroControlePncp: opportunityId },
      data: {
        portalStatus: "FAILED",
        processingStage: "BASIC",
        enrichmentError: message,
        portalEnrichedAt: new Date(),
        lastProcessedAt: new Date(),
        lastEnrichmentDurationMs: Date.now() - startedAt,
        nextEnrichmentAttemptAt: nextAttemptAt
      }
    });
    result.status = "FAILED";
    result.error = message;
    result.durationMs = Date.now() - startedAt;
    portalLogger.error("Portal enrichment failed.", { opportunityId, durationMs: result.durationMs, error });
    return result;
  }
}

export async function enrichPendingPncpOpportunities(input: {
  limit?: number;
  portal?: string | null;
  concurrency?: number;
} = {}): Promise<PortalEnrichmentBatchSummary> {
  const limit = clampNumber(input.limit, defaultPortalEnrichmentLimit, 1, 200);
  const concurrency = clampNumber(input.concurrency, defaultPortalEnrichmentConcurrency, 1, 5);
  const rows = await prisma.radarOpportunityIndex.findMany({
    where: {
      source: "PNCP",
      processingStage: {
        in: ["BASIC", "ENRICHING"]
      },
      OR: [
        {
          portalStatus: {
            in: ["PENDING", "NONE"]
          }
        },
        {
          AND: [
            {
              portalStatus: "FAILED"
            },
            {
              OR: [
                { nextEnrichmentAttemptAt: null },
                { nextEnrichmentAttemptAt: { lte: new Date() } }
              ]
            }
          ]
        }
      ]
    },
    orderBy: [
      { portalEnrichedAt: "asc" },
      { sourceCapturedAt: "desc" }
    ],
    select: {
      numeroControlePncp: true
    },
    take: limit
  });

  const summary: PortalEnrichmentBatchSummary = {
    opportunitiesChecked: 0,
    portalSearched: 0,
    strongMatches: 0,
    candidates: 0,
    enriched: 0,
    failed: 0,
    disabledSkipped: 0,
    averageProcessingTimeMs: 0
  };
  const durations: number[] = [];

  for (let index = 0; index < rows.length; index += concurrency) {
    const chunk = rows.slice(index, index + concurrency);
    const results = await Promise.all(
      chunk.map((row) =>
        enrichOpportunityFromPortals(row.numeroControlePncp, {
          portal: input.portal
        })
      )
    );

    for (const result of results) {
      summary.opportunitiesChecked += 1;
      summary.portalSearched += result.checkedPortals;
      summary.strongMatches += result.strongMatches;
      summary.candidates += result.candidates;
      summary.disabledSkipped += result.disabledSkipped;
      durations.push(result.durationMs);
      if (result.enriched) summary.enriched += 1;
      if (result.status === "FAILED") summary.failed += 1;
    }
  }

  summary.averageProcessingTimeMs =
    durations.length > 0 ? Math.round(durations.reduce((sum, duration) => sum + duration, 0) / durations.length) : 0;
  portalLogger.info("Portal enrichment batch completed.", {
    ...summary,
    successRate:
      summary.opportunitiesChecked > 0
        ? Number((summary.enriched / summary.opportunitiesChecked).toFixed(4))
        : 0
  });
  return summary;
}

export async function getPortalMatchCandidates(opportunity: PortalOpportunitySnapshot) {
  const candidates: Array<{ portal: string; match: PortalOpportunityMatch; classification: OpportunityDuplicateMatch }> = [];
  for (const connector of portalConnectors) {
    if (!connector.isEnabled()) {
      continue;
    }
    const matches = await withTimeout(
      connector.searchOpportunity(opportunity),
      connector.timeoutMs,
      [] as PortalOpportunityMatch[]
    );
    for (const match of matches) {
      candidates.push({
        portal: connector.key,
        match,
        classification: classifyPortalMatch(opportunity, match)
      });
    }
  }
  return candidates;
}

function classifyPortalMatch(opportunity: PortalOpportunitySnapshot, match: PortalOpportunityMatch) {
  if (match.portal === "pcp" && match.rawMetadata?.matchSource === "pncp-origin-url" && match.sourceUrl) {
    return {
      kind: "STRONG" as const,
      matchedId: match.sourceUrl,
      matchedSource: "PORTAL",
      score: 1,
      reason: "strong portal match; PNCP official origin URL points to PCP process"
    };
  }

  const portalRanking = readPortalRanking(match);
  if (match.portal === "pcp" && portalRanking?.classification === "HIGH" && match.sourceUrl) {
    return {
      kind: "STRONG" as const,
      matchedId: match.sourceUrl,
      matchedSource: "PORTAL",
      score: portalRanking.score,
      reason: `strong PCP keyword match; ${portalRanking.reasons?.join("; ") || "high ranking score"}`
    };
  }

  if (match.portal === "pcp" && portalRanking?.classification === "MEDIUM" && match.sourceUrl) {
    return {
      kind: "PROBABLE" as const,
      matchedId: match.sourceUrl,
      matchedSource: "PORTAL",
      score: portalRanking.score,
      reason: `probable PCP keyword match; ${portalRanking.reasons?.join("; ") || "medium ranking score"}`
    };
  }

  return classifyOpportunityDuplicate(
    {
      id: opportunity.numeroControlePncp,
      source: "PNCP",
      agency: opportunity.agency,
      agencyNormalized: opportunity.agencyNormalized,
      modality: opportunity.modalidadeNome,
      modalidadeNormalized: opportunity.modalidadeNormalized,
      processNumber: opportunity.processo,
      externalProcessNumber: opportunity.externalProcessNumber,
      procurementNumber: opportunity.procurementNumber,
      objectSummary: opportunity.objetoCompra,
      publicationDate: opportunity.dataPublicacaoPncp,
      openingDate: opportunity.dataAberturaProposta
    },
    {
      id: match.sourceUrl,
      source: "PORTAL",
      agency: match.agency,
      modality: match.modality,
      processNumber: match.processNumber,
      procurementNumber: match.procurementNumber,
      objectSummary: match.objectSummary,
      publicationDate: match.publicationDate,
      openingDate: match.openingDate
    }
  );
}

function readPortalRanking(match: PortalOpportunityMatch) {
  const ranking = match.rawMetadata?.ranking;
  if (!ranking || typeof ranking !== "object" || Array.isArray(ranking)) {
    return null;
  }

  const payload = ranking as {
    classification?: unknown;
    score?: unknown;
    reasons?: unknown;
  };
  if (payload.classification !== "HIGH" && payload.classification !== "MEDIUM" && payload.classification !== "LOW") {
    return null;
  }

  return {
    classification: payload.classification,
    score: typeof payload.score === "number" ? payload.score : 0,
    reasons: Array.isArray(payload.reasons)
      ? payload.reasons.filter((reason): reason is string => typeof reason === "string")
      : []
  };
}

function toPrismaJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function resolvePortalConnectors(portal?: string | null) {
  if (!portal) {
    return portalConnectors;
  }

  const normalized = portal.trim().toLowerCase();
  return portalConnectors.filter((connector) => connector.key === normalized || connector.name.toLowerCase() === normalized);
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

function clampNumber(value: number | undefined, fallback: number, min: number, max: number) {
  const parsed = Number(value ?? fallback);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return Math.max(min, Math.min(Math.trunc(parsed), max));
}

function computeNextEnrichmentAttemptAt(attemptCount: number) {
  const minutes = Math.min(240, Math.max(5, 5 * 2 ** Math.max(0, attemptCount - 1)));
  return new Date(Date.now() + minutes * 60_000);
}
