import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";

import { buildCanonicalFinalDecisionFromAssessment } from "@/lib/final-decision";
import { readAiInsightFromAnalysisSnapshot } from "@/lib/analysis-snapshot";
import {
  formatPublicBiddingDisplay,
  resolvePublicBiddingIdentityFromAnalysis
} from "@/server/domain/bidding/resolve-bidding-identity";
import { requireFastCurrentUserForApi } from "@/server/auth/session";
import { prisma } from "@/server/infra/database/db";
import { handleApiRouteError } from "@/server/http/api-response";
import { createRouteTimer, logSlowApiRoute } from "@/server/http/timing";
import { logger } from "@/server/infra/logging/logger";
import type { AnalysisDetailView, DealBreakerFlagView, OpportunityFindingView } from "@/types/view-models";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

type IntelligenceStatus = "READY" | "NOT_STARTED" | "PROCESSING";

type CachedIntelligenceResponse = {
  expiresAt: number;
  payload: IntelligenceResponse;
};

type IntelligenceResponse =
  | {
      ok: true;
      status: "READY";
      analysis: AnalysisDetailView;
    }
  | {
      ok: true;
      status: "NOT_STARTED" | "PROCESSING";
      analysis: null;
    };

type SourceReferenceView = AnalysisDetailView["sourceReferences"][number];

const routeName = "GET /api/opportunities/[id]/intelligence";
const intelligenceCacheTtlMs = 20_000;
const INTELLIGENCE_CACHE_MAX_ENTRIES = 200;
const intelligenceCache = new Map<string, CachedIntelligenceResponse>();

function setIntelligenceCacheEntry(key: string, value: CachedIntelligenceResponse) {
  if (intelligenceCache.size >= INTELLIGENCE_CACHE_MAX_ENTRIES) {
    const oldestKey = intelligenceCache.keys().next().value;
    if (oldestKey !== undefined) {
      intelligenceCache.delete(oldestKey);
    }
  }
  intelligenceCache.set(key, value);
}

const routeLogger = logger.child({
  route: routeName
});

const opportunityIntelligenceSelect = {
  id: true,
  kind: true,
  caseName: true,
  agency: true,
  editalNumber: true,
  publicBiddingLabel: true,
  publicBiddingNumber: true,
  publicBiddingYear: true,
  publicBiddingModality: true,
  publicBiddingIdentitySource: true,
  publicBiddingIdentityConfidence: true,
  pncpControlNumber: true,
  sessionDate: true,
  competitorCnpj: true,
  notes: true,
  sourceReferences: true,
  status: true,
  overallRisk: true,
      opportunityAssessment: {
        select: {
          procurementObject: true,
          procurementContext: true,
          competitionLevel: true,
          competitionSummary: true,
          executiveStatus: true,
          commercialScore: true,
          commercialRecommendation: true,
          pricingPositioningSummary: true,
          marketSourceSummary: true,
          estimatedTotalValueCents: true,
          clarificationPoints: true,
          impugnationPoints: true,
          strategyActions: true,
          requiredDocumentHighlights: true,
          technicalQualificationNote: true,
          dealBreakerFlags: true,
          submissionMethod: true,
          submissionUrl: true,
          submissionEmail: true,
          submissionInstructions: true
    }
  },
  analysisSnapshots: {
    orderBy: {
      createdAt: "desc" as const
    },
    take: 1,
    select: {
      id: true,
      title: true,
      status: true,
      summary: true,
      storagePath: true,
      contentSnapshot: true,
      generatedAt: true
    }
  },
  extractedRequirements: {
    where: {
      OR: [
        {
          category: "QUALIFICACAO_TECNICA" as const
        },
        {
          requirementMatch: {
            status: {
              in: ["NON_COMPLIANT", "MANUAL_REVIEW"] as const
            }
          }
        }
      ]
    },
    orderBy: {
      createdAt: "asc" as const
    },
    take: 5,
    select: {
      id: true,
      category: true,
      title: true,
      description: true,
      sourceSection: true,
      sourceExcerpt: true,
      isRequired: true,
      confidence: true,
      manualEdited: true,
      requirementMatch: {
        select: {
          status: true,
          matchedDocumentIds: true,
          explanation: true,
          confidenceScore: true,
          warnings: true
        }
      }
    }
  },
  uploadedDocuments: {
    where: {
      extractionStatus: "PENDING" as const
    },
    take: 1,
    select: {
      id: true
    }
  },
  documentIngestionJobs: {
    where: {
      status: {
        in: ["QUEUED", "PROCESSING", "RETRY"]
      }
    },
    take: 1,
    select: {
      id: true
    }
  }
} satisfies Prisma.AnalysisSelect;

