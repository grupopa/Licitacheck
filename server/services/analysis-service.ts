import type {
  AnalysisStatus,
  DocumentBucket,
  DocumentCategory,
  OpportunityPipelineStage,
  Prisma,
  UploadedDocument
} from "@prisma/client";

import { toPrismaJsonValue } from "@/lib/prisma-json";
import { normalizeCnpj } from "@/lib/cnpj";
import { normalizeSearchText } from "@/lib/text";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";
import {
  countAnalysesInCurrentPeriod,
  ensureUserSubscription
} from "@/server/billing/plan-service";
import { generateAiReportInsight } from "@/server/services/ai/report-ai-service";
import { classifyDocument } from "@/server/services/classification/document-classifier";
import { evaluateCompliance } from "@/server/services/compliance/compliance-engine";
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
  }
} satisfies Prisma.AnalysisInclude;

const analysisLogger = logger.child({
  scope: "analysis-service"
});

const OPPORTUNITY_REJECTION_RETENTION_DAYS = 7;

type PreparedIncomingUpload = {
  file: File;
  buffer: Buffer;
  mimeType: string;
  extraction: Awaited<ReturnType<typeof extractTextFromFile>>;
  classification: ReturnType<typeof classifyDocument>;
};

const FREE_TRIAL_PLAN_KEY = "FREE_TRIAL";

