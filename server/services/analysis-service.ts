import type {
  AnalysisStatus,
  DocumentBucket,
  DocumentCategory,
  OpportunityPipelineStage,
  Prisma,
  RequirementCategory,
  UploadedDocument
} from "@prisma/client";
import { createHash } from "crypto";

import { toPrismaJsonValue } from "@/lib/prisma-json";
import {
  readAiInsightFromSnapshot,
  type AiReportInsight
} from "@/lib/report-snapshot";
import { normalizeCnpj } from "@/lib/cnpj";
import { normalizeSearchText } from "@/lib/text";
import { canAccessWorkspaceModule } from "@/lib/tool-suite-access";
import { resolvePublicBiddingIdentity } from "@/src/lib/bidding/resolve-public-bidding-identity";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";
import { extractTextFromPDF } from "@/server/services/pdf/extract-text";
import {
  extractPdfTextPipeline,
  persistRawText
} from "@/server/services/pdf-text";
import {
  parseDocumentStructure,
  type ParsedDocument
} from "@/server/services/parser/parse-document";
import type { StructuredMetadataHints } from "@/server/services/structured-extraction/types";
import { runDecisionLlm } from "@/server/services/analysis/run-decision-llm";
import { runOpportunityDecisionEngine } from "@/server/services/analysis/run-opportunity-decision-engine";
import { detectDealBreakers } from "@/server/services/analysis/deal-breaker-service";
import { computeFeedbackScoreDelta } from "@/server/services/business-intelligence/adaptive-intelligence";
import type { GoNoGoScore } from "@/server/services/business-intelligence/types";
import {
  countAnalysesInCurrentPeriod,
  ensureUserSubscription
} from "@/server/billing/plan-service";
import { buildAiInputHash } from "@/server/services/ai/ai-hash";
import { recordAiOrchestrationEvent } from "@/server/services/ai/ai-orchestration-metrics";
import {
  readAiResponseCache,
  runWithAiInFlightDedup,
  writeAiResponseCache
} from "@/server/services/ai/ai-response-cache";
import { generateAiReportInsight } from "@/server/services/ai/report-ai-service";
import {
  analyzeEditalWithAiLab,
  analyzePncpDirectly,
  adaptAiLabToReportInsight,
  getOrProvisionAiLabKey,
  type AiLabDocumentUpload,
  type AiLabEditalAnalysisResponse,
} from "@/server/services/ai/ai-lab-client";
import { classifyDocument } from "@/server/services/classification/document-classifier";
import { evaluateCompliance } from "@/server/services/compliance/compliance-engine";
import { syncCertidaoEmpresaFromUploadedDocument } from "@/server/services/certidoes/certidoes-engine";
import { buildDocumentOperationalNotes } from "@/server/services/compliance/document-operational-metadata";
import { companyCheckService } from "@/server/services/company-check-service";
import {
  classifyDocumentRole,
  selectBestDocumentForDeepAnalysis,
  type DocumentRoleClassification
} from "@/server/services/document-intelligence/document-role";
import {
  detectDocumentFormat,
  downloadOriginalDocumentFromUrl,
  documentPipelineStatusMessage,
  isDocumentPipelineError,
  normalizeStoredMimeType,
  resolveOriginalSourceUrls,
  throwDocumentPipelineError,
  validateDocumentSourceForParse,
  type DocumentPipelineStatus
} from "@/server/services/analysis/document-source-gate";
import {
  extractRequirementsFromText
} from "@/server/services/extraction/requirement-extractor";
import {
  extractTextFromFile,
  hasMeaningfulExtractedText
} from "@/server/services/extraction/pdf-text-extractor";
import { upsertDocumentChunks } from "@/server/services/chat/document-chunk-service";
import {
  deriveOpportunityIntakeMetadata
} from "@/server/services/opportunity/opportunity-intake-metadata";
import { buildReportSnapshot } from "@/server/services/report-service";
import {
  choosePrimaryPncpAttachment,
  persistPncpAttachments,
  readPncpAttachmentCollection,
  type PncpPersistedAttachment
} from "@/server/services/radar/pncp-attachments-store";
import { fileStorage } from "@/server/services/storage/file-storage";
import {
  assertUploadBufferAllowed,
  resolveAllowedUploadMimeType,
  sanitizeUploadFileName
} from "@/server/services/storage/upload-security";
import type { AnalysisDetail, DashboardSnapshot } from "@/types/domain";

const detailInclude = {
  companyCheck: true,
  opportunityAssessment: true,
  publicSourceChecks: {
    orderBy: {
      checkedAt: "desc" as const
    }
  },
  uploadedDocuments: {
    orderBy: {
      uploadedAt: "desc" as const
    },
    // Exclude extractedText — it can be hundreds of KB per document and is not
    // needed for the detail view. Fetch it separately only when required.
    select: {
      id: true,
      analysisId: true,
      originalName: true,
      storagePath: true,
      mimeType: true,
      bucket: true,
      category: true,
      extractionStatus: true,
      classificationConfidence: true,
      parsedIssueDate: true,
      parsedExpiryDate: true,
      unreadable: true,
      fileSizeBytes: true,
      notes: true,
      uploadedAt: true,
      updatedAt: true
    }
  },
  extractedRequirements: {
    include: {
      requirementMatch: true
    },
    orderBy: {
      createdAt: "asc" as const
    }
  },
  generatedReports: {
    orderBy: {
      createdAt: "desc" as const
    }
  },
  editalParsedDocuments: {
    orderBy: {
      frozenAt: "desc" as const
    },
    take: 1
  }
} satisfies Prisma.AnalysisInclude;

const analysisLogger = logger.child({
  scope: "analysis-service"
});

const OPPORTUNITY_REJECTION_RETENTION_DAYS = 7;
const analysisUploadConcurrency = Math.min(Math.max(Number(process.env.ANALYSIS_UPLOAD_CONCURRENCY ?? "2"), 1), 4);
const documentIngestionQueueMaxAttempts = Math.min(
  Math.max(Number(process.env.DOCUMENT_INGESTION_QUEUE_MAX_ATTEMPTS ?? "3"), 1),
  8
);
const documentIngestionRetryBaseDelayMs = Math.min(
  Math.max(Number(process.env.DOCUMENT_INGESTION_QUEUE_RETRY_BASE_DELAY_MS ?? "20000"), 1000),
  15 * 60 * 1000
);
const documentIngestionWorkerMaxBatch = Math.min(
  Math.max(Number(process.env.DOCUMENT_INGESTION_QUEUE_BATCH_SIZE ?? "8"), 1),
  50
);
const documentIngestionWorkerConcurrency = Math.min(
  Math.max(Number(process.env.DOCUMENT_INGESTION_QUEUE_WORKER_CONCURRENCY ?? "2"), 1),
  6
);

type PreparedIncomingUpload = {
  file: File;
  buffer: Buffer;
  mimeType: string;
  extraction: Awaited<ReturnType<typeof extractTextFromFile>>;
  classification: ReturnType<typeof classifyDocument>;
};

type ReprocessMode = "analysis_only" | "reextract_document";

const ORIGINAL_EDITAL_NOT_FOUND_MESSAGE =
  "Documento original não localizado para este edital. Reenvie ou reimporte o arquivo para permitir nova extração.";

const rerunAnalysisSelect = {
  id: true,
  userId: true,
  kind: true,
  caseName: true,
  agency: true,
  editalNumber: true,
  sessionDate: true,
  overallRisk: true,
  status: true,
  // Excluído intencionalmente: pncpRawData (Json grande) — não é lido no caminho do rerun.
  sourceReferences: true,
  uploadedDocuments: {
    select: {
      id: true,
      storagePath: true,
      bucket: true,
      extractedText: true,
      category: true,
      originalName: true,
      unreadable: true,
      uploadedAt: true,
      extractionStatus: true,
      classificationConfidence: true,
      parsedIssueDate: true,
      parsedExpiryDate: true,
      mimeType: true,
      fileSizeBytes: true,
      analysisId: true,
      notes: true,
      updatedAt: true
    }
  },
  extractedRequirements: {
    select: {
      id: true,
      manualEdited: true,
      title: true,
      description: true,
      category: true,
      status: true,
      analysisId: true,
      confidence: true,
      sourceSection: true,
      sourceExcerpt: true,
      isRequired: true,
      createdAt: true,
      updatedAt: true
    }
  },
  opportunityAssessment: {
    select: {
      procurementObject: true,
      procurementContext: true,
      estimatedTotalValueCents: true,
      itemsSnapshot: true,
      pricingInsights: true,
      competitionSummary: true,
      executiveStatus: true
    }
  },
  editalFiles: {
    select: {
      id: true,
      storagePath: true,
      createdAt: true,
      uploadedDocument: {
        select: {
          id: true,
          storagePath: true,
          bucket: true,
          category: true,
          originalName: true,
          unreadable: true,
          extractedText: true,
          extractionStatus: true,
          uploadedAt: true,
          mimeType: true,
          fileSizeBytes: true,
          analysisId: true,
          notes: true,
          updatedAt: true,
          classificationConfidence: true,
          parsedIssueDate: true,
          parsedExpiryDate: true
        }
      }
    }
  }
} satisfies Prisma.AnalysisSelect;

type RerunAnalysisRecord = Prisma.AnalysisGetPayload<{
  select: typeof rerunAnalysisSelect;
}>;

type OriginalEditalDocument = {
  documentId: string;
  originalName: string;
  storagePath: string | null;
  mimeType: string;
  fileSizeBytes: number;
  uploadedAt: Date;
  source:
    | "uploadedDocuments.bucket"
    | "uploadedDocuments.category"
    | "uploadedDocuments.fallback"
    | "editalFiles";
  roleClassification?: DocumentRoleClassification | null;
  storageFields: {
    filePath: string | null;
    documentUrl: string | null;
    storageKey: string | null;
    blobPath: string | null;
    storagePath: string | null;
  };
};

type EditalPipelineCheckpoint = {
  analysisId: string;
  documentId?: string | null;
  originalUrl?: string | null;
  storagePath?: string | null;
  status?: DocumentPipelineStatus | "OK";
  message?: string;
  downloadStarted?: boolean;
  downloadSucceeded?: boolean;
  persistedSucceeded?: boolean;
  fileLocatedForParse?: boolean;
  textExtractionStarted?: boolean;
  textExtractionSucceeded?: boolean;
  structuredExtractionStarted?: boolean;
  structuredExtractionSucceeded?: boolean;
  businessIntelligenceStarted?: boolean;
  businessIntelligenceSucceeded?: boolean;
  extra?: Record<string, unknown>;
};

async function resolveAnalysisOriginalSource(sourceReferences: unknown) {
  const sourceResolution = resolveOriginalSourceUrls(sourceReferences);
  const pncpControl = extractPncpControlFromSourceReferences(sourceReferences);
  const attachmentCollection = pncpControl
    ? await readPncpAttachmentCollection(pncpControl)
    : null;
  const primaryAttachment = choosePrimaryPncpAttachment(attachmentCollection);

  if (!sourceResolution.documentUrl && primaryAttachment) {
    return {
      sourceResolution: {
        ...sourceResolution,
        documentUrl: primaryAttachment.downloadUrl,
        resolvedDownloadSource: "persistedAttachment" as const
      },
      pncpControl,
      attachmentCollection,
      primaryAttachment
    };
  }

  return {
    sourceResolution,
    pncpControl,
    attachmentCollection,
    primaryAttachment
  };
}

function extractPncpControlFromSourceReferences(sourceReferences: unknown) {
  if (!Array.isArray(sourceReferences)) {
    return null;
  }

  for (const item of sourceReferences) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }

    const record = item as Record<string, unknown>;
    const values = [record.url, record.pageUrl, record.documentUrl]
      .map((value) => (typeof value === "string" ? value.trim() : ""))
      .filter(Boolean);

    for (const value of values) {
      const direct = value.match(/\b(\d{14}-1-\d{1,6}\/\d{4})\b/);
      if (direct?.[1]) {
        return direct[1];
      }

      try {
        const parsed = new URL(value);
        const pageMatch = parsed.pathname.match(/^\/app\/editais\/(\d{14})\/(\d{4})\/(\d+)/);
        if (pageMatch?.[1] && pageMatch[2] && pageMatch[3]) {
          return `${pageMatch[1]}-1-${Number(pageMatch[3])}/${pageMatch[2]}`;
        }

        const fileMatch = parsed.pathname.match(/\/orgaos\/(\d{14})\/compras\/(\d{4})\/(\d+)\/arquivos\//);
        if (fileMatch?.[1] && fileMatch[2] && fileMatch[3]) {
          return `${fileMatch[1]}-1-${Number(fileMatch[3])}/${fileMatch[2]}`;
        }
      } catch {
        continue;
      }
    }
  }

  return null;
}

// Busca no índice PNCP os metadados oficiais da oportunidade correspondente ao
// número de controle e monta um `StructuredMetadataHints` que será usado como
// rede de segurança pela extração estruturada. Metadados oficiais têm score
// muito baixo (1) no extrator, então qualquer evidência real do PDF prevalece.
async function buildMetadataHintsFromPncpControl(
  pncpControl: string | null
): Promise<StructuredMetadataHints | null> {
  if (!pncpControl) {
    return null;
  }

  try {
    const record = await prisma.radarOpportunityIndex.findUnique({
      where: {
        numeroControlePncp: pncpControl
      },
      select: {
        objetoCompra: true,
        agency: true,
        modalidadeNome: true,
        modoDisputaNome: true,
        valorTotalEstimado: true,
        procurementNumber: true,
        processo: true,
        codigoUnidadeAdministrativa: true
      }
    });

    if (!record) {
      return null;
    }

    const numericValue =
      typeof record.valorTotalEstimado === "number" && Number.isFinite(record.valorTotalEstimado)
        ? record.valorTotalEstimado
        : null;

    const hints: StructuredMetadataHints = {
      source: "PNCP",
      objeto: record.objetoCompra ?? null,
      orgao: record.agency ?? null,
      uasg: record.codigoUnidadeAdministrativa ?? null,
      tipo_procedimento: record.modalidadeNome ?? null,
      modo_disputa: record.modoDisputaNome ?? null,
      numero_compra: record.procurementNumber ?? null,
      numero_processo: record.processo ?? null,
      valor_estimado:
        numericValue != null && numericValue > 0
          ? { numeric: numericValue }
          : null
    };

    return hints;
  } catch (error) {
    analysisLogger.warn("Failed to load PNCP metadata hints; continuing without them.", {
      pncpControl,
      error: error instanceof Error ? error.message : String(error)
    });
    return null;
  }
}

function logEditalPipelineCheckpoint(input: EditalPipelineCheckpoint) {
  analysisLogger.info("Edital analysis pipeline checkpoint.", {
    editalId: input.analysisId,
    analysisId: input.analysisId,
    documentId: input.documentId ?? null,
    originalUrl: input.originalUrl ?? null,
    storageKey: input.storagePath ?? null,
    filePath: input.storagePath ?? null,
    status: input.status ?? "OK",
    message: input.message ?? null,
    downloadStarted: input.downloadStarted ?? false,
    downloadSucceeded: input.downloadSucceeded ?? false,
    persistedSucceeded: input.persistedSucceeded ?? false,
    fileLocatedForParse: input.fileLocatedForParse ?? false,
    textExtractionStarted: input.textExtractionStarted ?? false,
    textExtractionSucceeded: input.textExtractionSucceeded ?? false,
    structuredExtractionStarted: input.structuredExtractionStarted ?? false,
    structuredExtractionSucceeded: input.structuredExtractionSucceeded ?? false,
    businessIntelligenceStarted: input.businessIntelligenceStarted ?? false,
    businessIntelligenceSucceeded: input.businessIntelligenceSucceeded ?? false,
    ...(input.extra ?? {})
  });
}

async function mapWithConcurrency<TInput, TOutput>(
  items: readonly TInput[],
  concurrency: number,
  worker: (item: TInput, index: number) => Promise<TOutput>
) {
  if (items.length === 0) {
    return [] as TOutput[];
  }

  const safeConcurrency = Math.max(1, Math.trunc(concurrency));
  const results = new Array<TOutput>(items.length);
  let cursor = 0;

  await Promise.all(
    Array.from({ length: Math.min(safeConcurrency, items.length) }, async () => {
      while (true) {
        const index = cursor;
        cursor += 1;

        if (index >= items.length) {
          return;
        }

        results[index] = await worker(items[index], index);
      }
    })
  );

  return results;
}