type OpportunityIntelligenceRecord = Prisma.AnalysisGetPayload<{
  select: typeof opportunityIntelligenceSelect;
}>;

export async function GET(request: Request, { params }: Params) {
  const timer = createRouteTimer();
  const { id } = await params;

  try {
    const user = await requireFastCurrentUserForApi(request);
    timer.mark("auth");

    const cacheKey = `${user.id}:${id}`;
    const cached = intelligenceCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      timer.mark("cache");
      const response = buildJsonResponse(cached.payload, "HIT");
      timer.mark("response");
      logTiming(timer, id, "HIT");
      return response;
    }

    if (cached) {
      intelligenceCache.delete(cacheKey);
    }
    timer.mark("cache");

    const analysis = await prisma.analysis.findFirst({
      where: {
        id,
        userId: user.id
      },
      select: opportunityIntelligenceSelect
    });
    timer.mark("db_query");

    if (!analysis) {
      const response = NextResponse.json(
        {
          error: "Oportunidade não encontrada."
        },
        {
          status: 404,
          headers: {
            "Cache-Control": "private, max-age=20"
          }
        }
      );
      timer.mark("response");
      logTiming(timer, id, "MISS");
      return response;
    }

    if (analysis.kind !== "OPPORTUNITY_SCOUT") {
      const response = NextResponse.json(
        {
          error: "Este endpoint é exclusivo para oportunidades."
        },
        {
          status: 400
        }
      );
      timer.mark("response");
      logTiming(timer, id, "MISS");
      return response;
    }

    const payload = buildIntelligenceResponse(analysis);
    setIntelligenceCacheEntry(cacheKey, {
      expiresAt: Date.now() + intelligenceCacheTtlMs,
      payload
    });

    const response = buildJsonResponse(payload, "MISS");
    timer.mark("response");
    logTiming(timer, id, "MISS", payload.status);
    return response;
  } catch (error) {
    timer.mark("response");
    logTiming(timer, id, "ERROR");
    logSlowApiRoute(routeName, timer.startedAt, { analysisId: id, failed: true });
    return handleApiRouteError({
      error,
      route: routeName,
      fallbackMessage: "Falha ao carregar a inteligência da oportunidade.",
      context: {
        analysisId: id
      }
    });
  }
}

function buildJsonResponse(payload: IntelligenceResponse, cacheStatus: "HIT" | "MISS") {
  return NextResponse.json(payload, {
    headers: {
      "Cache-Control": "private, max-age=20, stale-while-revalidate=10",
      "X-Intelligence-Cache": cacheStatus
    }
  });
}