function assertCompetitorModuleAllowed(planKey: string) {
  if (planKey !== FREE_TRIAL_PLAN_KEY) {
    return;
  }

  throw new AppError({
    message:
      "Plano Free 7 dias permite Radar e revisoes de oportunidade. A analise de concorrente esta bloqueada.",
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
    return "Plano Free 7 dias permite ate 5 revisoes de oportunidade. Escolha um plano pago para continuar.";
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
  const detailWithScope = await prisma.analysis.findUnique({
    where: {
      id: analysisId
    },
    include: {
      ...detailInclude,
      user: {
        select: {
          billingDocument: true,
          businessProfile: {
            select: {
              cnpj: true
            }
          }
        }
      }
    }
  });

  if (!detailWithScope) {
    return null;
  }

  const ownerCompanyScope = normalizeCompanyScope(
    detailWithScope.user.businessProfile?.cnpj ?? detailWithScope.user.billingDocument
  );
  const canAccess = await hasAnalysisAccessScope({
    requesterUserId: userId,
    ownerUserId: detailWithScope.userId,
    ownerCompanyScope
  });

  if (!canAccess) {
    return null;
  }

  const { user: _user, ...detail } = detailWithScope;

  if (detail.kind === "COMPETITOR_REVIEW") {
    const subscription = await ensureUserSubscription(userId);

    if (subscription.plan.key === FREE_TRIAL_PLAN_KEY) {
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
  > = [];

  for (const item of input.files) {
    preparedFiles.push({
      bucket: item.bucket,
      ...(await prepareIncomingUpload(item.file))
    });
  }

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

export async function uploadDocument(input: {
  userId: string;
  analysisId: string;
  bucket: DocumentBucket;
  file: File;
}) {
  const safeOriginalName = sanitizeUploadFileName(input.file.name);
  const buffer = Buffer.from(await input.file.arrayBuffer());
  const mimeType = resolveAllowedUploadMimeType(input.file);
  const uploadStartedAt = Date.now();

  analysisLogger.info("Starting analysis document upload.", {
    userId: input.userId,
    analysisId: input.analysisId,
    bucket: input.bucket,
    fileName: safeOriginalName,
    mimeType,
    bytes: buffer.byteLength
  });

  const document = await ingestDocumentFromBuffer({
    userId: input.userId,
    analysisId: input.analysisId,
    bucket: input.bucket,
    originalName: safeOriginalName,
    mimeType,
    buffer
  });
  await rerunAnalysis(input.userId, input.analysisId);
  analysisLogger.info("Uploaded document and reran analysis.", {
    userId: input.userId,
    analysisId: input.analysisId,
    documentId: document.id,
    bucket: input.bucket,
    mimeType,
    durationMs: Date.now() - uploadStartedAt
  });

  return document;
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

  const result = await prisma.uploadedDocument.updateMany({
    where: {
      id: input.documentId,
      analysisId: input.analysisId
    },
    data: {
      category: input.category,
      classificationConfidence: 0.95,
      notes: "Categoria ajustada manualmente pelo usuário."
    }
  });

  if (result.count === 0) {
    throw new AppError({
      message: "Documento não localizado para esta análise.",
      code: "DOCUMENT_NOT_FOUND",
      statusCode: 404
    });
  }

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
      message: "Apenas oportunidades permitem mudanca de etapa no pipeline.",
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
      message: "Oportunidade nao localizada.",
      code: "OPPORTUNITY_NOT_FOUND",
      statusCode: 404
    });
  }

  if (analysis.kind !== "OPPORTUNITY_SCOUT") {
    throw new AppError({
      message: "Apenas oportunidades podem ser excluidas nesta rota.",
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

export async function rerunAnalysis(userId: string, analysisId: string) {
  analysisLogger.info("Rerunning analysis.", {
    userId,
    analysisId
  });

  const initialAnalysis = await prisma.analysis.findFirstOrThrow({
    where: {
      id: analysisId,
      userId
    },
    include: {
      uploadedDocuments: true,
      extractedRequirements: true,
      opportunityAssessment: true
    }
  });

  if (initialAnalysis.kind === "COMPETITOR_REVIEW") {
    await refreshCompanyCheck(userId, analysisId);
  }
  await refreshStoredDocumentExtractions(initialAnalysis.uploadedDocuments);

  let analysis = await prisma.analysis.findFirstOrThrow({
    where: {
      id: analysisId,
      userId
    },
    include: {
      uploadedDocuments: true,
      extractedRequirements: true,
      opportunityAssessment: true
    }
  });

  const editalText = analysis.uploadedDocuments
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

  if (analysis.kind === "OPPORTUNITY_SCOUT" && referenceText) {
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
        include: {
          uploadedDocuments: true,
          extractedRequirements: true,
          opportunityAssessment: true
        }
      });
    }
  }

  const manualRequirements = analysis.extractedRequirements.filter(
    (requirement) => requirement.manualEdited
  );
  const detectedRequirements = referenceText
    ? extractRequirementsFromText(referenceText)
    : [];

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

  for (const requirement of detectedRequirements) {
    await prisma.extractedRequirement.create({
      data: {
        analysisId,
        category: requirement.category,
        title: requirement.title,
        description: requirement.description,
        sourceSection: requirement.sourceSection,
        sourceExcerpt: requirement.sourceExcerpt,
        confidence: requirement.confidence,
        manualEdited: false
      }
    });
  }

  const freshAnalysis = await prisma.analysis.findFirstOrThrow({
    where: {
      id: analysisId,
      userId
    },
    include: {
      uploadedDocuments: true,
      extractedRequirements: true,
      opportunityAssessment: true
    }
  });

  const hasQualificationUploads = freshAnalysis.uploadedDocuments.some(
    (document) => document.bucket === "QUALIFICACAO"
  );
  const shouldRunDocumentCompliance =
    freshAnalysis.kind !== "OPPORTUNITY_SCOUT" || hasQualificationUploads;
  const evaluations = shouldRunDocumentCompliance
    ? evaluateCompliance({
        requirements: freshAnalysis.extractedRequirements,
        documents: freshAnalysis.uploadedDocuments,
        sessionDate: freshAnalysis.sessionDate
      })
    : [];

  for (const evaluation of evaluations) {
    await prisma.requirementMatch.create({
      data: {
        analysisId,
        requirementId: evaluation.requirementId,
        status: evaluation.status,
        matchedDocumentIds: toPrismaJsonValue(evaluation.matchedDocumentIds),
        explanation: evaluation.explanation,
        confidenceScore: evaluation.confidenceScore,
        warnings: toPrismaJsonValue(evaluation.warnings),
        lastEvaluatedAt: new Date()
      }
    });
  }

  let overallRisk: "LOW" | "MEDIUM" | "HIGH";
  let status: AnalysisStatus;

  if (freshAnalysis.kind === "OPPORTUNITY_SCOUT") {
    const opportunityResult = await opportunityAssessmentService.assess({
      editalText,
      termText,
      requirements: freshAnalysis.extractedRequirements
    });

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
        "Nao ha base suficiente para IA. Envie edital/termo com texto legivel ou importe oportunidade com dados estruturados do PNCP (itens/valores).",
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

  const overallRisk =
    !hasSourceText && !hasRequirements
      ? input.overallRisk
      : impugnationCount > 0 ||
          nonCompliantCount >= 2 ||
          manualReviewCount >= 3 ||
          input.opportunityResult.executiveStatus === "NAO_PRIORIZAR" ||
          input.opportunityResult.commercialScore < 45
        ? "HIGH"
        : clarificationCount > 0 ||
            nonCompliantCount > 0 ||
            manualReviewCount > 0 ||
            input.opportunityResult.executiveStatus === "ENTRAR_COM_CAUTELA" ||
            input.opportunityResult.commercialScore < 60
          ? "MEDIUM"
          : "LOW";

  const status: AnalysisStatus =
    !hasSourceText && !hasRequirements
      ? "OPEN"
      : impugnationCount > 0 ||
          clarificationCount > 0 ||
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
  const aiInsight = await generateAiReportInsight({
    analysis: detail,
    snapshot,
    mode: input?.aiMode ?? "DEFAULT",
    throwOnFailure: Boolean(input?.requireAiInsight),
    businessProfile: businessProfile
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
      : null
  });

  if (input?.requireAiInsight && !aiInsight) {
    throw new AppError({
      message:
        "Nao foi possivel gerar o relatorio pela IA neste momento. Verifique chave, limite e timeout do provedor.",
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
  const reportTitle =
    detail.kind === "OPPORTUNITY_SCOUT"
      ? `Relatório de oportunidade - ${detail.caseName}`
      : `Relatório - ${detail.caseName}`;
  const reportPath =
    detail.kind === "OPPORTUNITY_SCOUT"
      ? `/opportunities/${analysisId}/report`
      : `/analyses/${analysisId}/report`;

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
      const buffer = await fileStorage.read(document.storagePath);
      const extraction = await extractTextFromFile(buffer, document.mimeType);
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

      await upsertDocumentChunks({
        analysisId: document.analysisId,
        uploadedDocumentId: document.id,
        extractedText: extraction.text
      });

      analysisLogger.info("Refreshed stored document extraction.", {
        documentId: document.id,
        analysisId: document.analysisId,
        originalName: document.originalName,
        extractionStatus: extraction.extractionStatus,
        textLength: extraction.text.length
      });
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

function shouldRetryExtraction(document: UploadedDocument) {
  if (!isSupportedExtractionMimeType(document.mimeType)) {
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
    },
    include: {
      user: {
        select: {
          billingDocument: true,
          businessProfile: {
            select: {
              cnpj: true
            }
          }
        }
      }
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
    const ownerCompanyScope = normalizeCompanyScope(
      analysis.user.businessProfile?.cnpj ?? analysis.user.billingDocument
    );
    const canAccess = await hasAnalysisAccessScope({
      requesterUserId: userId,
      ownerUserId: analysis.userId,
      ownerCompanyScope
    });

    if (!canAccess) {
      throw new AppError({
        message: "Acesso negado para esta analise.",
        code: "ANALYSIS_ACCESS_DENIED",
        statusCode: 403,
        exposeMessage: true
      });
    }
  }

  if (analysis.kind === "COMPETITOR_REVIEW") {
    const subscription = await ensureUserSubscription(userId);
    assertCompetitorModuleAllowed(subscription.plan.key);
  }

  return analysis;
}

async function resolveUserCompanyScope(userId: string) {
  const user = await prisma.user.findUnique({
    where: {
      id: userId
    },
    select: {
      billingDocument: true,
      businessProfile: {
        select: {
          cnpj: true
        }
      }
    }
  });

  if (!user) {
    return null;
  }

  return normalizeCompanyScope(user.businessProfile?.cnpj ?? user.billingDocument);
}

function normalizeCompanyScope(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const digits = normalizeCnpj(value);
  return digits.length === 14 ? digits : null;
}

async function hasAnalysisAccessScope(input: {
  requesterUserId: string;
  ownerUserId: string;
  ownerCompanyScope: string | null;
}) {
  if (input.requesterUserId === input.ownerUserId) {
    return true;
  }

  if (!input.ownerCompanyScope) {
    return false;
  }

  const requesterScope = await resolveUserCompanyScope(input.requesterUserId);
  return requesterScope === input.ownerCompanyScope;
}