function normalizeWhitespace(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

const FREE_TRIAL_PLAN_KEY = "FREE_TRIAL";

function assertCompetitorModuleAllowed(planKey: string) {
  if (canAccessWorkspaceModule(planKey, "COMPETITOR_ANALYSIS")) {
    return;
  }

  throw new AppError({
    message:
      "Seu plano atual não inclui análise de concorrente. Faça upgrade para o plano Profissional ou Empresa.",
    code: "PLAN_COMPETITOR_ANALYSIS_BLOCKED",
    statusCode: 403,
    exposeMessage: true
  });
}

function assertSubscriptionWindowAllowsNewAnalysis(input: {
  planKey: string;
  currentPeriodEnd: Date;
}) {
  if (input.currentPeriodEnd > new Date()) {
    return;
  }

  if (input.planKey === FREE_TRIAL_PLAN_KEY) {
    throw new AppError({
      message: "Periodo gratis de 7 dias encerrado. Escolha um plano para continuar.",
      code: "FREE_TRIAL_EXPIRED",
      statusCode: 403,
      exposeMessage: true
    });
  }

  throw new AppError({
    message: "Seu periodo atual terminou. Ajuste o plano para seguir com novas analises.",
    code: "SUBSCRIPTION_PERIOD_ENDED",
    statusCode: 403,
    exposeMessage: true
  });
}

function buildAnalysisLimitMessage(planKey: string) {
  if (planKey === FREE_TRIAL_PLAN_KEY) {
    return "Teste grátis de 7 dias permite até 3 análises. Escolha um plano pago para continuar.";
  }

  return "Seu plano atingiu o limite mensal de análises. Ajuste o plano para seguir com novos casos.";
}

export async function getDashboardSnapshot(userId: string): Promise<DashboardSnapshot> {
  const [totalAnalyses, pendingReviews, reportsGenerated, recentAnalyses] =
    await Promise.all([
      prisma.analysis.count({
        where: {
          userId
        }
      }),
      prisma.analysis.count({
        where: {
          userId,
          status: "PENDING_REVIEW"
        }
      }),
      prisma.generatedReport.count({
        where: {
          analysis: {
            is: {
              userId
            }
          }
        }
      }),
      prisma.analysis.findMany({
        where: {
          userId
        },
        orderBy: {
          createdAt: "desc"
        },
        take: 5,
        include: {
          companyCheck: true,
          opportunityAssessment: true
        }
      })
    ]);

  return {
    totalAnalyses,
    pendingReviews,
    reportsGenerated,
    recentAnalyses: recentAnalyses.map((analysis) => ({
      id: analysis.id,
      kind: analysis.kind,
      caseName: analysis.caseName,
      agency: analysis.agency,
      editalNumber: analysis.editalNumber,
      overallRisk: analysis.overallRisk,
      status: analysis.status,
      sessionDate: analysis.sessionDate,
      competitorCnpj: analysis.competitorCnpj,
      companyName: analysis.companyCheck?.companyName,
      procurementObject: analysis.opportunityAssessment?.procurementObject ?? undefined
    }))
  };
}

export async function getAnalysisDetail(
  userId: string,
  analysisId: string
): Promise<AnalysisDetail | null> {
  const detail = await prisma.analysis.findUnique({
    where: {
      id: analysisId
    },
    include: detailInclude
  });

  if (!detail) {
    return null;
  }

  if (detail.userId !== userId) {
    return null;
  }

  if (detail.kind === "COMPETITOR_REVIEW") {
    const subscription = await ensureUserSubscription(userId);

    if (!canAccessWorkspaceModule(subscription.plan.key, "COMPETITOR_ANALYSIS")) {
      return null;
    }
  }

  return detail;
}

export async function createAnalysis(
  userId: string,
  input: {
    kind?: "COMPETITOR_REVIEW" | "OPPORTUNITY_SCOUT";
    caseName: string;
    agency: string;
    editalNumber: string;
    publicBiddingLabel?: string | null;
    publicBiddingNumber?: string | null;
    publicBiddingYear?: string | null;
    publicBiddingModality?: string | null;
    publicBiddingType?: string | null;
    publicBiddingIdentitySource?: string | null;
    publicBiddingIdentityConfidence?: string | null;
    pncpControlNumber?: string | null;
    pncpVisibleTitle?: string | null;
    pncpEstimatedValue?: number | string | null;
    pncpProposalStartAt?: string | Date | null;
    pncpProposalEndAt?: string | Date | null;
    pncpDisputeMode?: string | null;
    pncpPriceRegistration?: boolean | null;
    pncpBuyerName?: string | null;
    pncpBuyerUnit?: string | null;
    pncpLocation?: string | null;
    pncpRawData?: Prisma.InputJsonValue | null;
    sessionDate: string;
    competitorCnpj?: string;
    notes?: string;
    skipInitialReport?: boolean;
    sourceReferences?: Array<{
      label: string;
      url: string;
      [key: string]: unknown;
    }>;
  }
) {
  const kind = input.kind ?? "COMPETITOR_REVIEW";
  const normalizedCnpj = input.competitorCnpj ? normalizeCnpj(input.competitorCnpj) : null;
  const usage = await countAnalysesInCurrentPeriod(userId);

  assertSubscriptionWindowAllowsNewAnalysis({
    planKey: usage.subscription.plan.key,
    currentPeriodEnd: usage.subscription.currentPeriodEnd
  });

  if (kind === "COMPETITOR_REVIEW") {
    assertCompetitorModuleAllowed(usage.subscription.plan.key);
  }

  if (kind === "COMPETITOR_REVIEW" && !normalizedCnpj) {
    throw new AppError({
      message: "Informe um CNPJ válido para a análise de competidor.",
      code: "COMPETITOR_CNPJ_REQUIRED",
      statusCode: 400
    });
  }
  if (usage.count >= usage.subscription.plan.analysesPerMonth) {
    throw new AppError({
      message: buildAnalysisLimitMessage(usage.subscription.plan.key),
      code: "PLAN_ANALYSIS_LIMIT_REACHED",
      statusCode: 403
    });
  }

  analysisLogger.info("Creating analysis.", {
    userId,
    caseName: input.caseName,
    competitorCnpj: normalizedCnpj
  });

  const analysis = await prisma.analysis.create({
    data: {
      userId,
      kind,
      caseName: input.caseName,
      agency: input.agency,
      editalNumber: input.editalNumber,
      publicBiddingLabel: input.publicBiddingLabel,
      publicBiddingNumber: input.publicBiddingNumber,
      publicBiddingYear: input.publicBiddingYear,
      publicBiddingModality: input.publicBiddingModality,
      publicBiddingType: input.publicBiddingType,
      publicBiddingIdentitySource: input.publicBiddingIdentitySource,
      publicBiddingIdentityConfidence: input.publicBiddingIdentityConfidence,
      pncpControlNumber: input.pncpControlNumber,
      pncpVisibleTitle: input.pncpVisibleTitle,
      pncpEstimatedValue: input.pncpEstimatedValue,
      pncpProposalStartAt: input.pncpProposalStartAt ? new Date(input.pncpProposalStartAt) : undefined,
      pncpProposalEndAt: input.pncpProposalEndAt ? new Date(input.pncpProposalEndAt) : undefined,
      pncpDisputeMode: input.pncpDisputeMode,
      pncpPriceRegistration: input.pncpPriceRegistration,
      pncpBuyerName: input.pncpBuyerName,
      pncpBuyerUnit: input.pncpBuyerUnit,
      pncpLocation: input.pncpLocation,
      pncpRawData: input.pncpRawData ?? undefined,
      sessionDate: new Date(input.sessionDate),
      opportunityPipelineStage:
        kind === "OPPORTUNITY_SCOUT" ? "NOVA_OPORTUNIDADE" : undefined,
      competitorCnpj: normalizedCnpj ?? undefined,
      notes: input.notes,
      sourceReferences: input.sourceReferences
        ? toPrismaJsonValue(input.sourceReferences)
        : undefined,
      status: "OPEN"
    }
  });

  if (kind === "COMPETITOR_REVIEW") {
    await refreshCompanyCheck(userId, analysis.id);
  }
  if (!input.skipInitialReport) {
    await refreshReport(userId, analysis.id);
  }

  return analysis;
}

export async function createOpportunityAnalysis(
  userId: string,
  input: {
    caseName: string;
    agency: string;
    editalNumber: string;
    sessionDate: string;
    notes?: string;
  }
) {
  const usage = await countAnalysesInCurrentPeriod(userId);
  assertSubscriptionWindowAllowsNewAnalysis({
    planKey: usage.subscription.plan.key,
    currentPeriodEnd: usage.subscription.currentPeriodEnd
  });

  if (usage.count >= usage.subscription.plan.analysesPerMonth) {
    throw new AppError({
      message: buildAnalysisLimitMessage(usage.subscription.plan.key),
      code: "PLAN_ANALYSIS_LIMIT_REACHED",
      statusCode: 403
    });
  }

  analysisLogger.info("Creating opportunity analysis.", {
    userId,
    caseName: input.caseName
  });

  const analysis = await prisma.analysis.create({
    data: {
      userId,
      kind: "OPPORTUNITY_SCOUT",
      caseName: input.caseName,
      agency: input.agency,
      editalNumber: input.editalNumber,
      sessionDate: new Date(input.sessionDate),
      opportunityPipelineStage: "NOVA_OPORTUNIDADE",
      notes: input.notes,
      status: "OPEN"
    }
  });

  await refreshReport(userId, analysis.id);

  return analysis;
}

export async function createOpportunityQuickIntakeAnalysis(input: {
  userId: string;
  caseName?: string;
  agency?: string;
  editalNumber?: string;
  sessionDate?: string;
  notes?: string;
  files: Array<{
    bucket: Extract<DocumentBucket, "EDITAL" | "TERMO_REFERENCIA">;
    file: File;
  }>;
}) {
  const usage = await countAnalysesInCurrentPeriod(input.userId);
  assertSubscriptionWindowAllowsNewAnalysis({
    planKey: usage.subscription.plan.key,
    currentPeriodEnd: usage.subscription.currentPeriodEnd
  });

  if (usage.count >= usage.subscription.plan.analysesPerMonth) {
    throw new AppError({
      message: buildAnalysisLimitMessage(usage.subscription.plan.key),
      code: "PLAN_ANALYSIS_LIMIT_REACHED",
      statusCode: 403
    });
  }

  if (input.files.length === 0) {
    throw new AppError({
      message: "Envie pelo menos o edital ou o termo de referência para iniciar a leitura.",
      code: "OPPORTUNITY_INTAKE_FILES_REQUIRED",
      statusCode: 400
    });
  }

  const preparedFiles: Array<
    PreparedIncomingUpload & {
      bucket: Extract<DocumentBucket, "EDITAL" | "TERMO_REFERENCIA">;
    }
  > = await Promise.all(
    input.files.map(async (item) => ({
      bucket: item.bucket,
      ...(await prepareIncomingUpload(item.file))
    }))
  );

  const editalText = preparedFiles
    .filter((item) => item.bucket === "EDITAL")
    .map((item) => item.extraction.text)
    .filter((text): text is string => Boolean(text))
    .join("\n");
  const termText = preparedFiles
    .filter((item) => item.bucket === "TERMO_REFERENCIA")
    .map((item) => item.extraction.text)
    .filter((text): text is string => Boolean(text))
    .join("\n");
  const metadata = deriveOpportunityIntakeMetadata({
    caseName: input.caseName,
    agency: input.agency,
    editalNumber: input.editalNumber,
    sessionDate: input.sessionDate,
    notes: input.notes,
    editalText,
    termText,
    fileNames: preparedFiles.map((item) => item.file.name)
  });

  analysisLogger.info("Creating quick intake opportunity analysis.", {
    userId: input.userId,
    inferredAgency: metadata.inferredAgency,
    inferredEditalNumber: metadata.inferredEditalNumber,
    inferredSessionDate: metadata.inferredSessionDate
  });
  const publicIdentity = resolvePublicBiddingIdentity({
    title: input.editalNumber,
    extractedEditalText: editalText,
    attachmentTexts: [
      termText,
      ...preparedFiles.map((item) => item.file.name)
    ],
    objectText: metadata.inferredObject
  });

  const analysis = await prisma.analysis.create({
    data: {
      userId: input.userId,
      kind: "OPPORTUNITY_SCOUT",
      caseName: metadata.caseName,
      agency: metadata.agency,
      editalNumber: publicIdentity.publicBiddingLabel ?? metadata.editalNumber,
      publicBiddingLabel: publicIdentity.publicBiddingLabel,
      publicBiddingNumber: publicIdentity.publicBiddingNumber,
      publicBiddingYear: publicIdentity.publicBiddingYear,
      publicBiddingModality: publicIdentity.publicBiddingModality,
      publicBiddingType: publicIdentity.publicBiddingType,
      publicBiddingIdentitySource: publicIdentity.source,
      publicBiddingIdentityConfidence: publicIdentity.confidence,
      pncpControlNumber: publicIdentity.pncpControlNumber,
      sessionDate: new Date(metadata.sessionDate),
      opportunityPipelineStage: "NOVA_OPORTUNIDADE",
      notes: metadata.notes,
      status: "OPEN"
    }
  });

  const storedPaths: string[] = [];

  try {
    for (const item of preparedFiles) {
      const savedFile = await fileStorage.save({
        analysisId: analysis.id,
        originalName: item.file.name,
        buffer: item.buffer
      });
      storedPaths.push(savedFile.storagePath);

      const createdDocument = await prisma.uploadedDocument.create({
        data: buildUploadedDocumentCreateInput({
          analysisId: analysis.id,
          originalName: item.file.name,
          storagePath: savedFile.storagePath,
          mimeType: item.mimeType,
          bucket: item.bucket,
          extraction: item.extraction,
          classification: item.classification,
          fileSizeBytes: item.buffer.byteLength
        })
      });

      if (item.bucket === "EDITAL") {
        await prisma.editalFile.create({
          data: {
            analysisId: analysis.id,
            uploadedDocumentId: createdDocument.id,
            originalName: item.file.name,
            storagePath: savedFile.storagePath,
            mimeType: item.mimeType,
            fileSizeBytes: item.buffer.byteLength
          }
        });
      }

      await upsertDocumentChunks({
        analysisId: analysis.id,
        uploadedDocumentId: createdDocument.id,
        extractedText: item.extraction.text
      });
    }

    await rerunAnalysis(input.userId, analysis.id);
    return analysis;
  } catch (error) {
    await prisma.analysis
      .delete({
        where: {
          id: analysis.id
        }
      })
      .catch(() => undefined);

    await Promise.all(
      storedPaths.map((storagePath) => fileStorage.remove(storagePath).catch(() => undefined))
    );

    throw error;
  }
}

export async function getReportsIndex(
  userId: string,
  options: { page?: number; pageSize?: number } = {}
) {
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, options.pageSize ?? 50));
  const skip = (page - 1) * pageSize;

  const where = { analysis: { is: { userId } } } as const;

  const [items, total, highRiskCount, opportunityCount] = await prisma.$transaction([
    prisma.generatedReport.findMany({
      where,
      orderBy: { generatedAt: "desc" },
      skip,
      take: pageSize,
      include: {
        analysis: {
          include: {
            companyCheck: true,
            opportunityAssessment: true
          }
        }
      }
    }),
    prisma.generatedReport.count({ where }),
    prisma.generatedReport.count({
      where: { ...where, analysis: { is: { userId, overallRisk: "HIGH" } } }
    }),
    prisma.generatedReport.count({
      where: { ...where, analysis: { is: { userId, kind: "OPPORTUNITY_SCOUT" } } }
    })
  ]);

  return { items, total, highRiskCount, opportunityCount, page, pageSize, totalPages: Math.ceil(total / pageSize) };
}

export async function listOpportunityAnalyses(userId: string) {
  await cleanupExpiredRejectedOpportunities({
    userId
  });

  return prisma.analysis.findMany({
    where: {
      userId,
      kind: "OPPORTUNITY_SCOUT"
    },
    orderBy: {
      createdAt: "desc"
    },
    take: 120,
    select: {
      id: true,
      caseName: true,
      editalNumber: true,
      pncpControlNumber: true,
      pncpEstimatedValue: true,
      pncpProposalStartAt: true,
      pncpProposalEndAt: true,
      pncpBuyerName: true,
      pncpLocation: true,
      agency: true,
      sessionDate: true,
      sourceReferences: true,
      status: true,
      overallRisk: true,
      createdAt: true,
      updatedAt: true,
      opportunityPipelineStage: true,
      bidProfile: {
        select: {
          isEnabled: true
        }
      },
      proposals: {
        where: {
          userId,
          status: "DRAFT"
        },
        select: {
          id: true
        },
        take: 1
      },
      opportunityAssessment: {
        select: {
          procurementObject: true,
          commercialRecommendation: true,
          pricingPositioningSummary: true,
          marketSourceSummary: true,
          commercialScore: true,
          estimatedTotalValueCents: true,
          executiveStatus: true,
          itemsSnapshot: true,
          pricingInsights: true
        }
      },
      generatedReports: {
        orderBy: {
          createdAt: "desc"
        },
        select: {
          contentSnapshot: true
        },
        take: 1
      }
    }
  });
}

export async function listCompetitorAnalyses(
  userId: string,
  options: { page?: number; pageSize?: number } = {}
) {
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, options.pageSize ?? 50));
  const skip = (page - 1) * pageSize;

  const where = { userId, kind: "COMPETITOR_REVIEW" as const };

  const [items, total, highRiskCount, pendingCount] = await prisma.$transaction([
    prisma.analysis.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: pageSize,
      include: {
        companyCheck: {
          select: {
            id: true,
            analysisId: true,
            companyName: true,
            cnpj: true,
            tradeName: true,
            address: true,
            checkedAt: true,
            registrationStatus: true,
            riskSummary: true,
            redFlags: true,
            createdAt: true,
            updatedAt: true
          }
        },
        generatedReports: {
          orderBy: { createdAt: "desc" },
          take: 1
        }
      }
    }),
    prisma.analysis.count({ where }),
    prisma.analysis.count({ where: { ...where, overallRisk: "HIGH" } }),
    prisma.analysis.count({ where: { ...where, status: "PENDING_REVIEW" } })
  ]);

  return { items, total, highRiskCount, pendingCount, page, pageSize, totalPages: Math.ceil(total / pageSize) };
}

async function prepareIncomingUpload(file: File): Promise<PreparedIncomingUpload> {
  const buffer = Buffer.from(await file.arrayBuffer());
  const mimeType = resolveAllowedUploadMimeType(file);
  assertUploadBufferAllowed(file.name, mimeType, buffer);
  const extraction = await extractTextFromFile(buffer, mimeType);
  const classification = classifyDocument({
    fileName: file.name,
    extractedText: extraction.text
  });

  return {
    file,
    buffer,
    mimeType,
    extraction,
    classification
  };
}

function buildUploadedDocumentCreateInput(input: {
  analysisId: string;
  originalName: string;
  storagePath: string;
  mimeType: string;
  bucket: DocumentBucket;
  extraction: Awaited<ReturnType<typeof extractTextFromFile>>;
  classification: ReturnType<typeof classifyDocument>;
  fileSizeBytes: number;
}) {
  const notes = [...input.classification.notes, ...input.extraction.warnings]
    .filter(Boolean)
    .join(" ");

  return {
    analysisId: input.analysisId,
    originalName: input.originalName,
    storagePath: input.storagePath,
    mimeType: input.mimeType,
    bucket: input.bucket,
    category: normalizeCategory(input.bucket, input.classification.category),
    extractionStatus: input.extraction.extractionStatus,
    classificationConfidence: input.classification.confidence,
    extractedText: input.extraction.text || null,
    parsedIssueDate: input.classification.issueDate ?? null,
    parsedExpiryDate: input.classification.expiryDate ?? null,
    unreadable: input.extraction.unreadable,
    fileSizeBytes: input.fileSizeBytes,
    notes: notes || null
  } satisfies Prisma.UploadedDocumentUncheckedCreateInput;
}

function buildPendingUploadedDocumentCreateInput(input: {
  analysisId: string;
  originalName: string;
  storagePath: string;
  mimeType: string;
  bucket: DocumentBucket;
  fileSizeBytes: number;
}) {
  return {
    analysisId: input.analysisId,
    originalName: input.originalName,
    storagePath: input.storagePath,
    mimeType: input.mimeType,
    bucket: input.bucket,
    category: normalizeCategory(input.bucket, "UNKNOWN"),
    extractionStatus: "PENDING",
    classificationConfidence: 0,
    extractedText: null,
    parsedIssueDate: null,
    parsedExpiryDate: null,
    unreadable: false,
    fileSizeBytes: input.fileSizeBytes,
    notes: "Documento recebido e enfileirado para extracao automatica."
  } satisfies Prisma.UploadedDocumentUncheckedCreateInput;
}

export async function refreshCompanyCheck(userId: string, analysisId: string) {
  const analysis = await getAnalysisOrThrow(userId, analysisId);

  if (analysis.kind !== "COMPETITOR_REVIEW" || !analysis.competitorCnpj) {
    return;
  }

  const result = await companyCheckService.run(analysis.competitorCnpj);

  const companyCheck = await prisma.companyCheck.upsert({
    where: {
      analysisId
    },
    create: {
      analysisId,
      cnpj: result.profile.cnpj,
      companyName: result.profile.companyName,
      tradeName: result.profile.tradeName,
      legalNature: result.profile.legalNature,
      primaryActivity: result.profile.primaryActivity,
      registrationStatus: result.profile.registrationStatus,
      address: result.profile.address,
      riskSummary: result.profile.riskSummary,
      redFlags: toPrismaJsonValue(result.redFlagsSummary),
      companyData: toPrismaJsonValue(result.profile),
      checkedAt: new Date()
    },
    update: {
      cnpj: result.profile.cnpj,
      companyName: result.profile.companyName,
      tradeName: result.profile.tradeName,
      legalNature: result.profile.legalNature,
      primaryActivity: result.profile.primaryActivity,
      registrationStatus: result.profile.registrationStatus,
      address: result.profile.address,
      riskSummary: result.profile.riskSummary,
      redFlags: toPrismaJsonValue(result.redFlagsSummary),
      companyData: toPrismaJsonValue(result.profile),
      checkedAt: new Date()
    }
  });

  await prisma.publicSourceCheck.deleteMany({
    where: {
      analysisId
    }
  });

  await prisma.publicSourceCheck.createMany({
    data: result.publicSources.map((source) => ({
      analysisId,
      companyCheckId: companyCheck.id,
      source: source.source,
      status: source.status,
      summary: source.summary,
      findings: toPrismaJsonValue(source.findings),
      details: toPrismaJsonValue(source.details),
      checkedAt: new Date()
    }))
  });
}

