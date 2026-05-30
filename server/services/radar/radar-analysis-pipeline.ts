import {
  mkdtemp,
  rm
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Prisma } from "@prisma/client";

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
import { parseReportSnapshot, readAiInsightFromSnapshot } from "@/lib/report-snapshot";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";
import {
  isRecord,
  escapeSqlLikePattern,
  parsePncpDateTime
} from "@/server/services/radar/radar-utils";
import {
  radarAnalysisProcessingFreshWindowMs
} from "@/server/services/radar/radar-constants";
import {
  buildOpportunityCaseName,
  resolvePublicIdentityFromPurchaseDetail,
  fetchPncpPurchaseItems,
  withTimeout,
  mapPersistedAttachmentToPncpFileReference
} from "@/server/services/radar/radar-detail-service";
import {
  downloadPncpFile,
  normalizeDownloadedFile,
  inferDocumentBucket,
  scorePncpFileForEditalDiscovery,
  inferMimeType,
  isSupportedUploadMimeType
} from "@/server/services/radar/radar-file-download";
import {
  parseNumeroControlePncp,
  buildPncpOpportunityUrl,
  fetchPncpVisibleTitle,
  pickSessionDate
} from "@/server/services/radar/radar-search-helpers";
import {
  normalizePncpPriceRegistration,
  mapIdentityToRadarPersistence,
  buildSourceReferences,
  buildPreliminaryOpportunityDecision
} from "@/server/services/radar/radar-card-mapping";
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
  choosePrimaryPncpAttachment,
  persistPncpAttachments,
  readPncpAttachmentCollection,
  updatePncpAttachmentDownloadState,
  type PncpAttachmentCollection,
  type PncpPersistedAttachment
} from "@/server/services/radar/pncp-attachments-store";
import { createUserNotification } from "@/server/services/notifications/user-notification-service";
import type {
  PncpFileReference,
  PncpPurchaseDetail,
  PncpPurchaseItem,
  RadarAnalysisPipelineStatus,
  RadarAnalysisStartResult,
  RadarImportResult,
  RadarPrefetchedDocument,
  RadarPrefetchEntry
} from "@/server/services/radar/radar-server-types";
import {
  fetchRadarImportDetail,
  readIndexedRadarImportDetail,
  fetchRadarImportFiles,
  readRadarPrefetchCache
} from "@/server/services/radar/radar-opportunity-service";

const radarLogger = logger.child({
  scope: "radar-analysis-pipeline"
});

const radarAnalysisStartInFlight = new Map<string, Promise<RadarAnalysisStartResult>>();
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
    itemCount: input.items?.length ?? 0,
    documentLinkCount: input.files?.length ?? 0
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

    const refreshedFiles = await fetchRadarImportFiles(
      input.numeroControlePncp,
      input.parsedControl,
      warnings
    );
    if (refreshedFiles.length > 0) {
      files = refreshedFiles;
    }

    if (!attachmentCollection || refreshedFiles.length > 0) {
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
  if (!input.numeroControlePncp) {
    throw new AppError({ message: "Numero de controle PNCP obrigatorio para importacao.", code: "RADAR_MISSING_CONTROL", statusCode: 400 });
  }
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
  const freshFiles = await fetchRadarImportFiles(control, parsedControl, warnings);
  const existingAttachmentCollection = await readPncpAttachmentCollection(control);
  const initialFiles =
    freshFiles.length > 0
      ? freshFiles
      : existingAttachmentCollection?.attachments.map(mapPersistedAttachmentToPncpFileReference) ??
        prefetched?.files ??
        [];

  if (existingAttachmentCollection) {
    radarLogger.info("attachmentsPersisted", {
      editalId: control,
      reusedPersistedAttachments: true,
      attachmentsPersisted: existingAttachmentCollection.attachments.length
    });
  }

  if (freshFiles.length > 0) {
    await persistPncpAttachments({
      editalId: control,
      files: freshFiles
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
    detail,
    parsedControl,
    files: initialFiles,
    attachmentCollection: existingAttachmentCollection,
    items: initialItems,
    sessionDate,
    prefetched,
  });

  warnings.push("Licitacao enviada para analise. Todos os anexos disponíveis no PNCP serão listados, baixados e processados em segundo plano.");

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
    reportUrl: `/opportunities/${analysis.id}`,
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
  if (!input.numeroControlePNCP) {
    throw new AppError({ message: "Numero de controle PNCP obrigatorio para analise.", code: "ANALYSIS_START_MISSING_CONTROL", statusCode: 400 });
  }
  const control = input.numeroControlePNCP.trim();
  const parsedControl = parseNumeroControlePncp(control);

  if (!parsedControl) {
    throw new AppError({
      message: "Numero de controle oficial invalido para analise.",
      code: "ANALYSIS_START_INVALID_EDITAL",
      statusCode: 400,
      exposeMessage: true
    });
  }

  const existing = await findExistingRadarAnalysis({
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
    sequencialCompra: input.sequencialCompra
  });

  return {
    editalId: control,
    analysisId: imported.analysisId,
    status: imported.asyncProcessing ? "PROCESSING" : "ANALYZED",
    message: "Edital e anexos enviados para analise."
  };
}

async function findExistingRadarAnalysis(input: {
  userId: string;
  numeroControlePncp: string;
}) {
  const pncpUrl = buildPncpOpportunityUrl(input.numeroControlePncp);

  const directMatch = await prisma.analysis.findFirst({
    where: {
      userId: input.userId,
      kind: "OPPORTUNITY_SCOUT",
      pncpControlNumber: input.numeroControlePncp,
      opportunityPipelineStage: { not: "DESCARTADA" }
    },
    orderBy: { createdAt: "desc" },
    include: {
      opportunityAssessment: {
        select: { strategyActions: true }
      },
      extractedRequirements: { select: { id: true }, take: 1 },
      editalParsedDocuments: { select: { id: true }, take: 1 }
    }
  });

  if (directMatch) {
    return directMatch;
  }

  const fallbackCandidates = await prisma.analysis.findMany({
    where: {
      userId: input.userId,
      kind: "OPPORTUNITY_SCOUT",
      pncpControlNumber: null,
      opportunityPipelineStage: { not: "DESCARTADA" },
      sourceReferences: { not: Prisma.JsonNull }
    },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: {
      opportunityAssessment: {
        select: { strategyActions: true }
      },
      extractedRequirements: { select: { id: true }, take: 1 },
      editalParsedDocuments: { select: { id: true }, take: 1 }
    }
  });

  return (
    fallbackCandidates.find((analysis) =>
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
              linkUrl: `/opportunities/${input.analysisId}`,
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

    const filesToDownload = input.files
      .slice()
      .sort((left, right) => scorePncpFileForEditalDiscovery(right) - scorePncpFileForEditalDiscovery(left))
      .filter((file) => !prefetchedSourceUrls.has(file.url) && !skippedSourceUrls.has(file.url));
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
      linkUrl: `/opportunities/${input.analysisId}`,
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
