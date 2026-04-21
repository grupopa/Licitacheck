import type {
  AnalysisStatus,
  DocumentBucket,
  DocumentCategory,
  OpportunityPipelineStage,
  Prisma,
  RequirementCategory,
  UploadedDocument
} from "@prisma/client";

import { toPrismaJsonValue } from "@/lib/prisma-json";
import {
  readAiInsightFromSnapshot,
  type AiReportInsight
} from "@/lib/report-snapshot";
import { normalizeCnpj } from "@/lib/cnpj";
import { normalizeSearchText } from "@/lib/text";
import { canAccessWorkspaceModule } from "@/lib/tool-suite-access";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";
import { extractTextFromPDF } from "@/server/services/pdf/extract-text";
import {
  parseDocumentStructure,
  type ParsedDocument
} from "@/server/services/parser/parse-document";
import { runDecisionLlm } from "@/server/services/analysis/run-decision-llm";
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
import { classifyDocument } from "@/server/services/classification/document-classifier";
import { evaluateCompliance } from "@/server/services/compliance/compliance-engine";
import { buildDocumentOperationalNotes } from "@/server/services/compliance/document-operational-metadata";
import { companyCheckService } from "@/server/services/company-check-service";
import {
  extractRequirementsFromText
} from "@/server/services/extraction/requirement-extractor";
import {
  extractTextFromFile,
  hasMeaningfulExtractedText
} from "@/server/services/extraction/pdf-text-extractor";
import { upsertDocumentChunks } from "@/server/services/chat/document-chunk-service";
import {
  deriveOpportunityIntakeMetadata,
  mergeOpportunityMetadataWithExisting
} from "@/server/services/opportunity/opportunity-intake-metadata";
import { opportunityAssessmentService } from "@/server/services/opportunity/opportunity-assessment-service";
import { buildReportSnapshot } from "@/server/services/report-service";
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

const rerunAnalysisInclude = {
  uploadedDocuments: true,
  extractedRequirements: true,
  opportunityAssessment: true,
  editalFiles: {
    include: {
      uploadedDocument: true
    }
  }
} satisfies Prisma.AnalysisInclude;

type RerunAnalysisRecord = Prisma.AnalysisGetPayload<{
  include: typeof rerunAnalysisInclude;
}>;

type OriginalEditalDocument = {
  documentId: string;
  originalName: string;
  storagePath: string | null;
  mimeType: string;
  fileSizeBytes: number;
  uploadedAt: Date;
  source: "uploadedDocuments.bucket" | "uploadedDocuments.category" | "editalFiles";
  storageFields: {
    filePath: string | null;
    documentUrl: string | null;
    storageKey: string | null;
    blobPath: string | null;
    storagePath: string | null;
  };
};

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
      "Seu plano atual nao inclui analise de concorrente. Faca upgrade para o plano Intermediario ou Avancado.",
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
    return "Teste gratis de 7 dias permite ate 5 revisoes de licitacao. Escolha um plano pago para continuar.";
  }

  return "Seu plano atingiu o limite mensal de analises. Ajuste o plano para seguir com novos casos.";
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
    sessionDate: string;
    competitorCnpj?: string;
    notes?: string;
    sourceReferences?: Array<{
      label: string;
      url: string;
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
  await refreshReport(userId, analysis.id);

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

  const analysis = await prisma.analysis.create({
    data: {
      userId: input.userId,
      kind: "OPPORTUNITY_SCOUT",
      caseName: metadata.caseName,
      agency: metadata.agency,
      editalNumber: metadata.editalNumber,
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

export async function getReportsIndex(userId: string) {
  return prisma.generatedReport.findMany({
    where: {
      analysis: {
        is: {
          userId
        }
      }
    },
    orderBy: {
      generatedAt: "desc"
    },
    include: {
      analysis: {
        include: {
          companyCheck: true,
          opportunityAssessment: true
        }
      }
    }
  });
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
    include: {
      opportunityAssessment: true,
      generatedReports: {
        orderBy: {
          createdAt: "desc"
        },
        take: 1
      }
    }
  });
}

export async function listCompetitorAnalyses(userId: string) {
  return prisma.analysis.findMany({
    where: {
      userId,
      kind: "COMPETITOR_REVIEW"
    },
    orderBy: {
      createdAt: "desc"
    },
    include: {
      companyCheck: true,
      generatedReports: {
        orderBy: {
          createdAt: "desc"
        },
        take: 1
      }
    }
  });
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

    const createdDocument = await prisma.uploadedDocument.create({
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
      message: "Apenas licitacoes permitem mudanca de etapa no pipeline.",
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

  for (const document of analysis.uploadedDocuments) {
    await fileStorage.remove(document.storagePath).catch((error) => {
      analysisLogger.warn("Failed to remove file after opportunity deletion.", {
        analysisId: analysis.id,
        storagePath: document.storagePath,
        error
      });
    });
  }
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
    for (const document of analysis.uploadedDocuments) {
      await fileStorage.remove(document.storagePath).catch((error) => {
        analysisLogger.warn("Failed to remove file after retention cleanup.", {
          analysisId: analysis.id,
          storagePath: document.storagePath,
          error
        });
      });
    }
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
  analysis: Pick<RerunAnalysisRecord, "uploadedDocuments" | "editalFiles">;
}): OriginalEditalDocument | null {
  const byBucket = input.analysis.uploadedDocuments
    .filter((document) => document.bucket === "EDITAL")
    .sort((left, right) => left.uploadedAt.getTime() - right.uploadedAt.getTime())[0];

  if (byBucket) {
    return buildOriginalEditalDocument(byBucket, byBucket.storagePath, "uploadedDocuments.bucket");
  }

  const byCategory = input.analysis.uploadedDocuments
    .filter((document) => document.category === "EDITAL")
    .sort((left, right) => left.uploadedAt.getTime() - right.uploadedAt.getTime())[0];

  if (byCategory) {
    return buildOriginalEditalDocument(
      byCategory,
      byCategory.storagePath,
      "uploadedDocuments.category"
    );
  }

  const byEditalFile = input.analysis.editalFiles
    .slice()
    .sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime())[0];

  if (byEditalFile) {
    const storagePath =
      byEditalFile.storagePath.trim() || byEditalFile.uploadedDocument.storagePath;

    return buildOriginalEditalDocument(
      byEditalFile.uploadedDocument,
      storagePath,
      "editalFiles"
    );
  }

  return null;
}

function buildOriginalEditalDocument(
  document: UploadedDocument,
  storagePath: string | null,
  source: OriginalEditalDocument["source"]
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
    }
  };
}