export async function uploadDocuments(input: {
  userId: string;
  analysisId: string;
  bucket: DocumentBucket;
  files: File[];
}) {
  if (input.files.length === 0) {
    return [] as UploadedDocument[];
  }

  await getAnalysisOrThrow(input.userId, input.analysisId);

  const uploadStartedAt = Date.now();
  const queuedDocuments: UploadedDocument[] = [];

  analysisLogger.info("Queueing analysis document batch upload.", {
    userId: input.userId,
    analysisId: input.analysisId,
    bucket: input.bucket,
    fileCount: input.files.length
  });

  try {
    const preparedUploads = await mapWithConcurrency(
      input.files,
      analysisUploadConcurrency,
      async (file) => {
        const safeOriginalName = sanitizeUploadFileName(file.name);
        const buffer = Buffer.from(await file.arrayBuffer());
        const mimeType = resolveAllowedUploadMimeType(file);
        assertUploadBufferAllowed(safeOriginalName, mimeType, buffer);

        analysisLogger.info("Queueing analysis document item.", {
          userId: input.userId,
          analysisId: input.analysisId,
          bucket: input.bucket,
          fileName: safeOriginalName,
          mimeType,
          bytes: buffer.byteLength
        });

        return {
          safeOriginalName,
          buffer,
          mimeType
        };
      }
    );

    for (const item of preparedUploads) {
      let storagePath: string | null = null;

      try {
        const savedFile = await fileStorage.save({
          analysisId: input.analysisId,
          originalName: item.safeOriginalName,
          buffer: item.buffer
        });
        storagePath = savedFile.storagePath;

        const createdDocument = await prisma.$transaction(async (tx) => {
          const document = await tx.uploadedDocument.create({
            data: buildPendingUploadedDocumentCreateInput({
              analysisId: input.analysisId,
              originalName: item.safeOriginalName,
              storagePath: savedFile.storagePath,
              mimeType: item.mimeType,
              bucket: input.bucket,
              fileSizeBytes: item.buffer.byteLength
            })
          });

          await tx.documentIngestionJob.create({
            data: {
              userId: input.userId,
              analysisId: input.analysisId,
              uploadedDocumentId: document.id,
              maxAttempts: documentIngestionQueueMaxAttempts
            }
          });

          if (input.bucket === "EDITAL") {
            await tx.editalFile.create({
              data: {
                analysisId: input.analysisId,
                uploadedDocumentId: document.id,
                originalName: item.safeOriginalName,
                storagePath: savedFile.storagePath,
                mimeType: item.mimeType,
                fileSizeBytes: item.buffer.byteLength
              }
            });
          }

          return document;
        });

        queuedDocuments.push(createdDocument);
      } catch (error) {
        if (storagePath) {
          await fileStorage.remove(storagePath).catch((cleanupError) => {
            analysisLogger.warn("Failed to remove stored file after queue enqueue failure.", {
              analysisId: input.analysisId,
              storagePath,
              cleanupError
            });
          });
        }

        throw error;
      }
    }

    analysisLogger.info("Batch upload queued for async processing.", {
      userId: input.userId,
      analysisId: input.analysisId,
      bucket: input.bucket,
      queuedCount: queuedDocuments.length,
      durationMs: Date.now() - uploadStartedAt,
      concurrency: analysisUploadConcurrency
    });

    void processDocumentIngestionQueue({
      maxJobs: Math.min(queuedDocuments.length, documentIngestionWorkerMaxBatch),
      concurrency: Math.min(documentIngestionWorkerConcurrency, 2)
    }).catch((queueError) => {
      analysisLogger.warn("Failed to trigger immediate document ingestion queue sweep.", {
        userId: input.userId,
        analysisId: input.analysisId,
        queueError
      });
    });

    return queuedDocuments;
  } catch (error) {
    analysisLogger.warn("Analysis document batch queue enqueue failed.", {
      userId: input.userId,
      analysisId: input.analysisId,
      bucket: input.bucket,
      queuedCount: queuedDocuments.length,
      durationMs: Date.now() - uploadStartedAt,
      error
    });

    throw error;
  }
}

export async function uploadDocument(input: {
  userId: string;
  analysisId: string;
  bucket: DocumentBucket;
  file: File;
}) {
  const [document] = await uploadDocuments({
    userId: input.userId,
    analysisId: input.analysisId,
    bucket: input.bucket,
    files: [input.file]
  });

  if (!document) {
    throw new AppError({
      message: "Nenhum arquivo valido foi recebido para upload.",
      code: "UPLOAD_EMPTY",
      statusCode: 400
    });
  }

  return document;
}

type ClaimedDocumentIngestionJob = {
  id: string;
  userId: string;
  analysisId: string;
  uploadedDocumentId: string;
  status: "QUEUED" | "RETRY";
  attemptCount: number;
  maxAttempts: number;
};

type DocumentIngestionQueueItemResult =
  | {
      outcome: "completed";
      analysisId: string;
      userId: string;
      uploadedDocumentId: string;
    }
  | {
      outcome: "retry";
    }
  | {
      outcome: "failed";
    }
  | {
      outcome: "skipped";
    };

export type ProcessDocumentIngestionQueueResult = {
  scanned: number;
  claimed: number;
  completed: number;
  retried: number;
  failed: number;
  skipped: number;
  rerunTriggered: number;
  rerunFailures: number;
};

export async function processDocumentIngestionQueue(input?: {
  maxJobs?: number;
  concurrency?: number;
}) {
  const requestedMaxJobs = Number(input?.maxJobs);
  const requestedConcurrency = Number(input?.concurrency);
  const maxJobs = Math.min(
    Math.max(
      Math.trunc(
        Number.isFinite(requestedMaxJobs) ? requestedMaxJobs : documentIngestionWorkerMaxBatch
      ),
      1
    ),
    documentIngestionWorkerMaxBatch
  );
  const concurrency = Math.min(
    Math.max(
      Math.trunc(
        Number.isFinite(requestedConcurrency)
          ? requestedConcurrency
          : documentIngestionWorkerConcurrency
      ),
      1
    ),
    documentIngestionWorkerConcurrency
  );
  const scanStartedAt = Date.now();
  const claimedJobs: ClaimedDocumentIngestionJob[] = [];

  while (claimedJobs.length < maxJobs) {
    const claimedJob = await claimDocumentIngestionJob();
    if (!claimedJob) {
      break;
    }

    claimedJobs.push(claimedJob);
  }

  if (claimedJobs.length === 0) {
    return {
      scanned: 0,
      claimed: 0,
      completed: 0,
      retried: 0,
      failed: 0,
      skipped: 0,
      rerunTriggered: 0,
      rerunFailures: 0
    } satisfies ProcessDocumentIngestionQueueResult;
  }

  const queueResults = await mapWithConcurrency(
    claimedJobs,
    Math.min(concurrency, claimedJobs.length),
    async (job) => processDocumentIngestionQueueItem(job)
  );

  const rerunTargets = new Map<string, string>();
  let completed = 0;
  let retried = 0;
  let failed = 0;
  let skipped = 0;

  for (const itemResult of queueResults) {
    if (itemResult.outcome === "completed") {
      completed += 1;
      rerunTargets.set(itemResult.analysisId, itemResult.userId);
    } else if (itemResult.outcome === "retry") {
      retried += 1;
    } else if (itemResult.outcome === "failed") {
      failed += 1;
    } else {
      skipped += 1;
    }
  }

  let rerunFailures = 0;
  for (const [analysisId, userId] of rerunTargets.entries()) {
    try {
      await rerunAnalysis(userId, analysisId);
    } catch (error) {
      rerunFailures += 1;
      analysisLogger.warn("Failed to rerun analysis after queued document ingestion.", {
        userId,
        analysisId,
        error
      });
    }
  }

  const result = {
    scanned: claimedJobs.length,
    claimed: claimedJobs.length,
    completed,
    retried,
    failed,
    skipped,
    rerunTriggered: rerunTargets.size,
    rerunFailures
  } satisfies ProcessDocumentIngestionQueueResult;

  analysisLogger.info("Document ingestion queue worker sweep completed.", {
    ...result,
    durationMs: Date.now() - scanStartedAt
  });

  return result;
}

async function claimDocumentIngestionJob(): Promise<ClaimedDocumentIngestionJob | null> {
  const now = new Date();
  const candidates = await prisma.documentIngestionJob.findMany({
    where: {
      status: {
        in: ["QUEUED", "RETRY"]
      },
      nextAttemptAt: {
        lte: now
      }
    },
    orderBy: [
      {
        nextAttemptAt: "asc"
      },
      {
        createdAt: "asc"
      }
    ],
    take: Math.max(documentIngestionWorkerConcurrency * 3, 6),
    select: {
      id: true,
      userId: true,
      analysisId: true,
      uploadedDocumentId: true,
      status: true,
      attemptCount: true,
      maxAttempts: true
    }
  });

  for (const candidate of candidates) {
    if (candidate.status !== "QUEUED" && candidate.status !== "RETRY") {
      continue;
    }

    const claimed = await prisma.documentIngestionJob.updateMany({
      where: {
        id: candidate.id,
        status: candidate.status,
        attemptCount: candidate.attemptCount
      },
      data: {
        status: "PROCESSING",
        attemptCount: {
          increment: 1
        },
        startedAt: now,
        finishedAt: null,
        lastError: null
      }
    });

    if (claimed.count === 1) {
      return {
        id: candidate.id,
        userId: candidate.userId,
        analysisId: candidate.analysisId,
        uploadedDocumentId: candidate.uploadedDocumentId,
        status: candidate.status as "QUEUED" | "RETRY",
        attemptCount: candidate.attemptCount + 1,
        maxAttempts: candidate.maxAttempts
      };
    }
  }

  return null;
}

async function processDocumentIngestionQueueItem(
  job: ClaimedDocumentIngestionJob
): Promise<DocumentIngestionQueueItemResult> {
  const queueItem = await prisma.documentIngestionJob.findUnique({
    where: {
      id: job.id
    },
    include: {
      uploadedDocument: true
    }
  });

  if (!queueItem || queueItem.status !== "PROCESSING") {
    return {
      outcome: "skipped"
    };
  }

  const uploadedDocument = queueItem.uploadedDocument;
  if (!uploadedDocument) {
    await prisma.documentIngestionJob.update({
      where: {
        id: job.id
      },
      data: {
        status: "FAILED",
        finishedAt: new Date(),
        lastError: "Uploaded document not found for queue item."
      }
    });

    return {
      outcome: "failed"
    };
  }

  const startedAt = Date.now();

  try {
    await processStoredUploadedDocument(uploadedDocument);

    await prisma.documentIngestionJob.update({
      where: {
        id: job.id
      },
      data: {
        status: "COMPLETED",
        finishedAt: new Date(),
        lastError: null
      }
    });

    analysisLogger.info("Queued document ingestion completed.", {
      queueJobId: job.id,
      analysisId: job.analysisId,
      uploadedDocumentId: job.uploadedDocumentId,
      attempt: job.attemptCount,
      durationMs: Date.now() - startedAt
    });

    return {
      outcome: "completed",
      analysisId: job.analysisId,
      userId: job.userId,
      uploadedDocumentId: job.uploadedDocumentId
    };
  } catch (error) {
    const shouldRetry = job.attemptCount < job.maxAttempts;
    const retryDelayMs = shouldRetry ? computeDocumentIngestionRetryDelayMs(job.attemptCount) : 0;
    const errorMessage = normalizeQueueErrorMessage(error);

    await prisma.documentIngestionJob.update({
      where: {
        id: job.id
      },
      data: {
        status: shouldRetry ? "RETRY" : "FAILED",
        nextAttemptAt: shouldRetry ? new Date(Date.now() + retryDelayMs) : new Date(),
        startedAt: shouldRetry ? null : queueItem.startedAt ?? new Date(),
        finishedAt: shouldRetry ? null : new Date(),
        lastError: errorMessage
      }
    });

    await prisma.uploadedDocument
      .update({
        where: {
          id: job.uploadedDocumentId
        },
        data: {
          extractionStatus: shouldRetry ? "PENDING" : "FAILED",
          unreadable: shouldRetry ? false : true,
          notes: shouldRetry
            ? `Processamento em fila: tentativa ${job.attemptCount}/${job.maxAttempts} falhou. Nova tentativa automatica agendada.`
            : `Falha no processamento automatico apos ${job.maxAttempts} tentativas. Reenvie o arquivo se necessario.`
        }
      })
      .catch((updateError) => {
        analysisLogger.warn("Failed to update uploaded document after queue processing error.", {
          queueJobId: job.id,
          uploadedDocumentId: job.uploadedDocumentId,
          updateError
        });
      });

    analysisLogger.warn("Queued document ingestion failed.", {
      queueJobId: job.id,
      analysisId: job.analysisId,
      uploadedDocumentId: job.uploadedDocumentId,
      attempt: job.attemptCount,
      maxAttempts: job.maxAttempts,
      shouldRetry,
      retryDelayMs,
      durationMs: Date.now() - startedAt,
      error
    });

    return {
      outcome: shouldRetry ? "retry" : "failed"
    };
  }
}

function computeDocumentIngestionRetryDelayMs(attemptCount: number) {
  const exponent = Math.min(Math.max(attemptCount - 1, 0), 5);
  return documentIngestionRetryBaseDelayMs * 2 ** exponent;
}

function normalizeQueueErrorMessage(error: unknown) {
  const rawMessage =
    error instanceof AppError
      ? error.message
      : error instanceof Error
        ? error.message
        : typeof error === "string"
          ? error
          : "Unknown queue processing error.";

  const normalized = normalizeWhitespace(rawMessage || "Unknown queue processing error.");
  return normalized.slice(0, 380);
}

export async function ingestDocumentFromBuffer(input: {
  userId: string;
  analysisId: string;
  bucket: DocumentBucket;
  originalName: string;
  mimeType?: string;
  buffer: Buffer;
}) {
  await getAnalysisOrThrow(input.userId, input.analysisId);
  const safeOriginalName = sanitizeUploadFileName(input.originalName);

  const mimeType = resolveAllowedUploadMimeTypeFromBuffer(safeOriginalName, input.mimeType);
  assertUploadBufferAllowed(safeOriginalName, mimeType, input.buffer);

  let storagePath: string | null = null;
  const startedAt = Date.now();

  try {
    const savedFile = await fileStorage.save({
      analysisId: input.analysisId,
      originalName: safeOriginalName,
      buffer: input.buffer
    });
    storagePath = savedFile.storagePath;

    const extractionStartedAt = Date.now();
    const extraction = await extractTextFromFile(input.buffer, mimeType);
    const extractionDurationMs = Date.now() - extractionStartedAt;

    const classification = classifyDocument({
      fileName: safeOriginalName,
      extractedText: extraction.text
    });

    const createdDocument = await prisma.$transaction(async (tx) => {
      const document = await tx.uploadedDocument.create({
        data: buildUploadedDocumentCreateInput({
          analysisId: input.analysisId,
          originalName: safeOriginalName,
          storagePath: savedFile.storagePath,
          mimeType,
          bucket: input.bucket,
          extraction,
          classification,
          fileSizeBytes: input.buffer.byteLength
        })
      });

      if (input.bucket === "EDITAL") {
        await tx.editalFile.create({
          data: {
            analysisId: input.analysisId,
            uploadedDocumentId: document.id,
            originalName: safeOriginalName,
            storagePath: savedFile.storagePath,
            mimeType,
            fileSizeBytes: input.buffer.byteLength
          }
        });
      }

      return document;
    });

    const chunkStartedAt = Date.now();
    const chunkResult = await upsertDocumentChunks({
      analysisId: input.analysisId,
      uploadedDocumentId: createdDocument.id,
      extractedText: extraction.text
    });
    const chunkDurationMs = Date.now() - chunkStartedAt;

    analysisLogger.info("Document ingestion completed.", {
      userId: input.userId,
      analysisId: input.analysisId,
      documentId: createdDocument.id,
      fileName: safeOriginalName,
      mimeType,
      extractionStatus: extraction.extractionStatus,
      extractionWarnings: extraction.warnings.length,
      extractedChars: extraction.text.length,
      indexedChunks: chunkResult.count,
      extractionDurationMs,
      chunkDurationMs,
      durationMs: Date.now() - startedAt
    });

    return createdDocument;
  } catch (error) {
    if (storagePath) {
      await fileStorage.remove(storagePath).catch((cleanupError) => {
        analysisLogger.warn("Failed to remove stored file after ingestion error.", {
          analysisId: input.analysisId,
          storagePath,
          cleanupError
        });
      });
    }

    analysisLogger.warn("Document ingestion failed.", {
      userId: input.userId,
      analysisId: input.analysisId,
      fileName: safeOriginalName,
      mimeType,
      durationMs: Date.now() - startedAt,
      error
    });

    throw error;
  }
}

export async function updateDocumentCategory(input: {
  userId: string;
  analysisId: string;
  documentId: string;
  category: DocumentCategory;
}) {
  await getAnalysisOrThrow(input.userId, input.analysisId);

  const existingDocument = await prisma.uploadedDocument.findFirst({
    where: {
      id: input.documentId,
      analysisId: input.analysisId
    },
    select: {
      id: true,
      notes: true
    }
  });

  if (!existingDocument) {
    throw new AppError({
      message: "Documento não localizado para esta análise.",
      code: "DOCUMENT_NOT_FOUND",
      statusCode: 404
    });
  }

  await prisma.uploadedDocument.update({
    where: {
      id: existingDocument.id
    },
    data: {
      category: input.category,
      classificationConfidence: 0.95,
      notes:
        buildDocumentOperationalNotes({
          currentNotes: existingDocument.notes,
          keepManualCategoryOverride: true
        }) ?? null
    }
  });

  await syncCertidaoEmpresaFromUploadedDocument({
    analysisId: input.analysisId,
    documentId: existingDocument.id
  }).catch(() => undefined);

  await rerunAnalysis(input.userId, input.analysisId);
}

export async function updateOpportunityPipelineStage(input: {
  userId: string;
  analysisId: string;
  stage: OpportunityPipelineStage;
}) {
  const analysis = await getAnalysisOrThrow(input.userId, input.analysisId);

  if (analysis.kind !== "OPPORTUNITY_SCOUT") {
    throw new AppError({
      message: "Apenas licitacoes permitem mudanca de etapa em Minhas Licitações.",
      code: "OPPORTUNITY_PIPELINE_STAGE_INVALID_KIND",
      statusCode: 400
    });
  }

  await prisma.analysis.update({
    where: {
      id: input.analysisId
    },
    data: {
      opportunityPipelineStage: input.stage,
      opportunityRejectedAt: input.stage === "DESCARTADA" ? new Date() : null
    }
  });
}

export async function deleteOpportunityAnalysis(input: {
  userId: string;
  analysisId: string;
}) {
  const analysis = await prisma.analysis.findFirst({
    where: {
      id: input.analysisId,
      userId: input.userId
    },
    include: {
      uploadedDocuments: {
        select: {
          storagePath: true
        }
      }
    }
  });

  if (!analysis) {
    throw new AppError({
      message: "Licitacao nao localizada.",
      code: "OPPORTUNITY_NOT_FOUND",
      statusCode: 404
    });
  }

  if (analysis.kind !== "OPPORTUNITY_SCOUT") {
    throw new AppError({
      message: "Apenas licitacoes podem ser excluidas nesta rota.",
      code: "OPPORTUNITY_DELETE_INVALID_KIND",
      statusCode: 400
    });
  }

  await prisma.analysis.delete({
    where: {
      id: analysis.id
    }
  });

  // Remove o item da agenda vinculado a esta licitação, se existir.
  // A Analysis não tem FK direta com OpportunityAgendaItem, então fazemos
  // a remoção explícita pelo pncpControlNumber.
  if (analysis.pncpControlNumber) {
    await prisma.opportunityAgendaItem.deleteMany({
      where: {
        userId: input.userId,
        opportunityId: analysis.pncpControlNumber
      }
    }).catch(() => {
      // Não bloqueia a exclusão da análise se a remoção da agenda falhar
    });
  }

  // Remove files in parallel instead of sequentially to avoid blocking the
  // response for the duration of N storage round-trips.
  await Promise.all(
    analysis.uploadedDocuments.map((document) =>
      fileStorage.remove(document.storagePath).catch((error) => {
        analysisLogger.warn("Failed to remove file after opportunity deletion.", {
          analysisId: analysis.id,
          storagePath: document.storagePath,
          error
        });
      })
    )
  );
}