function buildIntelligenceResponse(
  analysis: OpportunityIntelligenceRecord
): IntelligenceResponse {
  const latestReport = analysis.analysisSnapshots[0] ?? null;
  const aiInsight = latestReport?.contentSnapshot
    ? readAiInsightFromAnalysisSnapshot(latestReport.contentSnapshot)
    : null;
  const status = resolveIntelligenceStatus({
    hasAssessment: Boolean(analysis.opportunityAssessment),
    hasAiInsight: Boolean(aiInsight),
    analysisStatus: analysis.status,
    processingSignalCount: analysis.uploadedDocuments.length + analysis.documentIngestionJobs.length
  });

  if (status !== "READY") {
    return {
      ok: true,
      status,
      analysis: null
    };
  }

  const sourceReferences = readSourceReferences(analysis.sourceReferences);
  const publicIdentity = resolvePublicBiddingIdentityFromAnalysis({
    ...analysis,
    sourceReferences
  });

  return {
    ok: true,
    status,
    analysis: {
      id: analysis.id,
      kind: analysis.kind,
      caseName: analysis.caseName,
      agency: analysis.agency,
      editalNumber: formatPublicBiddingDisplay(publicIdentity),
      publicBiddingLabel: publicIdentity.publicBiddingLabel,
      publicBiddingNumber: publicIdentity.publicBiddingNumber,
      publicBiddingYear: publicIdentity.publicBiddingYear,
      publicBiddingModality: publicIdentity.publicBiddingModality,
      publicBiddingType: publicIdentity.publicBiddingType,
      publicBiddingIdentitySource: publicIdentity.source,
      publicBiddingIdentityConfidence: publicIdentity.confidence,
      pncpControlNumber: publicIdentity.pncpControlNumber,
      sessionDate: analysis.sessionDate.toISOString(),
      competitorCnpj: analysis.competitorCnpj,
      notes: analysis.notes,
      sourceReferences,
      status: analysis.status,
      overallRisk: analysis.overallRisk,
      companyCheck: null,
      opportunityAssessment: analysis.opportunityAssessment
        ? {
            procurementObject: analysis.opportunityAssessment.procurementObject,
            procurementContext: analysis.opportunityAssessment.procurementContext,
            competitionLevel: analysis.opportunityAssessment.competitionLevel,
            competitionSummary: analysis.opportunityAssessment.competitionSummary,
            executiveStatus: analysis.opportunityAssessment.executiveStatus,
            commercialScore:
              typeof analysis.opportunityAssessment.commercialScore === "number"
                ? analysis.opportunityAssessment.commercialScore
                : null,
            finalDecision: buildCanonicalFinalDecisionFromAssessment(
              analysis.opportunityAssessment,
              {
                agency: analysis.agency,
                sessionDate: analysis.sessionDate.toISOString()
              }
            ),
            commercialRecommendation: analysis.opportunityAssessment.commercialRecommendation,
            pricingPositioningSummary: analysis.opportunityAssessment.pricingPositioningSummary,
            marketSourceSummary: analysis.opportunityAssessment.marketSourceSummary,
            estimatedTotalValueCents: analysis.opportunityAssessment.estimatedTotalValueCents,
            items: [],
            pricingInsights: [],
            clarificationPoints: readOpportunityFindings(
              analysis.opportunityAssessment.clarificationPoints
            ),
            impugnationPoints: readOpportunityFindings(
              analysis.opportunityAssessment.impugnationPoints
            ),
            strategyActions: readStringArray(analysis.opportunityAssessment.strategyActions),
            requiredDocumentHighlights: readStringArray(
              analysis.opportunityAssessment.requiredDocumentHighlights
            ),
            technicalQualificationNote:
              analysis.opportunityAssessment.technicalQualificationNote,
            goNoGoScore: null,
            dealBreakerFlags: readDealBreakerFlagsFromJson(
              analysis.opportunityAssessment.dealBreakerFlags
            ),
            submissionMethod: analysis.opportunityAssessment.submissionMethod ?? "UNKNOWN",
            submissionUrl: analysis.opportunityAssessment.submissionUrl ?? null,
            submissionEmail: analysis.opportunityAssessment.submissionEmail ?? null,
            submissionInstructions: analysis.opportunityAssessment.submissionInstructions ?? null
          }
        : null,
      publicSourceChecks: [],
      uploadedDocuments: [],
      extractedRequirements: analysis.extractedRequirements.map((requirement) => ({
        id: requirement.id,
        category: requirement.category,
        title: requirement.title,
        description: requirement.description,
        sourceSection: requirement.sourceSection,
        sourceExcerpt: requirement.sourceExcerpt,
        isRequired: requirement.isRequired,
        confidence: requirement.confidence,
        manualEdited: requirement.manualEdited,
        requirementMatch: requirement.requirementMatch
          ? {
              status: requirement.requirementMatch.status,
              matchedDocumentIds: readStringArray(requirement.requirementMatch.matchedDocumentIds),
              explanation: requirement.requirementMatch.explanation,
              confidenceScore: requirement.requirementMatch.confidenceScore,
              warnings: readStringArray(requirement.requirementMatch.warnings)
            }
          : null
      })),
      analysisSnapshots: latestReport
        ? [
            {
              id: latestReport.id,
              title: latestReport.title,
              status: latestReport.status,
              summary: latestReport.summary,
              generatedAt: latestReport.generatedAt?.toISOString() ?? null,
              storagePath: latestReport.storagePath,
              aiInsight
            }
          ]
        : [],
      parsedDocument: null
    }
  };
}