async function ensureFrozenParsedDocument(input: {
  analysisId: string;
  analysis: Pick<RerunAnalysisRecord, "uploadedDocuments" | "editalFiles">;
  mode: ReprocessMode;
}) {
  const editalDocument = resolveOriginalEditalDocument({
    analysisId: input.analysisId,
    analysis: input.analysis
  });

  if (!editalDocument) {
    analysisLogger.warn("Original edital document not found before parsed document freeze.", {
      analysisId: input.analysisId,
      mode: input.mode,
      uploadedDocumentCount: input.analysis.uploadedDocuments.length,
      editalFileCount: input.analysis.editalFiles.length
    });

    if (input.mode === "reextract_document") {
      throw new AppError({
        message: ORIGINAL_EDITAL_NOT_FOUND_MESSAGE,
        code: "ORIGINAL_EDITAL_DOCUMENT_NOT_FOUND",
        statusCode: 409,
        exposeMessage: true
      });
    }

    return null;
  }

  analysisLogger.info("Original edital document resolved.", {
    analysisId: input.analysisId,
    mode: input.mode,
    documentId: editalDocument.documentId,
    originalName: editalDocument.originalName,
    source: editalDocument.source,
    storageFields: editalDocument.storageFields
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

  const storagePath = editalDocument.storagePath?.trim();

  if (!storagePath) {
    throw new AppError({
      message: "Caminho do arquivo original do edital está vazio. Reenvie ou reimporte o documento.",
      code: "ORIGINAL_EDITAL_STORAGE_PATH_EMPTY",
      statusCode: 409,
      exposeMessage: true,
      details: {
        documentId: editalDocument.documentId,
        originalName: editalDocument.originalName,
        storageFields: editalDocument.storageFields
      }
    });
  }

  if (!(await fileStorage.exists(storagePath))) {
    throw new AppError({
      message: ORIGINAL_EDITAL_NOT_FOUND_MESSAGE,
      code: "ORIGINAL_EDITAL_FILE_MISSING_IN_STORAGE",
      statusCode: 409,
      exposeMessage: true,
      details: {
        documentId: editalDocument.documentId,
        originalName: editalDocument.originalName,
        storagePath,
        source: editalDocument.source
      }
    });
  }

  analysisLogger.info("Starting edital document reextraction.", {
    analysisId: input.analysisId,
    documentId: editalDocument.documentId,
    originalName: editalDocument.originalName,
    storagePath
  });

  const buffer = await fileStorage.read(storagePath);
  const mimeType = resolveAllowedUploadMimeTypeFromBuffer(
    editalDocument.originalName,
    editalDocument.mimeType
  );
  assertUploadBufferAllowed(editalDocument.originalName, mimeType, buffer);

  const structure = await extractTextFromPDF({
    documentId: editalDocument.documentId,
    buffer,
    fileSizeBytes: editalDocument.fileSizeBytes
  });

  if (!hasMeaningfulExtractedText(structure.normalizedText)) {
    throw new AppError({
      message:
        "A extração do edital retornou texto vazio ou insuficiente. Verifique se o PDF é pesquisável ou reenvie um arquivo legível.",
      code: "EDITAL_EXTRACTION_EMPTY",
      statusCode: 422,
      exposeMessage: true,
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

  analysisLogger.info("Starting edital document parsing.", {
    analysisId: input.analysisId,
    documentId: editalDocument.documentId,
    provider: structure.provider,
    textLength: structure.normalizedText.length,
    textQuality: structure.quality.textQuality,
    requiresOcr: structure.quality.requiresOcr
  });

  const parsedDocument = parseDocumentStructure({
    documentId: editalDocument.documentId,
    structure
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
  const rawExtraction = await prisma.editalRawExtraction.create({
    data: {
      analysisId: input.analysisId,
      uploadedDocumentId: editalDocument.documentId,
      provider: structure.provider,
      providerRequestId: structure.providerRequestId,
      durationMs: null,
      rawResponse: toPrismaJsonValue({
        rawText: structure.rawText,
        normalizedText: structure.normalizedText,
        pages: structure.pages,
        quality: structure.quality
      }) as Prisma.InputJsonValue
    }
  });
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
  analysis: Pick<Prisma.AnalysisGetPayload<{}>, "agency" | "editalNumber" | "sessionDate">;
  parsedDocument: ParsedDocument;
}) {
  const agency = getParsedFieldDisplay(input.parsedDocument, "organ");
  const editalNumber = getParsedFieldDisplay(input.parsedDocument, "notice_number");
  const sessionDate =
    parseFrozenDate(getParsedFieldString(input.parsedDocument, "session_datetime")) ??
    parseFrozenDate(getParsedFieldString(input.parsedDocument, "proposal_deadline"));
  const data: Prisma.AnalysisUpdateInput = {};

  if (agency && agency !== input.analysis.agency) {
    data.agency = agency;
  }

  if (editalNumber && editalNumber !== input.analysis.editalNumber) {
    data.editalNumber = editalNumber;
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
    include: rerunAnalysisInclude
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
  if (mode === "reextract_document") {
    analysisLogger.info("Starting stored document reextraction refresh.", {
      userId,
      editalId: analysisId,
      analysisId,
      documentCount: initialAnalysis.uploadedDocuments.length
    });

    await refreshStoredDocumentExtractions(initialAnalysis.uploadedDocuments);
  }

  let analysis = await prisma.analysis.findFirstOrThrow({
    where: {
      id: analysisId,
      userId
    },
    include: rerunAnalysisInclude
  });

  const frozen = await ensureFrozenParsedDocument({
    analysisId,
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
      include: rerunAnalysisInclude
    });
  }

  const editalText = frozen?.parsedDocument
    ? [
        getParsedFieldDisplay(frozen.parsedDocument, "main_object"),
        ...Object.values(frozen.parsedDocument.fields).map((field) => field?.sourceTextSnippet ?? ""),
        ...Object.values(frozen.parsedDocument.requirements)
          .flat()
          .map((requirement) => requirement.sourceTextSnippet)
      ]
        .filter(Boolean)
        .join("\n")
    : analysis.uploadedDocuments
    .filter((document) => document.bucket === "EDITAL")
    .map((document) => document.extractedText)
    .filter((text): text is string => Boolean(text))
    .join("\n");
  const termText = analysis.uploadedDocuments
    .filter((document) => document.bucket === "TERMO_REFERENCIA")
    .map((document) => document.extractedText)
    .filter((text): text is string => Boolean(text))
    .join("\n");
  const referenceText = [editalText, termText].filter(Boolean).join("\n");

  if (analysis.kind === "OPPORTUNITY_SCOUT" && referenceText && !frozen?.parsedDocument) {
    const mergedMetadata = mergeOpportunityMetadataWithExisting({
      caseName: analysis.caseName,
      agency: analysis.agency,
      editalNumber: analysis.editalNumber,
      sessionDate: analysis.sessionDate,
      notes: analysis.notes,
      editalText,
      termText,
      fileNames: analysis.uploadedDocuments.map((document) => document.originalName)
    });

    const metadataUpdate: Prisma.AnalysisUpdateInput = {};

    if (mergedMetadata.caseName !== analysis.caseName) {
      metadataUpdate.caseName = mergedMetadata.caseName;
    }

    if (mergedMetadata.agency !== analysis.agency) {
      metadataUpdate.agency = mergedMetadata.agency;
    }

    if (mergedMetadata.editalNumber !== analysis.editalNumber) {
      metadataUpdate.editalNumber = mergedMetadata.editalNumber;
    }

    if (mergedMetadata.sessionDate.getTime() !== analysis.sessionDate.getTime()) {
      metadataUpdate.sessionDate = mergedMetadata.sessionDate;
    }

    if (Object.keys(metadataUpdate).length > 0) {
      analysisLogger.info("Refreshing opportunity metadata during rerun.", {
        analysisId,
        previousCaseName: analysis.caseName,
        nextCaseName: mergedMetadata.caseName,
        previousAgency: analysis.agency,
        nextAgency: mergedMetadata.agency,
        previousEditalNumber: analysis.editalNumber,
        nextEditalNumber: mergedMetadata.editalNumber
      });

      await prisma.analysis.update({
        where: {
          id: analysisId
        },
        data: metadataUpdate
      });

      analysis = await prisma.analysis.findFirstOrThrow({
        where: {
          id: analysisId,
          userId
        },
        include: rerunAnalysisInclude
      });
    }
  }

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
    include: rerunAnalysisInclude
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
    const opportunityResult =
      frozen?.parsedDocument
        ? await runDecisionLlm({
            analysisId,
            parsedDocument: frozen.parsedDocument,
            requirements: freshAnalysis.extractedRequirements
          })
        : await opportunityAssessmentService.assess({
            editalText,
            termText,
            requirements: freshAnalysis.extractedRequirements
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
        strategyActions: toPrismaJsonValue(opportunityResult.strategyActions),
        requiredDocumentHighlights: toPrismaJsonValue(
          opportunityResult.requiredDocumentHighlights
        ),
        technicalQualificationNote: opportunityResult.technicalQualificationNote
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
        strategyActions: toPrismaJsonValue(opportunityResult.strategyActions),
        requiredDocumentHighlights: toPrismaJsonValue(
          opportunityResult.requiredDocumentHighlights
        ),
        technicalQualificationNote: opportunityResult.technicalQualificationNote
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
    (document) => document.bucket === "EDITAL" || document.bucket === "TERMO_REFERENCIA"
  );
  const hasReadableSource = sourceDocuments.some((document) =>
    hasMeaningfulExtractedText(document.extractedText ?? "")
  );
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

  if (!hasReadableSource && !hasStructuredOpportunityContext) {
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
  opportunityResult: Awaited<ReturnType<typeof opportunityAssessmentService.assess>>;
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
    !lowObjectClarity &&
    (input.opportunityResult.objectDiagnostics.readabilityLevel === "MEDIUM" ||
      objectClarityScore < 58);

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
      ? `/opportunities/${analysisId}/report`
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
    businessProfile: businessProfileContext
  });
  const reportCacheKey = `report:${analysisId}:${aiMode}:${aiInputHash}`;
  const cachedAiInsight = existingReport?.contentSnapshot
    ? readAiInsightFromSnapshot(existingReport.contentSnapshot)
    : null;
  const memoryCachedAiInsight = readAiResponseCache<AiReportInsight>(reportCacheKey);

  let aiInsight: AiReportInsight | null = null;

  if (serverEnv.AI_ANALYSIS_ENABLED) {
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
        const generated = await generateAiReportInsight({
          analysis: detail,
          snapshot,
          mode: aiMode,
          throwOnFailure: Boolean(input?.requireAiInsight),
          businessProfile: businessProfileContext
        });

        if (!generated) {
          recordAiOrchestrationEvent({
            scope: "report",
            event: "failure"
          });
          return null;
        }

        const generatedWithHash = {
          ...generated,
          inputHash: aiInputHash
        } satisfies AiReportInsight;

        writeAiResponseCache({
          key: reportCacheKey,
          value: generatedWithHash,
          ttlSeconds: serverEnv.REPORT_AI_CACHE_TTL_SECONDS,
          maxEntries: serverEnv.AI_ORCHESTRATION_CACHE_MAX_ENTRIES
        });
        recordAiOrchestrationEvent({
          scope: "report",
          event: "generated"
        });

        return generatedWithHash;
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
  const contentSnapshot = aiInsight
    ? {
        ...snapshot,
        aiInsight
      }
    : snapshot;
  const reportSummary = aiInsight?.executiveSummary ?? snapshot.summary;

  return prisma.generatedReport.upsert({
    where: {
      analysisId_title: {
        analysisId,
        title: reportTitle
      }
    },
    create: {
      analysisId,
      title: reportTitle,
      status: "READY",
      summary: reportSummary,
      contentSnapshot: toPrismaJsonValue(contentSnapshot),
      generatedAt: new Date(),
      storagePath: reportPath
    },
    update: {
      status: "READY",
      summary: reportSummary,
      contentSnapshot: toPrismaJsonValue(contentSnapshot),
      generatedAt: new Date(),
      storagePath: reportPath
    }
  });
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