export async function cleanupExpiredRejectedOpportunities(input?: {
  userId?: string;
  dryRun?: boolean;
  now?: Date;
}) {
  const now = input?.now ?? new Date();
  const thresholdDate = new Date(
    now.getTime() - OPPORTUNITY_REJECTION_RETENTION_DAYS * 24 * 60 * 60 * 1000
  );

  const where: Prisma.AnalysisWhereInput = {
    kind: "OPPORTUNITY_SCOUT",
    opportunityPipelineStage: "DESCARTADA",
    opportunityRejectedAt: {
      lte: thresholdDate
    },
    ...(input?.userId
      ? {
          userId: input.userId
        }
      : {})
  };

  const staleAnalyses = await prisma.analysis.findMany({
    where,
    select: {
      id: true,
      userId: true,
      uploadedDocuments: {
        select: {
          storagePath: true
        }
      }
    }
  });

  if (staleAnalyses.length === 0) {
    return {
      retentionDays: OPPORTUNITY_REJECTION_RETENTION_DAYS,
      cutoffAt: thresholdDate.toISOString(),
      candidateCount: 0,
      deletedCount: 0,
      dryRun: input?.dryRun ?? false
    };
  }

  if (input?.dryRun) {
    analysisLogger.info("Dry-run cleanup for expired rejected opportunities.", {
      userId: input.userId ?? null,
      candidateCount: staleAnalyses.length
    });

    return {
      retentionDays: OPPORTUNITY_REJECTION_RETENTION_DAYS,
      cutoffAt: thresholdDate.toISOString(),
      candidateCount: staleAnalyses.length,
      deletedCount: 0,
      dryRun: true
    };
  }

  await prisma.analysis.deleteMany({
    where: {
      id: {
        in: staleAnalyses.map((analysis) => analysis.id)
      }
    }
  });

  for (const analysis of staleAnalyses) {
    // Remove all documents for this analysis in parallel.
    await Promise.all(
      analysis.uploadedDocuments.map((document) =>
        fileStorage.remove(document.storagePath).catch((error) => {
          analysisLogger.warn("Failed to remove file after retention cleanup.", {
            analysisId: analysis.id,
            storagePath: document.storagePath,
            error
          });
        })
      )
    );
  }

  analysisLogger.info("Removed expired rejected opportunities.", {
    userId: input?.userId ?? null,
    deletedCount: staleAnalyses.length
  });

  return {
    retentionDays: OPPORTUNITY_REJECTION_RETENTION_DAYS,
    cutoffAt: thresholdDate.toISOString(),
    candidateCount: staleAnalyses.length,
    deletedCount: staleAnalyses.length,
    dryRun: false
  };
}

export async function updateRequirement(input: {
  userId: string;
  analysisId: string;
  requirementId: string;
  title: string;
  description: string;
  category:
    | "HABILITACAO_JURIDICA"
    | "REGULARIDADE_FISCAL_TRABALHISTA"
    | "QUALIFICACAO_ECONOMICO_FINANCEIRA"
    | "QUALIFICACAO_TECNICA"
    | "DECLARACOES"
    | "OUTROS";
  isRequired: boolean;
}) {
  await getAnalysisOrThrow(input.userId, input.analysisId);

  const result = await prisma.extractedRequirement.updateMany({
    where: {
      id: input.requirementId,
      analysisId: input.analysisId
    },
    data: {
      title: input.title,
      description: input.description,
      category: input.category,
      isRequired: input.isRequired,
      manualEdited: true,
      status: "REVIEWED"
    }
  });

  if (result.count === 0) {
    throw new AppError({
      message: "Requisito não localizado para esta análise.",
      code: "REQUIREMENT_NOT_FOUND",
      statusCode: 404
    });
  }

  await rerunAnalysis(input.userId, input.analysisId);
}

function readParsedDocumentJson(value: Prisma.JsonValue): ParsedDocument | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Partial<ParsedDocument>;

  if (!candidate.documentId || !candidate.fields || !candidate.provider) {
    return null;
  }

  return candidate as ParsedDocument;
}

function getParsedFieldString(parsedDocument: ParsedDocument, key: keyof ParsedDocument["fields"]) {
  const field = parsedDocument.fields[key];

  if (!field || field.status !== "extracted" || field.normalizedValue == null) {
    return null;
  }

  return String(field.normalizedValue).trim() || null;
}

function getParsedFieldDisplay(parsedDocument: ParsedDocument, key: keyof ParsedDocument["fields"]) {
  const field = parsedDocument.fields[key];

  if (!field || field.status !== "extracted") {
    return null;
  }

  return field.displayValue.trim() || null;
}