function resolveIntelligenceStatus(input: {
  hasAssessment: boolean;
  hasAiInsight: boolean;
  analysisStatus: "OPEN" | "PENDING_REVIEW" | "COMPLETED";
  processingSignalCount: number;
}): IntelligenceStatus {
  if (input.hasAssessment || input.hasAiInsight) {
    return "READY";
  }

  if (input.analysisStatus === "PENDING_REVIEW" || input.processingSignalCount > 0) {
    return "PROCESSING";
  }

  return "NOT_STARTED";
}

function logTiming(
  timer: ReturnType<typeof createRouteTimer>,
  analysisId: string,
  cacheStatus: "HIT" | "MISS" | "ERROR",
  status?: IntelligenceStatus
) {
  const timing = timer.snapshot();
  const steps = {
    auth: timing.steps.auth ?? 0,
    cache: timing.steps.cache ?? 0,
    db_query: timing.steps.db_query ?? 0,
    response: timing.steps.response ?? 0
  };
  routeLogger.info("Opportunity intelligence timing.", {
    analysisId,
    cache: cacheStatus,
    status,
    totalMs: timing.totalMs,
    steps
  });
  logSlowApiRoute(routeName, timer.startedAt, {
    analysisId,
    cache: cacheStatus,
    status,
    totalMs: timing.totalMs,
    steps
  });
}

function readSourceReferences(value: Prisma.JsonValue | null): AnalysisDetailView["sourceReferences"] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item) => item && typeof item === "object")
    .map((item): SourceReferenceView => {
      const record = item as Record<string, unknown>;
      const type: SourceReferenceView["type"] =
        record.type === "page" || record.type === "document" ? record.type : undefined;
      const source: SourceReferenceView["source"] =
        record.source === "pncp" || record.source === "edital" || record.source === "inferred"
          ? record.source
          : undefined;
      const editalFetchStatus: SourceReferenceView["edital_fetch_status"] =
        record.edital_fetch_status === "pending" ||
        record.edital_fetch_status === "processing" ||
        record.edital_fetch_status === "completed" ||
        record.edital_fetch_status === "failed"
          ? record.edital_fetch_status
          : undefined;

      return {
        label: typeof record.label === "string" ? record.label : "Fonte",
        url: typeof record.url === "string" ? record.url : "",
        type,
        documentUrl: typeof record.documentUrl === "string" ? record.documentUrl : undefined,
        fileName: typeof record.fileName === "string" ? record.fileName : null,
        isPrimary: typeof record.isPrimary === "boolean" ? record.isPrimary : undefined,
        source,
        edital_fetch_status: editalFetchStatus
      };
    })
    .filter((item) => item.url.length > 0);
}

function readStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function readDealBreakerFlagsFromJson(value: unknown): DealBreakerFlagView[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item) => item && typeof item === "object")
    .map((item) => {
      const record = item as Record<string, unknown>;
      const risk: DealBreakerFlagView["risk"] =
        record.risk === "IMPEDITIVO" ? "IMPEDITIVO" : "ATENCAO";

      return {
        requirementId: typeof record.requirementId === "string" ? record.requirementId : "",
        title: typeof record.title === "string" ? record.title : "Requisito não estruturado",
        category: typeof record.category === "string" ? record.category : "OUTROS",
        risk,
        reason: typeof record.reason === "string" ? record.reason : ""
      };
    })
    .filter((item) => item.requirementId.length > 0);
}

function readOpportunityFindings(value: unknown): OpportunityFindingView[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item) => item && typeof item === "object")
    .map((item) => {
      const record = item as Record<string, unknown>;

      return {
        title: typeof record.title === "string" ? record.title : "Ponto não estruturado",
        description:
          typeof record.description === "string" ? record.description : "Sem descrição adicional.",
        severity:
          record.severity === "attention" || record.severity === "critical"
            ? record.severity
            : "attention",
        suggestedAction:
          typeof record.suggestedAction === "string"
            ? record.suggestedAction
            : "Requer revisão manual.",
        legalBasis:
          typeof record.legalBasis === "string"
            ? record.legalBasis
            : "Analisar a redação completa do edital antes de concluir."
      };
    });
}
