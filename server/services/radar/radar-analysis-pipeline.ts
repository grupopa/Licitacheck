import {
  mkdtemp,
  rm
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Prisma } from "@prisma/client";

import { prisma } from "@/server/infra/database/db";
import {
  extractRadarAnalysisDocumentBundle,
  extractRadarAnalysisRunId,
  extractRadarJobId,
  resolveRadarAnalysisReportSource,
  validateAnalysisState,
  type RadarAnalysisReportSource
} from "@/lib/radar-analysis";
import { parseAnalysisSnapshot } from "@/lib/analysis-snapshot";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";
import {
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
import type {
  AnalysisPort,
  CreateAnalysisInput,
  IngestDocumentInput,
  RefreshSnapshotInput,
  RerunAnalysisInput,
} from "@/server/domain/radar/analysis-port";
import { createAnalysisAdapter } from "@/server/infra/analysis/analysis-adapter";
import {
  choosePrimaryPncpAttachment,
  persistPncpAttachments,
  readPncpAttachmentCollection,
  updatePncpAttachmentDownloadState,
  type PncpAttachmentCollection,
  type PncpPersistedAttachment
} from "@/server/services/radar/pncp-attachments-store";
import { createUserNotification } from "@/server/services/notifications/user-notification-service";

// ─── AnalysisPort (dependency injection) ──────────────────────────────────────
let analysisPort: AnalysisPort | null = null;

export function setAnalysisPort(port: AnalysisPort): void {
  analysisPort = port;
}

function getAnalysisPort(): AnalysisPort {
  if (!analysisPort) {
    analysisPort = createAnalysisAdapter();
  }
  return analysisPort;
}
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
import { generatePreliminaryAiAnalysis } from "@/server/services/radar/radar-preliminary-ai-analysis";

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

    // Fire-and-forget: DeepSeek preliminary AI analysis (CNPJ + CNAEs context)
    void generatePreliminaryAiAnalysis({
      analysisId: input.analysisId,
      userId: input.userId,
      pncpMetadata: {
        objeto: detail.objetoCompra ?? "",
        orgao: detail.orgaoEntidade?.razaoSocial ?? "",
        modalidade: detail.modalidadeNome ?? null,
        valorEstimado: detail.valorTotalEstimado ?? null,
        uf: detail.unidadeOrgao?.ufSigla ?? null,
        municipio: detail.unidadeOrgao?.municipioNome ?? null,
        criterioJulgamento: null,
        modoDisputa: detail.modoDisputaNome ?? null,
        dataAberturaProposta: detail.dataAberturaProposta ?? null,
        dataEncerramentoProposta: detail.dataEncerramentoProposta ?? null,
        exclusivoMeEpp: null,
        registroPreco: typeof detail.registroPreco === "boolean" ? detail.registroPreco : null,
        items: (items ?? []).slice(0, 20).map((it) => ({
          descricao: it.descricao ?? "",
          quantidade: typeof it.quantidade === "number" ? it.quantidade : null,
          valorUnitario: typeof it.valorUnitarioEstimado === "number" ? it.valorUnitarioEstimado : null,
          unidade: it.unidadeMedida ?? null,
        })),
      },
    }).catch((err) => {
      radarLogger.warn("Preliminary AI analysis (DeepSeek) failed, non-blocking.", {
        analysisId: input.analysisId,
        error: (err as Error).message,
      });
    });


    // AI Lab fast path: análise PNCP assíncrona via serviço externo
    const aiLabFastPathSucceeded = await triggerAiLabPncpAnalysis({
      userId: input.userId,
      analysisId: input.analysisId,
      numeroControlePNCP: input.numeroControlePncp,
      pncpId: input.pncpId,
      ano: input.ano,
      sequencialCompra: input.sequencialCompra,
    }).catch((error) => {
      radarLogger.warn("AI Lab PNCP fast path failed, falling back to local analysis.", {
        numeroControlePncp: input.numeroControlePncp,
        error: String(error),
      });
      return false;
    });

    if (!aiLabFastPathSucceeded) {
      await getAnalysisPort().refreshSnapshot({
        userId: input.userId,
        analysisId: input.analysisId,
        aiMode: "DEFAULT",
        requireAiInsight: false
      });
      // Remove the preliminary marker so resolveRadarAnalysisPipelineStatus
      // can treat the assessment as non-preliminary once rerunAnalysis runs.
      await removePreliminaryMarkerFromAssessment(input.analysisId);
    }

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
      message: "Número de controle oficial inválido para importação.",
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
  const analysis = await getAnalysisPort().createAnalysis({
    userId: input.userId,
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
  if (input.controls.length === 0) {
    return [];
  }

  const directRows = await prisma.$queryRaw<RadarAnalysisStateCandidateRow[]>(Prisma.sql`
    SELECT DISTINCT ON (a."id")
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
      AND a."pncpControlNumber" IN (${Prisma.join(input.controls.map((c) => Prisma.sql`${c}`))})
    ORDER BY a."id", a."createdAt" DESC
    LIMIT ${Math.min(Math.max(input.controls.length * 4, 80), 400)}
  `);

  const directIds = new Set(directRows.map((row) => row.id));
  const mappedDirect = directRows.map((row) => ({
    id: row.id,
    sourceReferences: row.sourceReferences,
    opportunityPipelineStage: row.opportunityPipelineStage,
    updatedAt: row.updatedAt,
    opportunityAssessment: row.strategyActions == null ? null : { strategyActions: row.strategyActions },
    hasExtractedRequirements: row.hasExtractedRequirements,
    hasParsedDocuments: row.hasParsedDocuments,
    activeDocumentJobCount: Number(row.activeDocumentJobCount)
  }));

  const referencePredicates = input.controls.flatMap((control) => {
    const escapedControl = `%${escapeSqlLikePattern(control)}%`;
    const escapedUrl = `%${escapeSqlLikePattern(buildPncpOpportunityUrl(control))}%`;

    return [
      Prisma.sql`a."sourceReferences"::text LIKE ${escapedControl} ESCAPE '\\'`,
      Prisma.sql`a."sourceReferences"::text LIKE ${escapedUrl} ESCAPE '\\'`
    ];
  });

  if (referencePredicates.length === 0) {
    return mappedDirect;
  }

  const fallbackRows = await prisma.$queryRaw<RadarAnalysisStateCandidateRow[]>(Prisma.sql`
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

  const allCandidates = [...mappedDirect];

  for (const row of fallbackRows) {
    if (!directIds.has(row.id)) {
      allCandidates.push({
        id: row.id,
        sourceReferences: row.sourceReferences,
        opportunityPipelineStage: row.opportunityPipelineStage,
        updatedAt: row.updatedAt,
        opportunityAssessment: row.strategyActions == null ? null : { strategyActions: row.strategyActions },
        hasExtractedRequirements: row.hasExtractedRequirements,
        hasParsedDocuments: row.hasParsedDocuments,
        activeDocumentJobCount: Number(row.activeDocumentJobCount)
      });
    }
  }

  return allCandidates;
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

function hasProfessionalReportSnapshot(snapshot: unknown) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    return false;
  }

  const aiInsight = (snapshot as { aiInsight?: unknown }).aiInsight;
  if (!aiInsight || typeof aiInsight !== "object" || Array.isArray(aiInsight)) {
    return false;
  }

  const professionalReport = (aiInsight as { professionalReport?: unknown }).professionalReport;
  return Boolean(
    professionalReport &&
      typeof professionalReport === "object" &&
      !Array.isArray(professionalReport) &&
      Object.keys(professionalReport).length > 0
  );
}

function pickPreferredRadarAnalysisSnapshot(reports: Array<{ contentSnapshot: unknown }>) {
  return (
    reports.find((report) => hasProfessionalReportSnapshot(report.contentSnapshot))?.contentSnapshot ??
    reports[0]?.contentSnapshot ??
    null
  );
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
      analysisSnapshots: {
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

  const resolvedPipelineStatus = resolveRadarAnalysisPipelineStatus({
    opportunityPipelineStage: analysis.opportunityPipelineStage,
    opportunityAssessment: analysis.opportunityAssessment,
    extractedRequirements: analysis.extractedRequirements,
    editalParsedDocuments: analysis.editalParsedDocuments,
    activeDocumentJobCount,
    updatedAt: analysis.updatedAt
  });

  const latestSnapshot = pickPreferredRadarAnalysisSnapshot(analysis.analysisSnapshots);
  const reportSnapshot = latestSnapshot ? parseAnalysisSnapshot(latestSnapshot) : null;
  const snapshotAiInsight = (latestSnapshot as Record<string, unknown> | null)?.aiInsight as Record<string, unknown> | null | undefined;
  const professionalReportData = (snapshotAiInsight?.professionalReport as Record<string, unknown> | null) ?? null;
  const pipelineStatus = professionalReportData ? "ANALYZED" : resolvedPipelineStatus;
  const analysisRunId = extractRadarAnalysisRunId(snapshotAiInsight);
  const jobId = extractRadarJobId(snapshotAiInsight);
  const analysisDocumentBundle = extractRadarAnalysisDocumentBundle({
    professionalReport: professionalReportData,
    rawResponse: snapshotAiInsight,
  });
  const decision =
    reportSnapshot?.opportunity?.finalDecision?.decision ??
    null;
  const summary =
    reportSnapshot?.opportunity?.finalDecision?.summary ??
    null;
  const hasAnalysisSnapshot = Boolean(latestSnapshot);
  const reportReady = Boolean(latestSnapshot);
  const pdfAvailable = false;
  const reportSource = resolveRadarAnalysisReportSource({
    reportReady,
    hasAnalysisSnapshot,
    hasProfessionalReport: Boolean(professionalReportData),
  });
  const lifecycleStatus =
    analysis.opportunityPipelineStage === "FAILED"
      ? "failed"
      : professionalReportData
        ? "completed"
        : pipelineStatus === "ANALYZED"
          ? "completed_preliminary"
          : "processing";

  // Validate analysis state coherence
  const validation = validateAnalysisState({
    id: analysis.id,
    status: lifecycleStatus,
    professionalReport: professionalReportData,
    pipelineStatus,
    startedAt: analysis.updatedAt,
  });

  if (!validation.valid) {
    radarLogger.warn("Analysis state validation failed.", {
      analysisId: analysis.id,
      error: validation.error,
      lifecycleStatus,
      hasProfessionalReport: Boolean(professionalReportData),
    });
  }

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
    pdfUrl: null,
    decision,
    summary,
    professionalReport: professionalReportData,
    analysisDocumentBundle,
    updatedAt: analysis.updatedAt.toISOString()
  } satisfies RadarAnalysisStatusResult;
}

export async function getRadarAnalysisStatus(input: {
  userId: string;
  analysisId: string;
}, options?: { allowReconcile?: boolean }): Promise<RadarAnalysisStatusResult | null> {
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
      message: "Número de controle oficial inválido para análise.",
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
        message: "Este edital já está em análise."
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

    const rerunTimeoutMs = 5 * 60 * 1000; // 5 minutos — limite duro para evitar hang infinito
    const rerunTimeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error("Radar reanalysis timed out after 5 minutes")), rerunTimeoutMs);
    });
    Promise.race([getAnalysisPort().rerunAnalysis({ userId: input.userId, analysisId: existing.id }), rerunTimeoutPromise]).catch(async (error) => {
      const reason = error instanceof Error ? error.message : String(error);
      radarLogger.error("Radar reanalysis failed after explicit start request.", {
        analysisId: existing.id,
        numeroControlePncp: control,
        error
      });
      // Marca o edital como falho para o polling sair do estado "processing".
      // Erros aqui são silenciosos: não queremos loop de erro.
      try {
        await prisma.analysis.update({
          where: { id: existing.id, userId: input.userId },
          data: {
            opportunityPipelineStage: "FAILED",
            opportunityAssessment: existing.opportunityAssessment
              ? {
                  update: {
                    strategyActions: [`analysis_run_failed:${reason}`]
                  }
                }
              : undefined
          }
        });
      } catch (markError) {
        radarLogger.error("Failed to mark radar analysis as FAILED.", {
          analysisId: existing.id,
          error: markError
        });
      }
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

  if (input.opportunityPipelineStage === "FAILED") {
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

async function removePreliminaryMarkerFromAssessment(analysisId: string) {
  const assessment = await prisma.opportunityAssessment.findUnique({
    where: { analysisId },
    select: { strategyActions: true }
  });

  if (!assessment || !Array.isArray(assessment.strategyActions)) {
    return;
  }

  const filtered = assessment.strategyActions
    .map((item) => String(item))
    .filter((item) => item.trim().toLowerCase() !== "analysis_stage:preliminary");

  await prisma.opportunityAssessment.updateMany({
    where: { analysisId },
    data: {
      strategyActions: filtered as unknown as Prisma.InputJsonValue
    }
  });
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
    // ─── Download files locally and process ───────────────────────────────────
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
      // Always run rerunAnalysis to create extractedRequirements and
      // editalParsedDocuments. The AI Lab professionalReport is saved
      // separately as a snapshot — both reports coexist.
      await getAnalysisPort().rerunAnalysis({ userId: input.userId, analysisId: input.analysisId });
    } catch (error) {
      await markRadarEnrichmentFailed(input.analysisId, "analysis_stage:failed_enrichment");
      radarLogger.error("Radar import analysis rerun failed after background document processing.", {
        analysisId: input.analysisId,
        numeroControlePncp: input.numeroControlePncp,
        importedFiles,
        error
      });
      try {
        // Skip AI Lab in fallback — the rerunAnalysis above already dispatched
        // a request to AI Lab that may still be processing. Calling again would
        // result in a duplicate request that returns empty {}.
        const report = await getAnalysisPort().refreshSnapshot({
          userId: input.userId,
          analysisId: input.analysisId,
          aiMode: "DEFAULT",
          requireAiInsight: false,
          skipAiLab: true,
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
      message: "A leitura do edital terminou. Clique para abrir a análise completa.",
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
      await getAnalysisPort().rerunAnalysis({ userId: input.userId, analysisId: input.analysisId });
    } catch (error) {
      warnings.push("O edital principal foi salvo, mas a reanálise inicial não concluiu nesta etapa.");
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
    const created = await getAnalysisPort().ingestDocument({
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
      const created = await getAnalysisPort().ingestDocument({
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

// ---------------------------------------------------------------------------
// AI Lab PNCP Fast Path
// ---------------------------------------------------------------------------

async function triggerAiLabPncpAnalysis(input: {
  userId: string;
  analysisId: string;
  numeroControlePNCP: string;
  pncpId?: string;
  ano?: number;
  sequencialCompra?: number;
}): Promise<boolean> {
  const { isEnabled, resolveAiLabApiKey, analyzePncp } = await import("@/server/infra/clients/ai-lab");
  const { aiLabConfig } = await import("@/server/infra/clients/ai-lab/config");

  if (!isEnabled() || !aiLabConfig.pncpEnabled()) {
    return false;
  }

  const apiKey = await resolveAiLabApiKey({ serverApiKey: aiLabConfig.apiKey() });
  if (!apiKey) {
    return false;
  }

  const result = await analyzePncp(
    {
      numeroControlePNCP: input.numeroControlePNCP,
      pncpId: input.pncpId,
      ano: input.ano,
      sequencialCompra: input.sequencialCompra,
      analysisId: input.analysisId,
    },
    apiKey,
  );

  if (!result) {
    return false;
  }

  radarLogger.info("AI Lab PNCP fast path completed.", {
    analysisId: input.analysisId,
    numeroControlePNCP: input.numeroControlePNCP,
    status: result.status,
    hasResult: !!result.result,
    resultStatus: result.result?.status,
    hasProfessionalReport: !!(result.result && (result.result as any).professionalReport),
    resultKeys: result.result ? Object.keys(result.result as object).slice(0, 10) : [],
  });

  // DEBUG: Log detailed result structure
  if (result.result) {
    const r = result.result as any;
    radarLogger.info("PNCP result structure debug.", {
      analysisId: input.analysisId,
      decision: r.decision,
      summary: r.summary ? r.summary.substring(0, 100) : null,
      risksCount: r.risks?.length ?? 0,
      requirementsCount: r.requirements?.length ?? 0,
      hasProfessionalReport: !!r.professionalReport,
      professionalReportType: typeof r.professionalReport,
      professionalReportKeys: typeof r.professionalReport === 'object' && r.professionalReport ? Object.keys(r.professionalReport) : null,
    });
  }

  // Persist the AI Lab result into an analysis snapshot so the rich
  // AiLabReport component can render professionalReport.
  // Always save when we have a result — even without professionalReport,
  // the decision/summary/risks are useful for the fallback report.
  if (result.result) {
    try {
      const decision = result.result.decision ?? "";
      const summary = result.result.summary ?? "";
      const professionalReport = result.result.professionalReport ?? null;

      await prisma.analysisSnapshot.create({
        data: {
          analysisId: input.analysisId,
          title: `AI Lab PNCP - ${input.numeroControlePNCP}`,
          status: "READY" as any,
          contentSnapshot: {
            snapshotKind: "OPPORTUNITY_SCOUT",
            summary: summary || "Análise concluída.",
            statusCounts: { COMPLIANT: 0, PARTIALLY_COMPLIANT: 0, NON_COMPLIANT: 0, MANUAL_REVIEW: 0 },
            criticalFindings: result.result.risks ?? [],
            missingDocuments: [],
            manualReviewItems: [],
            expiredItems: [],
            opportunity: {
              procurementObject: summary || "Licitação",
              procurementContext: null,
              competitionLevel: "MEDIUM",
              competitionSummary: summary || "Análise concluída.",
              pricingHighlights: [],
              clarificationTitles: [],
              impugnationTitles: [],
              strategyActions: [],
              requiredDocumentHighlights: [],
            },
            aiInsight: {
              provider: "deepseek",
              model: "deepseek-chat",
              generatedAt: new Date().toISOString(),
              ...(professionalReport ? { professionalReport: professionalReport as Prisma.InputJsonValue } : {}),
              executiveSummary: summary ?? "Análise concluída.",
              finalDecision: {
                decision,
                summary,
                basicInfo: {
                  objeto: null,
                  orgao: null,
                  dataSessao: null,
                  valorEstimado: null,
                },
                favorPoints: result.result.requirements ?? [],
                attentionPoints: result.result.risks ?? [],
                sourceVersion: "v2",
              },
              nextSteps: [],
              criticalFindings: result.result.risks ?? [],
              evidenceHighlights: result.result.requirements ?? [],
              manualReviewFocus: [],
              sectionAnalyses: [],
              appealSupportPoints: [],
              cautionNote: "Leitura assistiva gerada por IA. Valide os pontos críticos no edital oficial, anexos e documentos internos antes de protocolar proposta.",
            },
          } as any,
        },
      });

      radarLogger.info("AI Lab PNCP fast path snapshot persisted.", {
        analysisId: input.analysisId,
        hasProfessionalReport: Boolean(professionalReport),
      });
    } catch (snapshotErr) {
      radarLogger.warn("Failed to persist AI Lab PNCP snapshot.", {
        analysisId: input.analysisId,
        error: (snapshotErr as Error).message,
      });
    }

    // Remove the preliminary marker now that we have a real AI Lab result.
    await removePreliminaryMarkerFromAssessment(input.analysisId);
  }

  return true;
}