function parseFrozenDate(value: string | null) {
  if (!value) {
    return null;
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function resolveOriginalEditalDocument(input: {
  analysisId: string;
  analysis: Pick<RerunAnalysisRecord, "kind" | "uploadedDocuments" | "editalFiles">;
  primaryAttachment?: PncpPersistedAttachment | null;
}): OriginalEditalDocument | null {
  const attachmentStoragePath = input.primaryAttachment?.storageKey?.trim() || null;
  const withAttachmentStoragePath = (
    document: UploadedDocument,
    storagePath: string | null,
    source: OriginalEditalDocument["source"],
    roleClassification?: DocumentRoleClassification | null
  ) =>
    buildOriginalEditalDocument(
      document,
      input.primaryAttachment?.uploadedDocumentId === document.id && attachmentStoragePath
        ? attachmentStoragePath
        : storagePath,
      source,
      roleClassification
    );

  const uploadedSelection = selectBestDocumentForDeepAnalysis(
    input.analysis.uploadedDocuments
      .filter(
        (document) =>
          document.bucket === "EDITAL" ||
          document.bucket === "TERMO_REFERENCIA" ||
          document.category === "EDITAL" ||
          document.category === "TERMO_REFERENCIA"
      )
      .map((document) => ({
        item: {
          document,
          source:
            document.bucket === "EDITAL"
              ? ("uploadedDocuments.bucket" as const)
              : document.category === "EDITAL"
                ? ("uploadedDocuments.category" as const)
                : ("uploadedDocuments.fallback" as const)
        },
        fileName: document.originalName,
        text: document.extractedText,
        sections: null,
        quality: null
      }))
  );

  if (uploadedSelection.primary) {
    return withAttachmentStoragePath(
      uploadedSelection.primary.item.document,
      uploadedSelection.primary.item.document.storagePath,
      uploadedSelection.primary.item.source,
      uploadedSelection.primary.classification
    );
  }

  const byEditalFile = input.analysis.editalFiles
    .slice()
    .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())[0];

  if (byEditalFile) {
    const storagePath =
      byEditalFile.storagePath.trim() || byEditalFile.uploadedDocument.storagePath;

    return withAttachmentStoragePath(
      byEditalFile.uploadedDocument,
      storagePath,
      "editalFiles"
    );
  }

  if (
    input.primaryAttachment?.uploadedDocumentId &&
    attachmentStoragePath
  ) {
    const linkedDocument = input.analysis.uploadedDocuments.find(
      (document) => document.id === input.primaryAttachment?.uploadedDocumentId
    );

    if (linkedDocument) {
      return buildOriginalEditalDocument(
        linkedDocument,
        attachmentStoragePath,
        linkedDocument.bucket === "EDITAL"
          ? "uploadedDocuments.bucket"
          : linkedDocument.category === "EDITAL"
            ? "uploadedDocuments.category"
            : "uploadedDocuments.fallback"
      );
    }
  }

  if (input.analysis.kind !== "OPPORTUNITY_SCOUT") {
    return null;
  }

  const fallbackSelection = selectBestDocumentForDeepAnalysis(
    input.analysis.uploadedDocuments
      .filter((document) => Boolean(document.storagePath) && !document.unreadable)
      .map((document) => ({
        item: {
          document,
          source: "uploadedDocuments.fallback" as const
        },
        fileName: document.originalName,
        text: document.extractedText,
        sections: null,
        quality: null
      }))
  );

  if (fallbackSelection.primary) {
    return buildOriginalEditalDocument(
      fallbackSelection.primary.item.document,
      fallbackSelection.primary.item.document.storagePath,
      fallbackSelection.primary.item.source,
      fallbackSelection.primary.classification
    );
  }

  const latestStoredDocument = input.analysis.uploadedDocuments
    .filter((document) => Boolean(document.storagePath) && !document.unreadable)
    .sort((left, right) => right.uploadedAt.getTime() - left.uploadedAt.getTime())[0];

  if (latestStoredDocument) {
    return buildOriginalEditalDocument(
      latestStoredDocument,
      latestStoredDocument.storagePath,
      "uploadedDocuments.fallback"
    );
  }

  return null;
}

type AiLabStoredDocument = AnalysisDetail["uploadedDocuments"][number];

function isLikelyEditalSideDocument(document: AiLabStoredDocument) {
  return (
    document.bucket === "EDITAL" ||
    document.bucket === "TERMO_REFERENCIA" ||
    document.category === "EDITAL" ||
    document.category === "TERMO_REFERENCIA"
  );
}

function scoreAiLabDocumentOrder(document: AiLabStoredDocument) {
  const fileName = normalizeSearchText(document.originalName);
  let score = 0;

  if (document.bucket === "EDITAL" || document.category === "EDITAL") score += 100;
  if (document.bucket === "TERMO_REFERENCIA" || document.category === "TERMO_REFERENCIA") score += 90;
  if (fileName.includes("edital")) score += 80;
  if (fileName.includes("termo de referencia") || fileName.includes("termo referencia")) score += 70;
  if (fileName.includes("tr ") || fileName.endsWith(" tr")) score += 40;
  if (fileName.includes("anexo")) score += 20;
  if (fileName.includes("aviso")) score += 10;

  return score;
}

function sortAiLabDocumentsForUpload(documents: AiLabStoredDocument[]) {
  return documents
    .slice()
    .sort((left, right) => {
      const priorityDelta = scoreAiLabDocumentOrder(right) - scoreAiLabDocumentOrder(left);

      if (priorityDelta !== 0) {
        return priorityDelta;
      }

      return left.uploadedAt.getTime() - right.uploadedAt.getTime();
    });
}

function selectAiLabReportDocuments(detail: AnalysisDetail) {
  const storedDocuments = detail.uploadedDocuments.filter((document) => Boolean(document.storagePath));

  if (detail.kind === "OPPORTUNITY_SCOUT") {
    return sortAiLabDocumentsForUpload(storedDocuments);
  }

  return sortAiLabDocumentsForUpload(storedDocuments.filter(isLikelyEditalSideDocument));
}

async function readAiLabDocumentUploads(input: {
  analysisId: string;
  documents: AiLabStoredDocument[];
}) {
  const uploadResults = await mapWithConcurrency<AiLabStoredDocument, AiLabDocumentUpload | null>(
    input.documents,
    3,
    async (document) => {
      if (!document.storagePath) {
        return null;
      }

      try {
        const buffer = await fileStorage.read(document.storagePath);

        const upload: AiLabDocumentUpload = {
          buffer,
          filename: document.originalName,
          mimeType: document.mimeType,
          documentId: document.id,
          bucket: document.bucket,
          category: document.category,
        };

        return upload;
      } catch (err) {
        analysisLogger.warn("Falha ao ler documento oficial para envio ao AI Lab.", {
          analysisId: input.analysisId,
          documentId: document.id,
          originalName: document.originalName,
          storagePath: document.storagePath,
          err,
        });
        return null;
      }
    }
  );

  return uploadResults.filter((upload): upload is AiLabDocumentUpload => Boolean(upload));
}

// Downloads PNCP attachments directly from their public URLs when local files
// are gone (Railway ephemeral storage). The attachment collection (with URLs)
// is persisted in PostgreSQL and survives deploys.
async function refreshPncpAttachmentCollection(input: {
  pncpControlNumber: string;
  analysisId: string;
}) {
  const parsed = input.pncpControlNumber
    .trim()
    .match(/^(\d{14})-\d+-(\d+)\/(\d{4})$/);

  if (!parsed) {
    return readPncpAttachmentCollection(input.pncpControlNumber);
  }

  const [, cnpj, sequencial, ano] = parsed;

  try {
    const response = await fetch(
      `https://pncp.gov.br/api/pncp/v1/orgaos/${cnpj}/compras/${ano}/${sequencial}/arquivos`,
      {
        cache: "no-store",
        signal: AbortSignal.timeout(15_000)
      }
    );

    if (!response.ok) {
      throw new Error(`PNCP arquivos HTTP ${response.status}`);
    }

    const payload = (await response.json().catch(() => null)) as
      | Array<{
          url?: unknown;
          titulo?: unknown;
          tipoDocumentoNome?: unknown;
          tipoDocumentoId?: unknown;
          sequencialDocumento?: unknown;
          sequencialArquivo?: unknown;
        }>
      | null;
    const files = Array.isArray(payload)
      ? payload
          .map((file, index) => ({
            url: typeof file.url === "string" ? file.url : "",
            titulo: typeof file.titulo === "string" ? file.titulo : null,
            tipoDocumentoNome:
              typeof file.tipoDocumentoNome === "string" ? file.tipoDocumentoNome : null,
            tipoDocumentoId:
              typeof file.tipoDocumentoId === "number" ? file.tipoDocumentoId : null,
            sequencialDocumento:
              typeof file.sequencialDocumento === "number"
                ? file.sequencialDocumento
                : typeof file.sequencialArquivo === "number"
                  ? file.sequencialArquivo
                  : index + 1
          }))
          .filter((file) => file.url)
      : [];

    if (files.length === 0) {
      return readPncpAttachmentCollection(input.pncpControlNumber);
    }

    analysisLogger.info("PNCP attachment list refreshed before AI Lab upload.", {
      analysisId: input.analysisId,
      pncpControlNumber: input.pncpControlNumber,
      attachmentCount: files.length,
      attachments: files.map((file) => file.titulo ?? file.url).slice(0, 30)
    });

    return persistPncpAttachments({
      editalId: input.pncpControlNumber,
      files
    });
  } catch (err) {
    analysisLogger.warn("Falha ao atualizar lista de anexos PNCP antes do AI Lab.", {
      analysisId: input.analysisId,
      pncpControlNumber: input.pncpControlNumber,
      err
    });
    return readPncpAttachmentCollection(input.pncpControlNumber);
  }
}

async function downloadPncpAttachmentsForAiLab(input: {
  pncpControlNumber: string;
  analysisId: string;
}): Promise<AiLabDocumentUpload[]> {
  const collection = await refreshPncpAttachmentCollection(input);

  if (!collection?.attachments?.length) {
    return [];
  }

  const candidates = [...collection.attachments]
    .filter((a) => Boolean(a.downloadUrl))
    .sort((a, b) => {
      if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
      return b.priority - a.priority;
    });

  const results = await mapWithConcurrency<PncpPersistedAttachment, AiLabDocumentUpload | null>(
    candidates,
    3,
    async (attachment) => {
      try {
        const response = await fetch(attachment.downloadUrl, {
          signal: AbortSignal.timeout(15_000)
        });
        if (!response.ok) return null;
        const buffer = Buffer.from(await response.arrayBuffer());
        if (buffer.length === 0 || buffer.length > 12 * 1024 * 1024) return null;
        return {
          buffer,
          filename: attachment.sanitizedName,
          mimeType: attachment.mimeType ?? null,
          documentId: null,
          bucket: attachment.isPrimary ? "EDITAL" : null,
          category: null
        };
      } catch {
        analysisLogger.warn("Falha ao baixar attachment PNCP para AI Lab.", {
          analysisId: input.analysisId,
          url: attachment.downloadUrl
        });
        return null;
      }
    }
  );

  return results.filter((r): r is AiLabDocumentUpload => r !== null);
}

function buildOriginalEditalDocument(
  document: UploadedDocument,
  storagePath: string | null,
  source: OriginalEditalDocument["source"],
  roleClassification?: DocumentRoleClassification | null
): OriginalEditalDocument {
  const normalizedStoragePath = storagePath?.trim() || null;

  return {
    documentId: document.id,
    originalName: document.originalName,
    storagePath: normalizedStoragePath,
    mimeType: document.mimeType,
    fileSizeBytes: document.fileSizeBytes,
    uploadedAt: document.uploadedAt,
    source,
    storageFields: {
      filePath: normalizedStoragePath,
      documentUrl: null,
      storageKey: normalizedStoragePath,
      blobPath: normalizedStoragePath,
      storagePath: normalizedStoragePath
    },
    roleClassification: roleClassification ?? null
  };
}

async function downloadAndPersistOriginalEditalDocument(input: {
  userId: string;
  analysisId: string;
  pageUrl: string | null;
  documentUrl: string | null;
  resolvedDownloadSource?: string;
}) {
  logEditalPipelineCheckpoint({
    analysisId: input.analysisId,
    originalUrl: input.documentUrl,
    downloadStarted: true,
    message: "Starting original edital download for reextraction.",
    extra: {
      pageUrl: input.pageUrl,
      documentUrl: input.documentUrl,
      resolvedDownloadSource: input.resolvedDownloadSource ?? null
    }
  });

  if (!input.documentUrl) {
    logEditalPipelineCheckpoint({
      analysisId: input.analysisId,
      originalUrl: null,
      status: "DOCUMENT_URL_MISSING",
      downloadStarted: false,
      downloadSucceeded: false,
      message: "Original edital documentUrl missing; pageUrl will not be downloaded as a document.",
      extra: {
        pageUrl: input.pageUrl,
        documentUrl: null,
        resolvedDownloadSource: input.resolvedDownloadSource ?? "none"
      }
    });

    throwDocumentPipelineError({
      status: "DOCUMENT_URL_MISSING",
      details: {
        analysisId: input.analysisId,
        pageUrl: input.pageUrl,
        documentUrl: null,
        reason: "source_references_have_only_page_url"
      }
    });
  }

  let downloaded: Awaited<ReturnType<typeof downloadOriginalDocumentFromUrl>>;

  try {
    downloaded = await downloadOriginalDocumentFromUrl({
      sourceUrl: input.documentUrl
    });
  } catch (error) {
    logEditalPipelineCheckpoint({
      analysisId: input.analysisId,
      originalUrl: input.documentUrl,
      status: isDocumentPipelineError(error) ? error.code : "DOCUMENT_DOWNLOAD_FAILED",
      downloadStarted: true,
      downloadSucceeded: false,
      message:
        error instanceof Error
          ? error.message
          : documentPipelineStatusMessage("DOCUMENT_DOWNLOAD_FAILED"),
      extra: {
        pageUrl: input.pageUrl,
        documentUrl: input.documentUrl,
        resolvedDownloadSource: input.resolvedDownloadSource ?? null
      }
    });

    throw error;
  }
  const safeOriginalName = sanitizeUploadFileName(downloaded.originalName);

  logEditalPipelineCheckpoint({
    analysisId: input.analysisId,
    originalUrl: downloaded.sourceUrl,
    downloadSucceeded: true,
    message: "Original edital download succeeded.",
    extra: {
      editalId: input.analysisId,
      pageUrl: input.pageUrl,
      documentUrl: downloaded.sourceUrl,
      resolvedDownloadSource: input.resolvedDownloadSource ?? null,
      httpStatus: downloaded.download.httpStatus,
      statusText: downloaded.download.statusText,
      contentType: downloaded.download.contentType,
      contentLength: downloaded.download.contentLength,
      originalExtension: downloaded.download.originalExtension,
      firstBytesHex: downloaded.download.firstBytesHex,
      signatureHex: downloaded.download.signatureHex,
      signatureAscii: downloaded.download.signatureAscii,
      detectedFormat: downloaded.download.format,
      detectedMimeType: downloaded.download.mimeType,
      originalName: safeOriginalName,
      bytes: downloaded.buffer.byteLength,
      mimeType: downloaded.mimeType
    }
  });

  let savedFile: Awaited<ReturnType<typeof fileStorage.save>>;

  try {
    savedFile = await fileStorage.save({
      analysisId: input.analysisId,
      originalName: safeOriginalName,
      buffer: downloaded.buffer
    });
  } catch (error) {
    logEditalPipelineCheckpoint({
      analysisId: input.analysisId,
      originalUrl: downloaded.sourceUrl,
      status: "DOCUMENT_PERSIST_FAILED",
      message: documentPipelineStatusMessage("DOCUMENT_PERSIST_FAILED"),
      extra: {
        pageUrl: input.pageUrl,
        documentUrl: downloaded.sourceUrl,
        resolvedDownloadSource: input.resolvedDownloadSource ?? null
      }
    });

    throwDocumentPipelineError({
      status: "DOCUMENT_PERSIST_FAILED",
      details: {
        analysisId: input.analysisId,
        pageUrl: input.pageUrl,
        originalUrl: downloaded.sourceUrl,
        originalName: safeOriginalName
      },
      cause: error
    });
  }

  try {
    const document = await prisma.$transaction(async (tx) => {
      const created = await tx.uploadedDocument.create({
        data: {
          analysisId: input.analysisId,
          originalName: safeOriginalName,
          storagePath: savedFile.storagePath,
          mimeType: downloaded.mimeType,
          bucket: "EDITAL",
          category: "EDITAL",
          extractionStatus: "PENDING",
          classificationConfidence: 1,
          extractedText: null,
          unreadable: false,
          fileSizeBytes: downloaded.buffer.byteLength,
          notes: "Documento original rebaixado para reextracao estruturada."
        }
      });

      await tx.editalFile.create({
        data: {
          analysisId: input.analysisId,
          uploadedDocumentId: created.id,
          originalName: safeOriginalName,
          storagePath: savedFile.storagePath,
          mimeType: downloaded.mimeType,
          fileSizeBytes: downloaded.buffer.byteLength
        }
      });

      await tx.documentIngestionJob.create({
        data: {
          userId: input.userId,
          analysisId: input.analysisId,
          uploadedDocumentId: created.id,
          status: "COMPLETED",
          attemptCount: 1,
          maxAttempts: documentIngestionQueueMaxAttempts,
          startedAt: new Date(),
          finishedAt: new Date(),
          lastError: null
        }
      });

      return created;
    });

    logEditalPipelineCheckpoint({
      analysisId: input.analysisId,
      documentId: document.id,
      originalUrl: downloaded.sourceUrl,
      storagePath: savedFile.storagePath,
      persistedSucceeded: true,
      message: "Original edital persisted and linked to analysis.",
      extra: {
        path: savedFile.absolutePath,
        fileExists: await fileStorage.exists(savedFile.storagePath),
        fileSize: (await fileStorage.read(savedFile.storagePath)).byteLength,
        detectedFormat: downloaded.download.format,
        detectedMimeType: downloaded.download.mimeType,
        firstBytesHex: downloaded.download.firstBytesHex,
        pageUrl: input.pageUrl,
        documentUrl: downloaded.sourceUrl,
        resolvedDownloadSource: input.resolvedDownloadSource ?? null
      }
    });

    return buildOriginalEditalDocument(document, savedFile.storagePath, "uploadedDocuments.bucket");
  } catch (error) {
    await fileStorage.remove(savedFile.storagePath).catch((cleanupError) => {
      analysisLogger.warn("Failed to remove re-downloaded edital after persistence failure.", {
        analysisId: input.analysisId,
        storagePath: savedFile.storagePath,
        cleanupError
      });
    });

    logEditalPipelineCheckpoint({
      analysisId: input.analysisId,
      originalUrl: downloaded.sourceUrl,
      storagePath: savedFile.storagePath,
      status: "DOCUMENT_PERSIST_FAILED",
      message: documentPipelineStatusMessage("DOCUMENT_PERSIST_FAILED"),
      extra: {
        pageUrl: input.pageUrl,
        documentUrl: downloaded.sourceUrl,
        resolvedDownloadSource: input.resolvedDownloadSource ?? null
      }
    });

    throwDocumentPipelineError({
      status: "DOCUMENT_PERSIST_FAILED",
      details: {
        analysisId: input.analysisId,
        originalUrl: downloaded.sourceUrl,
        storagePath: savedFile.storagePath
      },
      cause: error
    });
  }
}

async function ensureFrozenParsedDocument(input: {
  analysisId: string;
  userId: string;
  analysis: Pick<RerunAnalysisRecord, "kind" | "uploadedDocuments" | "editalFiles" | "sourceReferences">;
  mode: ReprocessMode;
}) {
  const {
    sourceResolution,
    pncpControl,
    attachmentCollection,
    primaryAttachment
  } = await resolveAnalysisOriginalSource(input.analysis.sourceReferences);
  let editalDocument = resolveOriginalEditalDocument({
    analysisId: input.analysisId,
    analysis: input.analysis,
    primaryAttachment
  });
  const originalUrl = sourceResolution.documentUrl;

  logEditalPipelineCheckpoint({
    analysisId: input.analysisId,
    originalUrl,
    status: editalDocument ? "OK" : sourceResolution.documentUrl ? "OK" : "DOCUMENT_URL_MISSING",
    message: "analysisDocumentLookupResult",
    extra: {
      analysisDocumentLookupResult: {
        hasLinkedDocument: Boolean(editalDocument),
        pncpControl,
        attachmentsPersisted: attachmentCollection?.attachments.length ?? 0,
        primaryAttachmentId: primaryAttachment?.id ?? null,
        pageUrl: sourceResolution.pageUrl,
        documentUrl: sourceResolution.documentUrl,
        resolvedDownloadSource: sourceResolution.resolvedDownloadSource
      }
    }
  });

  if (input.mode === "reextract_document") {
    editalDocument = await downloadAndPersistOriginalEditalDocument({
      userId: input.userId,
      analysisId: input.analysisId,
      pageUrl: sourceResolution.pageUrl,
      documentUrl: sourceResolution.documentUrl,
      resolvedDownloadSource: sourceResolution.resolvedDownloadSource
    });
  } else if (!editalDocument) {
    logEditalPipelineCheckpoint({
      analysisId: input.analysisId,
      originalUrl,
      status: "DOCUMENT_URL_MISSING",
      message: ORIGINAL_EDITAL_NOT_FOUND_MESSAGE,
      extra: {
        mode: input.mode,
        uploadedDocumentCount: input.analysis.uploadedDocuments.length,
        editalFileCount: input.analysis.editalFiles.length
      }
    });

    throwDocumentPipelineError({
      status: "DOCUMENT_URL_MISSING",
      message: ORIGINAL_EDITAL_NOT_FOUND_MESSAGE,
      details: {
        analysisId: input.analysisId,
        originalUrl,
        uploadedDocumentCount: input.analysis.uploadedDocuments.length,
        editalFileCount: input.analysis.editalFiles.length
      }
    });
  }

  analysisLogger.info("Original edital document resolved.", {
    analysisId: input.analysisId,
    mode: input.mode,
    documentId: editalDocument.documentId,
    originalName: editalDocument.originalName,
    source: editalDocument.source,
    storageFields: editalDocument.storageFields
  });

  let validatedSource: Awaited<ReturnType<typeof validateDocumentSourceForParse>>;

  try {
    validatedSource = await validateDocumentSourceForParse({
      document: editalDocument,
      storage: fileStorage,
      requireStructuredPdf: true
    });
  } catch (error) {
    if (
      input.mode === "reextract_document" &&
      isDocumentPipelineError(error) &&
      error.code === "DOCUMENT_NOT_FOUND_IN_STORAGE"
    ) {
      editalDocument = await downloadAndPersistOriginalEditalDocument({
        userId: input.userId,
        analysisId: input.analysisId,
        pageUrl: sourceResolution.pageUrl,
        documentUrl: sourceResolution.documentUrl,
        resolvedDownloadSource: sourceResolution.resolvedDownloadSource
      });

      validatedSource = await validateDocumentSourceForParse({
        document: editalDocument,
        storage: fileStorage,
        requireStructuredPdf: true
      });
    } else {
      if (isDocumentPipelineError(error)) {
        logEditalPipelineCheckpoint({
          analysisId: input.analysisId,
          documentId: editalDocument.documentId,
          originalUrl,
          storagePath: editalDocument.storagePath,
          status: error.code,
          message: error.message
        });
      }

      throw error;
    }
  }

  logEditalPipelineCheckpoint({
    analysisId: input.analysisId,
    documentId: editalDocument.documentId,
    originalUrl,
    storagePath: validatedSource.storagePath,
    fileLocatedForParse: true,
    message: "Original edital source validated before parse.",
    extra: {
      fileExists: true,
      fileSize: validatedSource.buffer.byteLength,
      detectedFormat: detectDocumentFormat(validatedSource.buffer).format,
      detectedMimeType: detectDocumentFormat(validatedSource.buffer).mimeType,
      firstBytesHex: detectDocumentFormat(validatedSource.buffer).firstBytesHex
    }
  });

  if (input.mode === "analysis_only") {
    const existing = await prisma.editalParsedDocument.findFirst({
      where: {
        uploadedDocumentId: editalDocument.documentId
      },
      orderBy: {
        version: "desc"
      }
    });

    if (existing) {
      return {
        record: existing,
        parsedDocument: readParsedDocumentJson(existing.parsedDocumentJson),
        reused: true
      };
    }
  }

  analysisLogger.info("Starting edital document reextraction.", {
    analysisId: input.analysisId,
    documentId: editalDocument.documentId,
    originalName: editalDocument.originalName,
    storagePath: validatedSource.storagePath
  });

  logEditalPipelineCheckpoint({
    analysisId: input.analysisId,
    documentId: editalDocument.documentId,
    originalUrl,
    storagePath: validatedSource.storagePath,
    textExtractionStarted: true,
    message: "Starting edital text extraction."
  });

  let extraction: Awaited<ReturnType<typeof extractPdfTextPipeline>>;
  const extractionStartedAt = Date.now();

  try {
    extraction = await extractPdfTextPipeline({
      documentId: editalDocument.documentId,
      buffer: validatedSource.buffer
    });
  } catch (error) {
    logEditalPipelineCheckpoint({
      analysisId: input.analysisId,
      documentId: editalDocument.documentId,
      originalUrl,
      storagePath: validatedSource.storagePath,
      status: "TEXT_EXTRACTION_FAILED",
      textExtractionStarted: true,
      textExtractionSucceeded: false,
      message: documentPipelineStatusMessage("TEXT_EXTRACTION_FAILED")
    });

    throwDocumentPipelineError({
      status: "TEXT_EXTRACTION_FAILED",
      details: {
        documentId: editalDocument.documentId,
        originalName: editalDocument.originalName,
        storagePath: validatedSource.storagePath
      },
      cause: error
    });
  }

  const structure = extraction.structure;
  const documentRole = classifyDocumentRole({
    fileName: editalDocument.originalName,
    text: structure.normalizedText,
    sections: extraction.intelligence.sections,
    quality: extraction.intelligence.quality
  });

  if (!hasMeaningfulExtractedText(structure.normalizedText)) {
    logEditalPipelineCheckpoint({
      analysisId: input.analysisId,
      documentId: editalDocument.documentId,
      originalUrl,
      storagePath: validatedSource.storagePath,
      status: "TEXT_EXTRACTION_FAILED",
      textExtractionStarted: true,
      textExtractionSucceeded: false,
      message: "Edital text extraction returned insufficient text."
    });

    throwDocumentPipelineError({
      status: "TEXT_EXTRACTION_FAILED",
      message:
        "A extracao do edital retornou texto vazio ou insuficiente. Verifique se o PDF e pesquisavel ou reenvie um arquivo legivel.",
      details: {
        documentId: editalDocument.documentId,
        originalName: editalDocument.originalName,
        textLength: structure.normalizedText.length,
        textQuality: structure.quality.textQuality,
        requiresOcr: structure.quality.requiresOcr,
        warnings: structure.quality.warnings
      }
    });
  }

  logEditalPipelineCheckpoint({
    analysisId: input.analysisId,
    documentId: editalDocument.documentId,
    originalUrl,
    storagePath: validatedSource.storagePath,
    textExtractionStarted: true,
    textExtractionSucceeded: true,
    message: "Edital text extraction succeeded.",
    extra: {
      provider: structure.provider,
      textLength: structure.normalizedText.length,
      textQuality: structure.quality.textQuality,
      pdfValid: extraction.logs.pdfValid,
      isEncrypted: extraction.logs.isEncrypted,
      isRestricted: extraction.logs.isRestricted,
      pageCount: extraction.logs.pageCount,
      totalChars: extraction.logs.totalChars,
      avgCharsPerPage: extraction.logs.avgCharsPerPage,
      extractionMethod: extraction.logs.extractionMethod,
      usedFallback: extraction.logs.usedFallback,
      ocrPagesCount: extraction.logs.ocrPagesCount,
      quality: extraction.logs.quality,
      intelligenceQualityScore: extraction.logs.intelligenceQualityScore,
      intelligenceQualityLevel: extraction.logs.intelligenceQualityLevel,
      detectedSectionsCount: extraction.logs.detectedSectionsCount,
      criticalDatesCount: extraction.logs.criticalDatesCount,
      operationalDate: extraction.logs.operationalDate,
      extractionWarnings: extraction.logs.warnings,
      documentRole: documentRole.role,
      documentRoleConfidence: documentRole.confidence,
      documentRoleReasons: documentRole.reasons,
      missingForDeepAnalysis: documentRole.missingForDeepAnalysis,
      persisted: false
    }
  });

  if (!documentRole.isLikelyMainAnalysisDocument && documentRole.confidence >= 0.3) {
    logEditalPipelineCheckpoint({
      analysisId: input.analysisId,
      documentId: editalDocument.documentId,
      originalUrl,
      storagePath: validatedSource.storagePath,
      status: "DOCUMENT_URL_MISSING",
      message: "Automatic attachment is not a reliable edital for deep analysis.",
      extra: {
        documentRole: documentRole.role,
        documentRoleConfidence: documentRole.confidence,
        documentRoleReasons: documentRole.reasons,
        action: "upload_correct_edital"
      }
    });

    return {
      record: null,
      parsedDocument: null,
      reused: false
    };
  }

  analysisLogger.info("Starting edital document parsing.", {
    analysisId: input.analysisId,
    documentId: editalDocument.documentId,
    provider: structure.provider,
    textLength: structure.normalizedText.length,
    textQuality: structure.quality.textQuality,
    requiresOcr: structure.quality.requiresOcr
  });

  const latest = await prisma.editalParsedDocument.findFirst({
    where: {
      uploadedDocumentId: editalDocument.documentId
    },
    orderBy: {
      version: "desc"
    },
    select: {
      version: true
    }
  });
  const version = (latest?.version ?? 0) + 1;
  const rawExtraction = await persistRawText({
    analysisId: input.analysisId,
    documentId: editalDocument.documentId,
    extraction,
    durationMs: Math.max(0, Date.now() - extractionStartedAt)
  });

  logEditalPipelineCheckpoint({
    analysisId: input.analysisId,
    documentId: editalDocument.documentId,
    originalUrl,
    storagePath: validatedSource.storagePath,
    structuredExtractionStarted: true,
    businessIntelligenceStarted: true,
    message: "Starting structured extraction and business intelligence from persisted raw text.",
    extra: {
      rawExtractionId: rawExtraction.id,
      persisted: true
    }
  });

  const metadataHints = await buildMetadataHintsFromPncpControl(pncpControl);
  const parsedDocument = parseDocumentStructure({
    documentId: editalDocument.documentId,
    structure,
    metadataHints,
    documentContext: {
      filename: editalDocument.originalName,
      sha256: createHash("sha256").update(validatedSource.buffer).digest("hex"),
      isEncrypted: extraction.validation.isEncrypted,
      extractionMode: `${extraction.method}${extraction.ocrPages.length > 0 ? "+ocr-fallback" : ""}`,
      sourcePortal: sourceResolution.resolvedDownloadSource ?? null
    },
    pageDiagnostics: extraction.pageDiagnostics,
    ocrPagesCount: extraction.ocrPages.length
  });
  parsedDocument.warnings.push(
    `document_role:${documentRole.role}:${Math.round(documentRole.confidence * 100)}`
  );
  if (documentRole.role === "termo_referencia" || documentRole.role === "technical_annex") {
    parsedDocument.warnings.push(
      "Analise parcial: documento principal parece ser termo de referencia/anexo tecnico; regras de habilitacao podem estar no edital."
    );
  }
  const parsedRecord = await prisma.editalParsedDocument.create({
    data: {
      analysisId: input.analysisId,
      uploadedDocumentId: editalDocument.documentId,
      rawExtractionId: rawExtraction.id,
      version,
      provider: parsedDocument.provider,
      providerRequestId: parsedDocument.providerRequestId,
      documentStructureJson: toPrismaJsonValue(parsedDocument.structure) as Prisma.InputJsonValue,
      parsedDocumentJson: toPrismaJsonValue(parsedDocument) as Prisma.InputJsonValue,
      warnings: toPrismaJsonValue(parsedDocument.warnings) as Prisma.InputJsonValue,
      ambiguities: toPrismaJsonValue(parsedDocument.ambiguities) as Prisma.InputJsonValue
    }
  });

  logEditalPipelineCheckpoint({
    analysisId: input.analysisId,
    documentId: editalDocument.documentId,
    originalUrl,
    storagePath: validatedSource.storagePath,
    structuredExtractionStarted: true,
    structuredExtractionSucceeded: true,
    businessIntelligenceStarted: true,
    businessIntelligenceSucceeded: true,
    message: "Structured extraction and business intelligence succeeded.",
    extra: {
      parsedDocumentId: parsedRecord.id,
      warningCount: parsedDocument.warnings.length,
      ambiguityCount: parsedDocument.ambiguities.length
    }
  });

  analysisLogger.info("Frozen parsed edital document stored.", {
    analysisId: input.analysisId,
    uploadedDocumentId: editalDocument.documentId,
    rawExtractionId: rawExtraction.id,
    parsedDocumentId: parsedRecord.id,
    providerRequestId: structure.providerRequestId,
    textQuality: structure.quality.textQuality,
    requiresOcr: structure.quality.requiresOcr,
    warningCount: parsedDocument.warnings.length,
    ambiguityCount: parsedDocument.ambiguities.length
  });

  return {
    record: parsedRecord,
    parsedDocument,
    reused: false
  };
}

async function applyFrozenParsedMetadata(input: {
  analysisId: string;
  analysis: Pick<Prisma.AnalysisGetPayload<object>, "agency" | "editalNumber" | "sessionDate" | "sourceReferences">;
  parsedDocument: ParsedDocument;
}) {
  const agency = getParsedFieldDisplay(input.parsedDocument, "organ");
  const editalNumber = getParsedFieldDisplay(input.parsedDocument, "notice_number");
  const sessionDate = parseFrozenDate(getParsedFieldString(input.parsedDocument, "session_datetime"));
  const data: Prisma.AnalysisUpdateInput = {};

  if (agency && agency !== input.analysis.agency) {
    data.agency = agency;
  }

  if (editalNumber) {
    const publicIdentity = resolvePublicBiddingIdentity({
      title: editalNumber
    });
    const displayNumber = publicIdentity.publicBiddingLabel ?? editalNumber;

    if (displayNumber !== input.analysis.editalNumber) {
      data.editalNumber = displayNumber;
    }

    data.publicBiddingLabel = publicIdentity.publicBiddingLabel;
    data.publicBiddingNumber = publicIdentity.publicBiddingNumber;
    data.publicBiddingYear = publicIdentity.publicBiddingYear;
    data.publicBiddingModality = publicIdentity.publicBiddingModality;
    data.publicBiddingType = publicIdentity.publicBiddingType;
    data.publicBiddingIdentitySource = publicIdentity.source;
    data.publicBiddingIdentityConfidence = publicIdentity.confidence;
  }

  if (sessionDate && sessionDate.getTime() !== input.analysis.sessionDate.getTime()) {
    data.sessionDate = sessionDate;
  }

  if (Object.keys(data).length === 0) {
    return;
  }

  await prisma.analysis.update({
    where: {
      id: input.analysisId
    },
    data
  });
}

export async function reextractDocument(userId: string, analysisId: string) {
  return rerunAnalysis(userId, analysisId, {
    mode: "reextract_document"
  });
}

export async function getAnalysisDocumentDiagnostic(userId: string, analysisId: string) {
  const analysis = await prisma.analysis.findFirst({
    where: {
      id: analysisId,
      userId
    },
    include: {
      uploadedDocuments: {
        orderBy: {
          uploadedAt: "desc"
        }
      },
      editalFiles: {
        include: {
          uploadedDocument: true
        },
        orderBy: {
          createdAt: "desc"
        }
      },
      documentIngestionJobs: {
        orderBy: {
          updatedAt: "desc"
        },
        take: 5
      }
    }
  });

  if (!analysis) {
    throw new AppError({
      message: "Edital não localizado.",
      code: "ANALYSIS_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  const {
    sourceResolution,
    pncpControl,
    attachmentCollection,
    primaryAttachment
  } = await resolveAnalysisOriginalSource(analysis.sourceReferences);
  const editalDocument = resolveOriginalEditalDocument({
    analysisId,
    analysis,
    primaryAttachment
  });
  const originalUrl = sourceResolution.documentUrl;
  const storagePath = editalDocument?.storagePath?.trim() || null;
  let fileExists = false;
  let storageError: string | null = null;
  let actualFileSizeBytes: number | null = null;
  let buffer: Buffer | null = null;
  let firstPageReadable = false;
  let firstPageTextSnippet: string | null = null;
  let pageCount: number | null = null;
  let parserError: string | null = null;
  let documentRole: DocumentRoleClassification | null = editalDocument?.roleClassification ?? null;

  if (storagePath) {
    try {
      fileExists = await fileStorage.exists(storagePath);
      if (fileExists) {
        buffer = await fileStorage.read(storagePath);
        actualFileSizeBytes = buffer.byteLength;
      }
    } catch (error) {
      storageError = error instanceof Error ? error.message : "Falha ao acessar storage.";
    }
  }

  const detected = buffer ? detectDocumentFormat(buffer) : null;

  if (buffer && detected?.format === "pdf") {
    try {
      const structure = await extractTextFromPDF({
        documentId: editalDocument?.documentId ?? analysisId,
        buffer,
        fileSizeBytes: buffer.byteLength
      });
      pageCount = structure.quality.pageCount;
      firstPageTextSnippet = structure.pages[0]?.text.slice(0, 1200) ?? "";
      firstPageReadable = Boolean(firstPageTextSnippet.trim());
      documentRole = classifyDocumentRole({
        fileName: editalDocument?.originalName,
        text: structure.normalizedText,
        sections: structure.intelligence?.sections ?? null,
        quality: structure.intelligence?.quality ?? null
      });
    } catch (error) {
      parserError = error instanceof Error ? error.message : "Falha ao ler PDF.";
    }
  }

  let status: DocumentPipelineStatus | "OK" = "OK";
  const hasPersistedAttachments = (attachmentCollection?.attachments.length ?? 0) > 0;

  if (!editalDocument && hasPersistedAttachments) {
    status = "DOCUMENT_URL_MISSING";
  } else if (!editalDocument) {
    status = "DOCUMENT_URL_MISSING";
  } else if (!storagePath || storageError || !fileExists) {
    status = "DOCUMENT_NOT_FOUND_IN_STORAGE";
  } else if (editalDocument.fileSizeBytes <= 0 || (actualFileSizeBytes ?? 0) <= 0) {
    status = "DOCUMENT_EMPTY";
  } else if (detected && ["html", "json", "xml"].includes(detected.format)) {
    status = "DOCUMENT_INVALID_DOWNLOAD";
  } else {
    const mimeType =
      detected?.format === "pdf"
        ? detected.mimeType
        : normalizeStoredMimeType(editalDocument.originalName, editalDocument.mimeType);
    if (mimeType !== "application/pdf") {
      status = "DOCUMENT_UNSUPPORTED";
    }
  }

  const lastJob = analysis.documentIngestionJobs[0] ?? null;
  const documentAnalysisStatus =
    parserError
      ? "extraction_failed"
      : documentRole?.role === "termo_referencia" || documentRole?.role === "technical_annex"
        ? "deep_analysis_partial"
        : documentRole?.role === "main_edital" && documentRole.confidence >= 0.45
          ? "deep_analysis_ready"
          : !editalDocument && hasPersistedAttachments
            ? "main_edital_not_found"
            : !editalDocument
              ? "metadata_only"
              : status === "OK"
                ? "insufficient_document"
                : "extraction_failed";
  const correctionMessage =
    documentAnalysisStatus === "main_edital_not_found" ||
    documentAnalysisStatus === "metadata_only" ||
    documentAnalysisStatus === "insufficient_document"
      ? "Análise preliminar concluída com dados do PNCP. Não foi possível identificar com segurança o edital principal entre os documentos disponíveis automaticamente. Para analisar habilitação, prazos de entrega, exigências especiais e termo de referência completo, envie o edital correto."
      : documentAnalysisStatus === "deep_analysis_partial"
        ? "Análise parcial realizada com Termo de Referência. As regras de habilitação e condições jurídicas podem estar no edital principal."
        : null;

  return {
    analysisId,
    editalId: analysisId,
    existsLinkedDocument: Boolean(editalDocument),
    documentId: editalDocument?.documentId ?? null,
    originalName: editalDocument?.originalName ?? null,
    originalUrl,
    pageUrl: sourceResolution.pageUrl,
    documentUrl: sourceResolution.documentUrl,
    resolvedDownloadSource: sourceResolution.resolvedDownloadSource,
    pncpControl,
    attachmentsPersisted: attachmentCollection?.attachments.length ?? 0,
    primaryAttachment: primaryAttachment
      ? {
          id: primaryAttachment.id,
          originalName: primaryAttachment.originalName,
          sanitizedName: primaryAttachment.sanitizedName,
          documentUrl: primaryAttachment.downloadUrl,
          downloadStatus: primaryAttachment.downloadStatus,
          storageKey: primaryAttachment.storageKey,
          uploadedDocumentId: primaryAttachment.uploadedDocumentId
        }
      : null,
    documentPreparationState:
      !editalDocument && hasPersistedAttachments
        ? "ATTACHMENTS_FOUND_PREPARING"
        : null,
    documentAnalysisStatus,
    documentRole,
    manualCorrectionAction:
      correctionMessage || documentAnalysisStatus === "deep_analysis_partial"
        ? "UPLOAD_CORRECT_EDITAL"
        : null,
    storageKey: storagePath,
    filePath: storagePath,
    fileExists,
    declaredFileSizeBytes: editalDocument?.fileSizeBytes ?? null,
    actualFileSizeBytes,
    mimeType: editalDocument?.mimeType ?? null,
    detectedMimeType: detected?.mimeType ?? null,
    detectedFormat: detected?.format ?? null,
    signatureHex: detected?.signatureHex ?? null,
    signatureAscii: detected?.signatureAscii ?? null,
    firstBytesHex: detected?.firstBytesHex ?? null,
    pageCount,
    parserCanReadFirstPage: firstPageReadable,
    firstPageTextSnippet,
    parserError,
    status,
    message:
      correctionMessage ??
      (!editalDocument && hasPersistedAttachments
        ? "Anexos encontrados, preparando documento para análise."
        : status === "OK"
          ? "Documento original disponivel para parse."
          : documentPipelineStatusMessage(status)),
    lastDownloadAttemptAt: lastJob?.updatedAt?.toISOString() ?? null,
    lastIngestionStatus: lastJob?.status ?? null,
    lastError: storageError ?? lastJob?.lastError ?? null,
    ingestionJobs: analysis.documentIngestionJobs.map((job) => ({
      id: job.id,
      uploadedDocumentId: job.uploadedDocumentId,
      status: job.status,
      attemptCount: job.attemptCount,
      updatedAt: job.updatedAt.toISOString(),
      lastError: job.lastError
    }))
  };
}

export async function rerunAnalysis(
  userId: string,
  analysisId: string,
  options?: {
    mode?: ReprocessMode;
  }
) {
  const mode = options?.mode ?? "analysis_only";
  analysisLogger.info("Starting analysis rerun request.", {
    userId,
    editalId: analysisId,
    analysisId,
    mode
  });

  const initialAnalysis = await prisma.analysis.findFirst({
    where: {
      id: analysisId,
      userId
    },
    select: rerunAnalysisSelect
  });

  if (!initialAnalysis) {
    analysisLogger.warn("Analysis rerun target not found.", {
      userId,
      editalId: analysisId,
      analysisId,
      mode
    });

    throw new AppError({
      message: "Edital não localizado.",
      code: "ANALYSIS_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  analysisLogger.info("Analysis rerun target found.", {
    userId,
    editalId: analysisId,
    analysisId,
    mode,
    kind: initialAnalysis.kind,
    caseName: initialAnalysis.caseName,
    uploadedDocumentCount: initialAnalysis.uploadedDocuments.length,
    editalFileCount: initialAnalysis.editalFiles.length
  });

  if (initialAnalysis.kind === "COMPETITOR_REVIEW") {
    await refreshCompanyCheck(userId, analysisId);
  }
  let analysis = await prisma.analysis.findFirstOrThrow({
    where: {
      id: analysisId,
      userId
    },
    select: rerunAnalysisSelect
  });

  const frozen = await ensureFrozenParsedDocument({
    analysisId,
    userId,
    analysis,
    mode
  });

  if (frozen?.parsedDocument) {
    await applyFrozenParsedMetadata({
      analysisId,
      analysis,
      parsedDocument: frozen.parsedDocument
    });

    analysis = await prisma.analysis.findFirstOrThrow({
      where: {
        id: analysisId,
        userId
      },
      select: rerunAnalysisSelect
    });
  }

  if (!frozen?.parsedDocument) {
    if (
      analysis.kind === "OPPORTUNITY_SCOUT" &&
      hasUsableOpportunityAssessment(analysis.opportunityAssessment)
    ) {
      await markOpportunityEnrichmentPartial(analysisId, "analysis_stage:failed_enrichment");
      await prisma.analysis.update({
        where: {
          id: analysisId
        },
        data: {
          status: "OPEN"
        }
      });
      await refreshReport(userId, analysisId);

      analysisLogger.warn("Preserved metadata-first opportunity analysis after document enrichment failed.", {
        userId,
        analysisId,
        mode
      });

      return {
        manualRequirements: [],
        evaluations: []
      };
    }

    throwDocumentPipelineError({
      status: "DOCUMENT_URL_MISSING",
      message: ORIGINAL_EDITAL_NOT_FOUND_MESSAGE,
      details: {
        analysisId,
        reason: "structured_parse_missing_after_document_gate"
      }
    });
  }

  const editalText = [
    getParsedFieldDisplay(frozen.parsedDocument, "main_object"),
    ...Object.values(frozen.parsedDocument.fields).map((field) => field?.sourceTextSnippet ?? ""),
    ...Object.values(frozen.parsedDocument.requirements)
      .flat()
      .map((requirement) => requirement.sourceTextSnippet)
  ]
    .filter(Boolean)
    .join("\n");
  const termText = analysis.uploadedDocuments
    .filter((document) => document.bucket === "TERMO_REFERENCIA")
    .map((document) => document.extractedText)
    .filter((text): text is string => Boolean(text))
    .join("\n");
  const referenceText = [editalText, termText].filter(Boolean).join("\n");

  analysisLogger.info("Starting analysis interpretation pipeline.", {
    userId,
    editalId: analysisId,
    analysisId,
    mode,
    hasFrozenParsedDocument: Boolean(frozen?.parsedDocument),
    reusedFrozenParsedDocument: Boolean(frozen?.reused),
    referenceTextLength: referenceText.length
  });

  const manualRequirements = analysis.extractedRequirements.filter(
    (requirement) => requirement.manualEdited
  );
  const interpretiveOnlyReprocess = mode === "analysis_only" && Boolean(frozen?.reused);
  const deterministicRequirements = frozen?.parsedDocument
    ? Object.entries(frozen.parsedDocument.requirements).flatMap(([category, requirements]) =>
        requirements.map((requirement) => ({
          category: (
            category === "technical"
              ? "QUALIFICACAO_TECNICA"
              : category === "economic"
                ? "QUALIFICACAO_ECONOMICO_FINANCEIRA"
                : category === "fiscal"
                  ? "REGULARIDADE_FISCAL_TRABALHISTA"
                  : category === "legal"
                    ? "HABILITACAO_JURIDICA"
                    : "OUTROS") as RequirementCategory,
          title: requirement.title,
          description: requirement.description,
          sourceSection: `Pagina ${requirement.sourcePage ?? "N/A"}`,
          sourceExcerpt: requirement.sourceTextSnippet,
          confidence: requirement.confidence
        }))
      )
    : [];
  const detectedRequirements =
    deterministicRequirements.length > 0
      ? deterministicRequirements
      : referenceText
        ? extractRequirementsFromText(referenceText)
        : [];

  if (!interpretiveOnlyReprocess) {
    await prisma.requirementMatch.deleteMany({
      where: {
        analysisId
      }
    });

    await prisma.extractedRequirement.deleteMany({
      where: {
        analysisId,
        manualEdited: false
      }
    });

    if (detectedRequirements.length > 0) {
      await prisma.extractedRequirement.createMany({
        data: detectedRequirements.map((requirement) => ({
          analysisId,
          category: requirement.category,
          title: requirement.title,
          description: requirement.description,
          sourceSection: requirement.sourceSection,
          sourceExcerpt: requirement.sourceExcerpt,
          confidence: requirement.confidence,
          manualEdited: false
        }))
      });
    }
  }

  const freshAnalysis = await prisma.analysis.findFirstOrThrow({
    where: {
      id: analysisId,
      userId
    },
    select: rerunAnalysisSelect
  });

  const hasQualificationUploads = freshAnalysis.uploadedDocuments.some(
    (document) => document.bucket === "QUALIFICACAO"
  );
  const shouldRunDocumentCompliance =
    freshAnalysis.kind !== "OPPORTUNITY_SCOUT" || hasQualificationUploads;
  const evaluations = !interpretiveOnlyReprocess && shouldRunDocumentCompliance
    ? evaluateCompliance({
        requirements: freshAnalysis.extractedRequirements,
        documents: freshAnalysis.uploadedDocuments,
        sessionDate: freshAnalysis.sessionDate
      })
    : [];

  if (evaluations.length > 0) {
    const evaluatedAt = new Date();

    await prisma.requirementMatch.createMany({
      data: evaluations.map((evaluation) => ({
        analysisId,
        requirementId: evaluation.requirementId,
        status: evaluation.status,
        matchedDocumentIds: toPrismaJsonValue(evaluation.matchedDocumentIds),
        explanation: evaluation.explanation,
        confidenceScore: evaluation.confidenceScore,
        warnings: toPrismaJsonValue(evaluation.warnings),
        lastEvaluatedAt: evaluatedAt
      }))
    });
  }

  let overallRisk: "LOW" | "MEDIUM" | "HIGH";
  let status: AnalysisStatus;

  if (freshAnalysis.kind === "OPPORTUNITY_SCOUT") {
    logEditalPipelineCheckpoint({
      analysisId,
      documentId: frozen.record?.uploadedDocumentId ?? null,
      businessIntelligenceStarted: true,
      message: "Starting commercial decision from structured extraction."
    });

    const opportunityResult = await runOpportunityDecisionEngine({
      analysisId,
      parsedDocument: frozen.parsedDocument,
      requirements: freshAnalysis.extractedRequirements
    });

    logEditalPipelineCheckpoint({
      analysisId,
      documentId: frozen.record?.uploadedDocumentId ?? null,
      businessIntelligenceStarted: true,
      businessIntelligenceSucceeded: true,
      message: "Commercial decision from structured extraction succeeded."
    });

    if (frozen?.record) {
      const startedAt = new Date();
      await prisma.editalAnalysisRun.create({
        data: {
          analysisId,
          parsedDocumentId: frozen.record.id,
          runKind: mode,
          decisionOutput: toPrismaJsonValue({
            executiveStatus: opportunityResult.executiveStatus,
            commercialScore: opportunityResult.commercialScore,
            summary: opportunityResult.summary
          }),
          startedAt,
          finishedAt: new Date(),
          durationMs: Math.max(0, Date.now() - startedAt.getTime())
        }
      });

      analysisLogger.info("LLM analysis run persisted.", {
        analysisId,
        parsedDocumentId: frozen.record.id,
        runKind: mode,
        decision: opportunityResult.executiveStatus
      });
    }

    const userBusinessProfile = await prisma.userBusinessProfile.findUnique({
      where: { userId },
      select: {
        primaryCnaeCode: true,
        secondaryCnaeCodes: true,
        areasOfExpertise: true,
        avoidedKeywords: true,
        keywordHints: true
      }
    });

    const dealBreakerFlags = detectDealBreakers(
      freshAnalysis.extractedRequirements,
      userBusinessProfile
    );

    const recentFeedback = await prisma.tenderDecisionFeedback.findMany({
      where: { userId },
      orderBy: { feedbackAt: "desc" },
      take: 20,
      select: {
        objectSummary: true,
        agency: true,
        participated: true,
        result: true
      }
    });

    const baseGoNoGo = frozen.parsedDocument?.businessIntelligence?.goNoGo ?? null;
    const adjustedGoNoGoScore = adjustGoNoGoScoreWithFeedback(
      baseGoNoGo,
      recentFeedback.map((f) => ({
        objectSummary: f.objectSummary,
        agency: f.agency ?? null,
        participated: f.participated,
        result: f.result.toLowerCase() as "ganhou" | "perdeu" | "sem_resultado" | "nao_participou"
      })),
      opportunityResult.procurementObject ?? "",
      freshAnalysis.agency
    );

    await prisma.opportunityAssessment.upsert({
      where: {
        analysisId
      },
      create: {
        analysisId,
        procurementObject: opportunityResult.procurementObject,
        procurementContext: opportunityResult.procurementContext,
        competitionLevel: opportunityResult.competitionLevel,
        competitionSummary: opportunityResult.competitionSummary,
        executiveStatus: opportunityResult.executiveStatus,
        commercialScore: opportunityResult.commercialScore,
        commercialRecommendation: opportunityResult.commercialRecommendation,
        pricingPositioningSummary: opportunityResult.pricingPositioningSummary,
        marketSourceSummary: opportunityResult.marketSourceSummary,
        estimatedTotalValueCents: opportunityResult.estimatedTotalValueCents,
        itemsSnapshot: toPrismaJsonValue(opportunityResult.items),
        pricingInsights: toPrismaJsonValue(opportunityResult.pricingInsights),
        clarificationPoints: toPrismaJsonValue(opportunityResult.clarificationPoints),
        impugnationPoints: toPrismaJsonValue(opportunityResult.impugnationPoints),
        strategyActions: toPrismaJsonValue([
          "analysis_stage:final",
          "source:pncp+edital",
          ...opportunityResult.strategyActions
        ]),
        requiredDocumentHighlights: toPrismaJsonValue(
          opportunityResult.requiredDocumentHighlights
        ),
        technicalQualificationNote: opportunityResult.technicalQualificationNote,
        goNoGoScore: toPrismaJsonValue(adjustedGoNoGoScore),
        dealBreakerFlags: toPrismaJsonValue(dealBreakerFlags)
      },
      update: {
        procurementObject: opportunityResult.procurementObject,
        procurementContext: opportunityResult.procurementContext,
        competitionLevel: opportunityResult.competitionLevel,
        competitionSummary: opportunityResult.competitionSummary,
        executiveStatus: opportunityResult.executiveStatus,
        commercialScore: opportunityResult.commercialScore,
        commercialRecommendation: opportunityResult.commercialRecommendation,
        pricingPositioningSummary: opportunityResult.pricingPositioningSummary,
        marketSourceSummary: opportunityResult.marketSourceSummary,
        estimatedTotalValueCents: opportunityResult.estimatedTotalValueCents,
        itemsSnapshot: toPrismaJsonValue(opportunityResult.items),
        pricingInsights: toPrismaJsonValue(opportunityResult.pricingInsights),
        clarificationPoints: toPrismaJsonValue(opportunityResult.clarificationPoints),
        impugnationPoints: toPrismaJsonValue(opportunityResult.impugnationPoints),
        strategyActions: toPrismaJsonValue([
          "analysis_stage:final",
          "source:pncp+edital",
          ...opportunityResult.strategyActions
        ]),
        requiredDocumentHighlights: toPrismaJsonValue(
          opportunityResult.requiredDocumentHighlights
        ),
        technicalQualificationNote: opportunityResult.technicalQualificationNote,
        goNoGoScore: toPrismaJsonValue(adjustedGoNoGoScore),
        dealBreakerFlags: toPrismaJsonValue(dealBreakerFlags)
      }
    });

    ({ overallRisk, status } = resolveOpportunityOutcome({
      overallRisk: freshAnalysis.overallRisk,
      requirementCount: freshAnalysis.extractedRequirements.length,
      hasQualificationUploads,
      evaluations,
      opportunityResult,
      referenceText
    }));
  } else {
    ({ overallRisk, status } = resolveCompetitorOutcome({
      overallRisk: freshAnalysis.overallRisk,
      requirementCount: freshAnalysis.extractedRequirements.length,
      evaluations
    }));
  }

  await prisma.analysis.update({
    where: {
      id: analysisId
    },
    data: {
      overallRisk,
      status
    }
  });

  await refreshReport(userId, analysisId);

  return {
    manualRequirements,
    evaluations
  };
}

function hasUsableOpportunityAssessment(
  assessment:
    | {
        procurementObject?: string | null;
        procurementContext?: string | null;
        estimatedTotalValueCents?: number | null;
        itemsSnapshot?: unknown;
        pricingInsights?: unknown;
        competitionSummary?: string | null;
        executiveStatus?: string | null;
      }
    | null
    | undefined
) {
  return Boolean(
    assessment &&
      ((assessment.procurementObject ?? "").trim().length > 0 ||
        (assessment.procurementContext ?? "").trim().length > 0 ||
        (typeof assessment.estimatedTotalValueCents === "number" &&
          assessment.estimatedTotalValueCents > 0) ||
        (Array.isArray(assessment.itemsSnapshot) && assessment.itemsSnapshot.length > 0) ||
        (Array.isArray(assessment.pricingInsights) && assessment.pricingInsights.length > 0) ||
        (assessment.competitionSummary ?? "").trim().length > 0 ||
        Boolean(assessment.executiveStatus))
  );
}

async function markOpportunityEnrichmentPartial(analysisId: string, stageMarker: string) {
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
  const nextActions = [
    stageMarker,
    "Edital não enriquecido.",
    "Documento pendente ou falhou na leitura.",
    "Decisão preservada com base nos dados estruturados.",
    ...currentActions
  ];

  await prisma.opportunityAssessment.updateMany({
    where: {
      analysisId
    },
    data: {
      strategyActions: toPrismaJsonValue([...new Set(nextActions)]),
      technicalQualificationNote:
        "Documento pendente ou falhou na leitura. A decisão foi preservada com base nos dados estruturados disponíveis."
    }
  });
}

export async function generateAiOnlyReport(userId: string, analysisId: string) {
  const analysis = await prisma.analysis.findFirstOrThrow({
    where: {
      id: analysisId,
      userId
    },
    include: {
      uploadedDocuments: true,
      opportunityAssessment: {
        select: {
          procurementObject: true,
          procurementContext: true,
          estimatedTotalValueCents: true,
          itemsSnapshot: true,
          pricingInsights: true,
          competitionSummary: true
        }
      }
    }
  });

  const sourceDocuments = analysis.uploadedDocuments.filter(
    (document) =>
      document.bucket === "EDITAL" ||
      document.bucket === "TERMO_REFERENCIA" ||
      document.category === "EDITAL" ||
      document.category === "TERMO_REFERENCIA" ||
      (serverEnv.AI_LAB_ENABLED && analysis.kind === "OPPORTUNITY_SCOUT" && Boolean(document.storagePath))
  );
  const hasReadableSource = sourceDocuments.some((document) =>
    hasMeaningfulExtractedText(document.extractedText ?? "")
  );
  const hasStoredAiLabSource =
    serverEnv.AI_LAB_ENABLED && sourceDocuments.some((document) => Boolean(document.storagePath));
  const hasStructuredOpportunityContext = Boolean(
    analysis.opportunityAssessment &&
      ((analysis.opportunityAssessment.procurementObject ?? "").trim().length > 0 ||
        (analysis.opportunityAssessment.procurementContext ?? "").trim().length > 0 ||
        (typeof analysis.opportunityAssessment.estimatedTotalValueCents === "number" &&
          analysis.opportunityAssessment.estimatedTotalValueCents > 0) ||
        (Array.isArray(analysis.opportunityAssessment.itemsSnapshot) &&
          analysis.opportunityAssessment.itemsSnapshot.length > 0) ||
        (Array.isArray(analysis.opportunityAssessment.pricingInsights) &&
          analysis.opportunityAssessment.pricingInsights.length > 0) ||
        (analysis.opportunityAssessment.competitionSummary ?? "").trim().length > 0)
  );

  if (!hasReadableSource && !hasStructuredOpportunityContext && !hasStoredAiLabSource) {
    throw new AppError({
      message:
        "Nao ha base suficiente para IA. Envie edital/termo com texto legivel ou importe licitacao com dados estruturados do PNCP (itens/valores).",
      code: "AI_REPORT_SOURCE_REQUIRED",
      statusCode: 400,
      exposeMessage: true
    });
  }

  if (analysis.uploadedDocuments.length > 0) {
    await refreshStoredDocumentExtractions(analysis.uploadedDocuments);
  }

  return refreshReport(userId, analysisId, {
    aiMode: hasReadableSource ? "AI_ONLY" : "DEFAULT",
    requireAiInsight: true
  });
}

function resolveCompetitorOutcome(input: {
  overallRisk: "LOW" | "MEDIUM" | "HIGH";
  requirementCount: number;
  evaluations: Array<{
    status: "COMPLIANT" | "PARTIALLY_COMPLIANT" | "NON_COMPLIANT" | "MANUAL_REVIEW";
  }>;
}) {
  const nonCompliantCount = input.evaluations.filter(
    (evaluation) => evaluation.status === "NON_COMPLIANT"
  ).length;
  const manualReviewCount = input.evaluations.filter(
    (evaluation) => evaluation.status === "MANUAL_REVIEW"
  ).length;
  const hasRequirements = input.requirementCount > 0;

  return {
    overallRisk:
      !hasRequirements
        ? input.overallRisk
        : nonCompliantCount >= 2 || manualReviewCount >= 3
          ? "HIGH"
          : nonCompliantCount > 0 || manualReviewCount > 0
            ? "MEDIUM"
            : "LOW",
    status:
      !hasRequirements
        ? "OPEN"
        : nonCompliantCount > 0 || manualReviewCount > 0
          ? "PENDING_REVIEW"
          : "COMPLETED"
  } satisfies {
    overallRisk: "LOW" | "MEDIUM" | "HIGH";
    status: AnalysisStatus;
  };
}

function resolveOpportunityOutcome(input: {
  overallRisk: "LOW" | "MEDIUM" | "HIGH";
  requirementCount: number;
  hasQualificationUploads: boolean;
  evaluations: Array<{
    status: "COMPLIANT" | "PARTIALLY_COMPLIANT" | "NON_COMPLIANT" | "MANUAL_REVIEW";
  }>;
  opportunityResult: Awaited<ReturnType<typeof runDecisionLlm>>;
  referenceText: string;
}) {
  const nonCompliantCount = input.hasQualificationUploads
    ? input.evaluations.filter((evaluation) => evaluation.status === "NON_COMPLIANT").length
    : 0;
  const manualReviewCount = input.hasQualificationUploads
    ? input.evaluations.filter((evaluation) => evaluation.status === "MANUAL_REVIEW").length
    : 0;
  const clarificationCount = input.opportunityResult.clarificationPoints.length;
  const impugnationCount = input.opportunityResult.impugnationPoints.length;
  const hasRequirements = input.requirementCount > 0;
  const hasSourceText = input.referenceText.trim().length > 0;
  const objectClarityScore = input.opportunityResult.objectDiagnostics.clarityScore;
  const lowObjectClarity =
    input.opportunityResult.objectDiagnostics.readabilityLevel === "LOW" || objectClarityScore < 42;
  const mediumObjectClarity =
    !lowObjectClarity && objectClarityScore < 58;

  const overallRisk =
    !hasSourceText && !hasRequirements
      ? input.overallRisk
      : impugnationCount > 0 ||
          nonCompliantCount >= 2 ||
          manualReviewCount >= 3 ||
          lowObjectClarity ||
          input.opportunityResult.executiveStatus === "NAO_PRIORIZAR" ||
          input.opportunityResult.commercialScore < 45
        ? "HIGH"
        : clarificationCount > 0 ||
            nonCompliantCount > 0 ||
            manualReviewCount > 0 ||
            mediumObjectClarity ||
            input.opportunityResult.executiveStatus === "ENTRAR_COM_CAUTELA" ||
            input.opportunityResult.commercialScore < 60
          ? "MEDIUM"
          : "LOW";

  const status: AnalysisStatus =
    !hasSourceText && !hasRequirements
      ? "OPEN"
      : impugnationCount > 0 ||
          clarificationCount > 0 ||
          lowObjectClarity ||
          (input.hasQualificationUploads &&
            (nonCompliantCount > 0 || manualReviewCount > 0))
        ? "PENDING_REVIEW"
        : "COMPLETED";

  return {
    overallRisk,
    status
  };
}

export async function refreshReport(
  userId: string,
  analysisId: string,
  input?: {
    aiMode?: "DEFAULT" | "AI_ONLY";
    requireAiInsight?: boolean;
    skipAiLab?: boolean;
    precomputedAiLabResult?: AiLabEditalAnalysisResponse | null;
    aiLabResponseSource?: string;
  }
) {
  const detail = await getAnalysisDetail(userId, analysisId);

  if (!detail) {
    return null;
  }

  const reportTitle =
    detail.kind === "OPPORTUNITY_SCOUT"
      ? `Relatório de licitacao - ${detail.caseName}`
      : `Relatório - ${detail.caseName}`;
  const reportPath =
    detail.kind === "OPPORTUNITY_SCOUT"
      ? `/opportunities/${analysisId}`
      : `/analyses/${analysisId}/report`;

  const existingReport = await prisma.generatedReport.findUnique({
    where: {
      analysisId_title: {
        analysisId,
        title: reportTitle
      }
    },
    select: {
      contentSnapshot: true
    }
  });

  const businessProfile = await prisma.userBusinessProfile.findUnique({
    where: {
      userId
    },
    select: {
      cnpj: true,
      companyName: true,
      tradeName: true,
      primaryCnaeCode: true,
      primaryCnaeDescription: true,
      secondaryCnaeCodes: true,
      secondaryCnaeDescriptions: true,
      keywordHints: true,
      lastCnpjSyncAt: true
    }
  });

  const snapshot = buildReportSnapshot(detail);
  const aiMode = input?.aiMode ?? "DEFAULT";
  const businessProfileContext = businessProfile
    ? {
        cnpj: businessProfile.cnpj,
        companyName: businessProfile.companyName,
        tradeName: businessProfile.tradeName,
        primaryCnaeCode: businessProfile.primaryCnaeCode,
        primaryCnaeDescription: businessProfile.primaryCnaeDescription,
        secondaryCnaeCodes: businessProfile.secondaryCnaeCodes,
        secondaryCnaeDescriptions: businessProfile.secondaryCnaeDescriptions,
        keywordHints: businessProfile.keywordHints,
        lastCnpjSyncAt: businessProfile.lastCnpjSyncAt
          ? businessProfile.lastCnpjSyncAt.toISOString()
          : null
      }
    : null;
  const aiInputHash = buildAiInputHash({
    analysisId,
    mode: aiMode,
    snapshot,
    businessProfile: businessProfileContext,
    aiLabDocumentUploadMode: serverEnv.AI_LAB_ENABLED ? "document-bundle-v1" : "internal-report-v1",
    reportAdapterVersion: serverEnv.AI_LAB_ENABLED ? "ai-lab-consultive-report-v2" : "internal-report-v1"
  });
  const reportCacheKey = `report:${analysisId}:${aiMode}:${aiInputHash}`;
  const persistedAiInsight = existingReport?.contentSnapshot
    ? readAiInsightFromSnapshot(existingReport.contentSnapshot)
    : null;
  const cachedAiInsight = persistedAiInsight;
  const memoryCachedAiInsight = readAiResponseCache<AiReportInsight>(reportCacheKey);

  let aiInsight: AiReportInsight | null = null;

  function logAiLabResponseSummary(result: AiLabEditalAnalysisResponse, source: string) {
    const professionalReport = result.professionalReport;
    const analysisDocumentBundle =
      professionalReport && typeof professionalReport === "object" && !Array.isArray(professionalReport)
        ? (professionalReport as Record<string, unknown>).analysisDocumentBundle
        : null;

    analysisLogger.info("AI Lab response captured for report generation.", {
      analysisId,
      source,
      status: typeof result.status === "string" ? result.status : null,
      jobId: typeof result.jobId === "string" ? result.jobId : null,
      analysisRunId: typeof result.analysisRunId === "string" ? result.analysisRunId : null,
      pdfAvailable: result.pdfAvailable ?? false,
      hasProfessionalReport: Boolean(professionalReport),
      hasAnalysisDocumentBundle:
        typeof analysisDocumentBundle === "object" && analysisDocumentBundle !== null && !Array.isArray(analysisDocumentBundle),
      rawKeys: Object.keys(result).slice(0, 16)
    });
  }

  if (!input?.skipAiLab && (serverEnv.AI_ANALYSIS_ENABLED || serverEnv.AI_LAB_ENABLED)) {
    if (cachedAiInsight?.inputHash === aiInputHash) {
      aiInsight = cachedAiInsight;
      recordAiOrchestrationEvent({
        scope: "report",
        event: "cache_hit"
      });
      analysisLogger.info("Reused cached AI report insight.", {
        analysisId,
        mode: aiMode,
        source: "stored-report"
      });
    } else if (memoryCachedAiInsight) {
      aiInsight = memoryCachedAiInsight;
      recordAiOrchestrationEvent({
        scope: "report",
        event: "cache_hit"
      });
      analysisLogger.info("Reused in-memory AI report insight cache.", {
        analysisId,
        mode: aiMode
      });
    } else {
      recordAiOrchestrationEvent({
        scope: "report",
        event: "cache_miss"
      });

      const result = await runWithAiInFlightDedup(reportCacheKey, async () => {
        if (!serverEnv.AI_LAB_ENABLED) {
          const providerInsight = await generateAiReportInsight({
            analysis: detail,
            snapshot,
            businessProfile: businessProfileContext,
            mode: aiMode,
            throwOnFailure: input?.requireAiInsight
          });

          if (!providerInsight) {
            recordAiOrchestrationEvent({ scope: "report", event: "failure" });
            return null;
          }

          const generated: AiReportInsight = {
            ...providerInsight,
            inputHash: aiInputHash
          };

          writeAiResponseCache({
            key: reportCacheKey,
            value: generated,
            ttlSeconds: serverEnv.REPORT_AI_CACHE_TTL_SECONDS,
            maxEntries: serverEnv.AI_ORCHESTRATION_CACHE_MAX_ENTRIES
          });
          recordAiOrchestrationEvent({ scope: "report", event: "generated" });

          return generated;
        }

        if (input?.precomputedAiLabResult) {
          logAiLabResponseSummary(input.precomputedAiLabResult, input.aiLabResponseSource ?? "precomputed-result");

          const generated: AiReportInsight = {
            ...adaptAiLabToReportInsight(input.precomputedAiLabResult, analysisId),
            inputHash: aiInputHash
          };

          writeAiResponseCache({
            key: reportCacheKey,
            value: generated,
            ttlSeconds: serverEnv.REPORT_AI_CACHE_TTL_SECONDS,
            maxEntries: serverEnv.AI_ORCHESTRATION_CACHE_MAX_ENTRIES
          });
          recordAiOrchestrationEvent({ scope: "report", event: "generated" });

          return generated;
        }

        // Busca ou provisiona a API key do AI Lab para este usuário
        const userRecord = await prisma.user.findUnique({
          where: { id: userId },
          select: { aiLabApiKey: true, name: true, email: true }
        });

        const aiLabKey = await getOrProvisionAiLabKey({
          userId,
          userName: userRecord?.name ?? "",
          userEmail: userRecord?.email ?? "",
          plan: (await ensureUserSubscription(userId)).plan.key,
          currentKey: userRecord?.aiLabApiKey ?? null
        });

        if (!aiLabKey) {
          analysisLogger.warn("AI Lab key não disponível para geração de relatório.", { analysisId });
          recordAiOrchestrationEvent({ scope: "report", event: "failure" });
          if (input?.requireAiInsight) {
            throw new AppError({
              message: "Serviço de análise indisponível. Tente novamente em instantes.",
              code: "AI_REPORT_UNAVAILABLE",
              statusCode: 503,
              exposeMessage: true
            });
          }
          return null;
        }

        // Em imports do PNCP, alguns portais nomeiam edital/TR como "Anexo".
        // Enviamos todos os documentos oficiais armazenados para o AI Lab e ele
        // classifica o pacote do lado dele.
        const aiLabSourceDocuments = selectAiLabReportDocuments(detail);

        // Fallback: se não há documentos locais (filesystem efêmero do Railway)
        // mas a análise tem número PNCP, tenta analisar direto pelo AI Lab.
        const pncpControlNumber =
          detail.kind === "OPPORTUNITY_SCOUT" ? (detail as { pncpControlNumber?: string | null }).pncpControlNumber ?? null : null;

        let aiLabResult: AiLabEditalAnalysisResponse | null = null;

        if (aiLabSourceDocuments.length === 0 && pncpControlNumber) {
          analysisLogger.info("Documentos locais ausentes — enviando número PNCP direto ao AI Lab.", {
            analysisId,
            pncpControlNumber,
          });

          // Primary path: AI Lab fetches the files from PNCP itself (intended architecture).
          try {
            const pncpResult = await analyzePncpDirectly({
              apiKey: aiLabKey,
              numeroControlePNCP: pncpControlNumber,
              analysisId,
              maxPollWaitMs: 180_000
            });
            aiLabResult = pncpResult?.result
              ? {
                  ...pncpResult.result,
                  jobId: pncpResult.jobId ?? pncpResult.result.jobId ?? null,
                  status: pncpResult.status
                }
              : null;
          } catch (pncpErr) {
            analysisLogger.warn("Análise direta via PNCP falhou.", { analysisId, pncpControlNumber, error: pncpErr });
          }

          // Fallback: download PNCP files locally and upload to AI Lab.
          if (!aiLabResult) {
            try {
              const freshDocs = await downloadPncpAttachmentsForAiLab({ pncpControlNumber, analysisId });
              if (freshDocs.length > 0) {
                analysisLogger.info("Fallback: enviando documentos PNCP baixados diretamente para AI Lab.", {
                  analysisId,
                  documentCount: freshDocs.length
                });
                aiLabResult = await analyzeEditalWithAiLab({
                  apiKey: aiLabKey,
                  documents: freshDocs,
                  analysisId,
                  maxPollWaitMs: 180_000
                });
              }
            } catch (fallbackErr) {
              analysisLogger.warn("Fallback de download PNCP também falhou.", { analysisId, error: fallbackErr });
            }
          }

          if (!aiLabResult) {
            analysisLogger.warn("Nenhum documento oficial — análise PNCP e fallback de download falharam.", { analysisId });
            recordAiOrchestrationEvent({ scope: "report", event: "failure" });
            if (input?.requireAiInsight) {
              throw new AppError({
                message: "Nenhum documento oficial foi encontrado. Faça upload ou reimporte os arquivos da licitação.",
                code: "AI_REPORT_SOURCE_REQUIRED",
                statusCode: 422,
                exposeMessage: true
              });
            }
            return null;
          }
        } else if (aiLabSourceDocuments.length === 0) {
          analysisLogger.warn("Nenhum documento oficial encontrado para análise AI Lab.", { analysisId });
          recordAiOrchestrationEvent({ scope: "report", event: "failure" });
          if (input?.requireAiInsight) {
            throw new AppError({
              message: "Nenhum documento oficial foi encontrado. Faça upload ou reimporte os arquivos da licitação.",
              code: "AI_REPORT_SOURCE_REQUIRED",
              statusCode: 422,
              exposeMessage: true
            });
          }
          return null;
        } else {
          const aiLabDocuments = await readAiLabDocumentUploads({
            analysisId,
            documents: aiLabSourceDocuments,
          });

          if (aiLabDocuments.length === 0 && pncpControlNumber) {
            analysisLogger.info("Arquivos locais inacessíveis — enviando número PNCP direto ao AI Lab.", {
              analysisId,
              pncpControlNumber,
              requestedDocumentCount: aiLabSourceDocuments.length,
            });

            // Primary path: AI Lab fetches files from PNCP itself.
            try {
              const pncpResult = await analyzePncpDirectly({
                apiKey: aiLabKey,
                numeroControlePNCP: pncpControlNumber,
                analysisId,
                maxPollWaitMs: 180_000
              });
              aiLabResult = pncpResult?.result
                ? {
                    ...pncpResult.result,
                    jobId: pncpResult.jobId ?? pncpResult.result.jobId ?? null,
                    status: pncpResult.status
                  }
                : null;
            } catch (pncpErr) {
              analysisLogger.warn("Análise direta via PNCP falhou (storage ausente).", { analysisId, error: pncpErr });
            }

            // Fallback: download PNCP files locally and upload to AI Lab.
            if (!aiLabResult) {
              try {
                const freshDocs = await downloadPncpAttachmentsForAiLab({ pncpControlNumber, analysisId });
                if (freshDocs.length > 0) {
                  analysisLogger.info("Fallback: enviando documentos PNCP baixados para AI Lab (storage ausente).", {
                    analysisId,
                    documentCount: freshDocs.length
                  });
                  aiLabResult = await analyzeEditalWithAiLab({
                    apiKey: aiLabKey,
                    documents: freshDocs,
                    analysisId,
                    maxPollWaitMs: 180_000
                  });
                }
              } catch (fallbackErr) {
                analysisLogger.warn("Fallback de download PNCP também falhou (storage ausente).", { analysisId, error: fallbackErr });
              }
            }
          }

          if (!aiLabResult && aiLabDocuments.length === 0) {
            analysisLogger.error("Falha ao ler documentos oficiais do storage para AI Lab.", {
              analysisId,
              requestedDocumentCount: aiLabSourceDocuments.length,
            });
            recordAiOrchestrationEvent({ scope: "report", event: "failure" });
            if (input?.requireAiInsight) {
              throw new AppError({
                message: "Falha ao acessar os documentos oficiais. Tente novamente.",
                code: "AI_REPORT_UNAVAILABLE",
                statusCode: 503,
                exposeMessage: true
              });
            }
            return null;
          }

          if (!aiLabResult) {
            analysisLogger.info("Enviando pacote de documentos oficiais para o AI Lab.", {
              analysisId,
              documentCount: aiLabDocuments.length,
              documentNames: aiLabDocuments.map((document) => document.filename).slice(0, 12),
              bundled: aiLabDocuments.length > 1,
            });

            aiLabResult = await analyzeEditalWithAiLab({
              apiKey: aiLabKey,
              documents: aiLabDocuments,
              analysisId,
              maxPollWaitMs: 180_000, // stay within Railway HTTP timeout
            });
          }
        }

        if (!aiLabResult) {
          analysisLogger.warn("AI Lab não retornou resultado para análise de edital.", { analysisId });
          recordAiOrchestrationEvent({ scope: "report", event: "failure" });
          if (input?.requireAiInsight) {
            throw new AppError({
              message: "O serviço de análise está temporariamente indisponível. Tente novamente em instantes.",
              code: "AI_REPORT_UNAVAILABLE",
              statusCode: 503,
              exposeMessage: true
            });
          }
          return null;
        }

        analysisLogger.info("AI Lab retornou payload de análise para relatório.", {
          analysisId,
          analysisRunId:
            typeof aiLabResult.analysisRunId === "string" ? aiLabResult.analysisRunId : null,
          jobId: typeof aiLabResult.jobId === "string" ? aiLabResult.jobId : null,
          pdfAvailable: aiLabResult.pdfAvailable ?? false,
          hasProfessionalReport: Boolean(aiLabResult.professionalReport),
          documentSelectionStatus:
            aiLabResult.documentSelection?.status ?? null
        });
        logAiLabResponseSummary(aiLabResult, input?.aiLabResponseSource ?? "refresh-report");

        const generated: AiReportInsight = {
          ...adaptAiLabToReportInsight(aiLabResult, analysisId),
          inputHash: aiInputHash
        };

        writeAiResponseCache({
          key: reportCacheKey,
          value: generated,
          ttlSeconds: serverEnv.REPORT_AI_CACHE_TTL_SECONDS,
          maxEntries: serverEnv.AI_ORCHESTRATION_CACHE_MAX_ENTRIES
        });
        recordAiOrchestrationEvent({ scope: "report", event: "generated" });

        return generated;
      });

      if (result.reusedInFlight) {
        recordAiOrchestrationEvent({
          scope: "report",
          event: "inflight_reuse"
        });
        analysisLogger.info("Reused in-flight AI report generation.", {
          analysisId,
          mode: aiMode
        });
      }

      aiInsight = result.value;
    }
  }

  if (input?.requireAiInsight && !aiInsight) {
    throw new AppError({
      message:
        "Nao foi possivel concluir a analise com IA neste momento. Tente novamente em instantes.",
      code: "AI_REPORT_UNAVAILABLE",
      statusCode: 503,
      exposeMessage: true
    });
  }
  const preservedPersistedAiInsight = !aiInsight && Boolean(persistedAiInsight);

  if (preservedPersistedAiInsight && persistedAiInsight) {
    analysisLogger.info("Preserving previously persisted AI report insight.", {
      analysisId,
      mode: aiMode,
      source: input?.aiLabResponseSource ?? "refresh-report",
      analysisRunId: persistedAiInsight.aiLabAnalysisRunId ?? null,
      pdfAvailable: persistedAiInsight.aiLabPdfAvailable ?? false,
      hasProfessionalReport: Boolean(persistedAiInsight.aiLabProfessionalReport)
    });
  }

  aiInsight = enforceCanonicalReportDecision(aiInsight ?? persistedAiInsight, snapshot);

  const contentSnapshot = aiInsight
    ? {
        ...snapshot,
        aiInsight
      }
    : snapshot;
  const snapshotQualityGate =
    snapshot.reportKind === "OPPORTUNITY_SCOUT" ? snapshot.opportunity?.reportQuality : null;
  const reportStatus = snapshotQualityGate?.publishReady === false ? "DRAFT" : "READY";
  const qualityPrefix =
    reportStatus === "DRAFT"
      ? `PUBLICAÇÃO BLOQUEADA PELO GATE DE QUALIDADE: ${(snapshotQualityGate?.blockedReasons ?? []).join(" ")}`
      : null;
  const reportSummary = [qualityPrefix, aiInsight?.executiveSummary ?? snapshot.summary]
    .filter(Boolean)
    .join(" ");

  const report = await prisma.generatedReport.upsert({
    where: {
      analysisId_title: {
        analysisId,
        title: reportTitle
      }
    },
    create: {
      analysisId,
      title: reportTitle,
      status: reportStatus,
      summary: reportSummary,
      contentSnapshot: toPrismaJsonValue(contentSnapshot),
      generatedAt: new Date(),
      storagePath: reportPath
    },
    update: {
      status: reportStatus,
      summary: reportSummary,
      contentSnapshot: toPrismaJsonValue(contentSnapshot),
      generatedAt: new Date(),
      storagePath: reportPath
    }
  });

  const aiLabPipelineStage = resolveAiLabPipelineStage(aiInsight?.finalDecision?.decision);

  if (aiLabPipelineStage) {
    await prisma.analysis.update({
      where: {
        id: analysisId
      },
      data: {
        opportunityPipelineStage: aiLabPipelineStage
      }
    });
  }

  const aiLabExecutiveStatus = resolveAiLabExecutiveStatus(aiInsight?.finalDecision?.decision);

  if (aiLabExecutiveStatus) {
    await prisma.opportunityAssessment.updateMany({
      where: {
        analysisId
      },
      data: {
        executiveStatus: aiLabExecutiveStatus,
        commercialRecommendation:
          aiInsight?.finalDecision?.summary ?? aiInsight?.executiveSummary ?? undefined
      }
    });
  }

  analysisLogger.info("Report snapshot persisted.", {
    analysisId,
    mode: aiMode,
    reportStatus,
    qualityGateReady: snapshotQualityGate?.publishReady ?? null,
    qualityGateBlockedReasons: snapshotQualityGate?.blockedReasons.length ?? 0,
    source: input?.aiLabResponseSource ?? "refresh-report",
    analysisRunId: aiInsight?.aiLabAnalysisRunId ?? null,
    pdfAvailable: aiInsight?.aiLabPdfAvailable ?? false,
    hasProfessionalReport: Boolean(aiInsight?.aiLabProfessionalReport),
    preservedPersistedAiInsight
  });

  return report;
}

function resolveAiLabPipelineStage(decision: string | null | undefined) {
  if (decision === "PARTICIPAR" || decision === "PARTICIPAR_COM_ATENCAO") {
    return "APROVADA" as const;
  }

  if (decision === "NAO_PRIORIZAR" || decision === "NAO_PARTICIPAR") {
    return "DESCARTADA" as const;
  }

  if (decision === "ANALISAR_MANUALMENTE") {
    return "EM_ANALISE" as const;
  }

  return null;
}

function resolveAiLabExecutiveStatus(decision: string | null | undefined) {
  if (decision === "PARTICIPAR") {
    return "PRIORIZAR" as const;
  }

  if (decision === "PARTICIPAR_COM_ATENCAO" || decision === "ANALISAR_MANUALMENTE") {
    return "ENTRAR_COM_CAUTELA" as const;
  }

  if (decision === "NAO_PRIORIZAR" || decision === "NAO_PARTICIPAR") {
    return "NAO_PRIORIZAR" as const;
  }

  return null;
}

function enforceCanonicalReportDecision(
  aiInsight: AiReportInsight | null,
  snapshot: ReturnType<typeof buildReportSnapshot>
) {
  const canonicalFinalDecision = snapshot.opportunity?.finalDecision;

  if (!aiInsight || !canonicalFinalDecision) {
    return aiInsight;
  }

  if (aiInsight.model === "ai-lab") {
    return {
      ...aiInsight,
      finalDecision: aiInsight.finalDecision ?? canonicalFinalDecision,
      structuredAnalysis: aiInsight.structuredAnalysis
        ? {
            ...aiInsight.structuredAnalysis,
            decisao: aiInsight.structuredAnalysis.decisao ?? canonicalFinalDecision
          }
        : aiInsight.structuredAnalysis
    } satisfies AiReportInsight;
  }

  return {
    ...aiInsight,
    finalDecision: canonicalFinalDecision,
    structuredAnalysis: aiInsight.structuredAnalysis
      ? {
          ...aiInsight.structuredAnalysis,
          decisao: canonicalFinalDecision
        }
      : aiInsight.structuredAnalysis
  } satisfies AiReportInsight;
}

function resolveAllowedUploadMimeTypeFromBuffer(
  originalName: string,
  mimeType?: string
) {
  const normalizedMimeType = mimeType?.trim().toLowerCase();

  if (normalizedMimeType && serverEnv.allowedUploadMimeTypes.has(normalizedMimeType)) {
    return normalizedMimeType;
  }

  const normalizedName = originalName.trim().toLowerCase();

  if (normalizedName.endsWith(".pdf")) {
    return "application/pdf";
  }

  if (normalizedName.endsWith(".txt")) {
    return "text/plain";
  }

  if (normalizedName.endsWith(".docx")) {
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }

  return normalizedMimeType || "application/octet-stream";
}

function normalizeCategory(bucket: DocumentBucket, category: DocumentCategory) {
  if (bucket === "EDITAL") {
    return "EDITAL";
  }

  if (bucket === "TERMO_REFERENCIA") {
    return "TERMO_REFERENCIA";
  }

  if (bucket === "PROPOSTA_CATALOGO" && category === "UNKNOWN") {
    return "PROPOSTA_CATALOGO";
  }

  return category;
}

async function refreshStoredDocumentExtractions(documents: UploadedDocument[]) {
  for (const document of documents) {
    if (!shouldRetryExtraction(document)) {
      continue;
    }

    try {
      await processStoredUploadedDocument(document);
    } catch (error) {
      analysisLogger.warn("Failed to refresh extraction for stored document.", {
        documentId: document.id,
        analysisId: document.analysisId,
        storagePath: document.storagePath,
        error
      });
    }
  }
}

async function processStoredUploadedDocument(document: UploadedDocument) {
  const buffer = await fileStorage.read(document.storagePath);
  const mimeType = resolveAllowedUploadMimeTypeFromBuffer(document.originalName, document.mimeType);
  assertUploadBufferAllowed(document.originalName, mimeType, buffer);

  const extraction = await extractTextFromFile(buffer, mimeType);
  const classification = classifyDocument({
    fileName: document.originalName,
    extractedText: extraction.text
  });
  const preserveManualCategory = hasManualCategoryOverride(document.notes);

  await prisma.uploadedDocument.update({
    where: {
      id: document.id
    },
    data: {
      mimeType,
      category: preserveManualCategory
        ? document.category
        : normalizeCategory(document.bucket, classification.category),
      classificationConfidence: preserveManualCategory
        ? document.classificationConfidence
        : classification.confidence,
      extractionStatus: extraction.extractionStatus,
      extractedText: extraction.text || null,
      parsedIssueDate: classification.issueDate ?? null,
      parsedExpiryDate: classification.expiryDate ?? null,
      unreadable: extraction.unreadable,
      notes:
        buildDocumentNotes({
          preserveManualCategory,
          classificationNotes: classification.notes,
          extractionWarnings: extraction.warnings
        }) ?? null
    }
  });

  const chunkResult = await upsertDocumentChunks({
    analysisId: document.analysisId,
    uploadedDocumentId: document.id,
    extractedText: extraction.text
  });

  analysisLogger.info("Stored document extraction processed.", {
    documentId: document.id,
    analysisId: document.analysisId,
    originalName: document.originalName,
    extractionStatus: extraction.extractionStatus,
    textLength: extraction.text.length,
    chunkCount: chunkResult.count
  });
}

function shouldRetryExtraction(document: UploadedDocument) {
  if (!isSupportedExtractionMimeType(document.mimeType)) {
    return false;
  }

  if (document.extractionStatus === "PENDING") {
    return false;
  }

  return (
    !document.extractedText ||
    document.extractionStatus !== "EXTRACTED" ||
    document.unreadable ||
    !hasMeaningfulExtractedText(document.extractedText)
  );
}

function isSupportedExtractionMimeType(mimeType: string) {
  return (
    mimeType === "application/pdf" ||
    mimeType === "text/plain" ||
    mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  );
}

function hasManualCategoryOverride(notes: string | null) {
  if (!notes) {
    return false;
  }

  return normalizeSearchText(notes).includes("categoria ajustada manualmente pelo usuario");
}

function buildDocumentNotes(input: {
  preserveManualCategory: boolean;
  classificationNotes: string[];
  extractionWarnings: string[];
}) {
  const notes = new Set<string>();

  if (input.preserveManualCategory) {
    notes.add("Categoria ajustada manualmente pelo usuário.");
  }

  for (const note of [...input.classificationNotes, ...input.extractionWarnings]) {
    const normalized = note.trim();

    if (normalized) {
      notes.add(normalized);
    }
  }

  return notes.size > 0 ? [...notes].join(" ") : null;
}

async function getAnalysisOrThrow(userId: string, analysisId: string) {
  const analysis = await prisma.analysis.findUnique({
    where: {
      id: analysisId
    }
  });

  if (!analysis) {
    throw new AppError({
      message: "Análise não localizada.",
      code: "ANALYSIS_NOT_FOUND",
      statusCode: 404
    });
  }

  if (analysis.userId !== userId) {
    throw new AppError({
      message: "Acesso negado para esta analise.",
      code: "ANALYSIS_ACCESS_DENIED",
      statusCode: 403,
      exposeMessage: true
    });
  }

  if (analysis.kind === "COMPETITOR_REVIEW") {
    const subscription = await ensureUserSubscription(userId);
    assertCompetitorModuleAllowed(subscription.plan.key);
  }

  return analysis;
}

// --- Module 6: Win/Loss Feedback Loop ---

function goNoGoTierFromTotal(total: number): "alto" | "medio" | "baixo" {
  if (total >= 70) return "alto";
  if (total >= 40) return "medio";
  return "baixo";
}

function adjustGoNoGoScoreWithFeedback(
  base: GoNoGoScore | null,
  feedbackHistory: Array<{
    objectSummary: string;
    agency: string | null;
    participated: boolean;
    result: "ganhou" | "perdeu" | "sem_resultado" | "nao_participou";
  }>,
  objectSummary: string,
  agency: string | null
): GoNoGoScore | null {
  if (!base) {
    return null;
  }

  if (feedbackHistory.length === 0) {
    return base;
  }

  const delta = computeFeedbackScoreDelta({
    feedbackHistory,
    objectSummary,
    agency
  });

  if (delta === 0) {
    return base;
  }

  const adjustment = Math.round(delta * 100);
  const newTotal = Math.max(0, Math.min(100, base.total + adjustment));

  return {
    ...base,
    total: newTotal,
    tier: goNoGoTierFromTotal(newTotal)
  };
}

export async function recordTenderFeedback(input: {
  userId: string;
  analysisId: string;
  participated: boolean;
  result: "GANHOU" | "PERDEU" | "SEM_RESULTADO" | "NAO_PARTICIPOU";
  reason: string | null;
}) {
  const analysis = await prisma.analysis.findFirst({
    where: { id: input.analysisId, userId: input.userId },
    select: {
      caseName: true,
      agency: true,
      opportunityAssessment: {
        select: { procurementObject: true, commercialScore: true, executiveStatus: true }
      }
    }
  });

  if (!analysis) {
    throw new AppError({
      message: "Análise não encontrada.",
      code: "ANALYSIS_NOT_FOUND",
      statusCode: 404
    });
  }

  const objectSummary =
    analysis.opportunityAssessment?.procurementObject ??
    analysis.caseName ??
    "Objeto não informado";

  const existing = await prisma.tenderDecisionFeedback.findFirst({
    where: { analysisId: input.analysisId, userId: input.userId },
    select: { id: true }
  });

  if (existing) {
    await prisma.tenderDecisionFeedback.update({
      where: { id: existing.id },
      data: {
        participated: input.participated,
        result: input.result,
        reason: input.reason,
        feedbackAt: new Date()
      }
    });
  } else {
    await prisma.tenderDecisionFeedback.create({
      data: {
        userId: input.userId,
        analysisId: input.analysisId,
        objectSummary: objectSummary.slice(0, 500),
        agency: analysis.agency ?? null,
        participated: input.participated,
        result: input.result,
        verdictAtDecision: analysis.opportunityAssessment?.executiveStatus ?? null,
        scoreAtDecision:
          typeof analysis.opportunityAssessment?.commercialScore === "number"
            ? analysis.opportunityAssessment.commercialScore
            : null,
        reason: input.reason
      }
    });
  }
}
