import type {
  DocumentBucket,
  DocumentCategory,
  Prisma,
  UploadedDocument
} from "@prisma/client";
import { normalizeSearchText } from "@/lib/text";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";
import { classifyDocument } from "@/server/services/classification/document-classifier";
import { upsertDocumentChunks } from "@/server/services/chat/document-chunk-service";
import {
  extractTextFromFile,
  hasMeaningfulExtractedText
} from "@/server/services/extraction/pdf-text-extractor";
import { fileStorage } from "@/server/services/storage/file-storage";
import {
  assertUploadBufferAllowed,
  resolveAllowedUploadMimeType,
  sanitizeUploadFileName
} from "@/server/services/storage/upload-security";
import { buildDocumentOperationalNotes } from "@/server/services/compliance/document-operational-metadata";
import { syncCertidaoEmpresaFromUploadedDocument } from "@/server/services/certidoes/certidoes-engine";

import {
  getAnalysisOrThrow,
  rerunAnalysis
} from "@/server/services/analysis-service";

const analysisDocumentLogger = logger.child({
  scope: "analysis-document-service"
});

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type PreparedIncomingUpload = {
  file: File;
  buffer: Buffer;
  mimeType: string;
  extraction: Awaited<ReturnType<typeof extractTextFromFile>>;
  classification: ReturnType<typeof classifyDocument>;
};

export type ClaimedDocumentIngestionJob = {
  id: string;
  userId: string;
  analysisId: string;
  uploadedDocumentId: string;
  status: "QUEUED" | "RETRY";
  attemptCount: number;
  maxAttempts: number;
};

export type DocumentIngestionQueueItemResult =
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

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const analysisUploadConcurrency = Math.min(
  Math.max(Number(process.env.ANALYSIS_UPLOAD_CONCURRENCY ?? "2"), 1),
  4
);

export const documentIngestionQueueMaxAttempts = Math.min(
  Math.max(Number(process.env.DOCUMENT_INGESTION_QUEUE_MAX_ATTEMPTS ?? "3"), 1),
  8
);

export const documentIngestionRetryBaseDelayMs = Math.min(
  Math.max(
    Number(process.env.DOCUMENT_INGESTION_QUEUE_RETRY_BASE_DELAY_MS ?? "20000"),
    1000
  ),
  15 * 60 * 1000
);

export const documentIngestionWorkerMaxBatch = Math.min(
  Math.max(Number(process.env.DOCUMENT_INGESTION_QUEUE_BATCH_SIZE ?? "8"), 1),
  50
);

export const documentIngestionWorkerConcurrency = Math.min(
  Math.max(
    Number(process.env.DOCUMENT_INGESTION_QUEUE_WORKER_CONCURRENCY ?? "2"),
    1
  ),
  6
);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function normalizeWhitespace(value: string) {
  return value.replace(/\s+/g, " ").trim();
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

// ---------------------------------------------------------------------------
// Upload preparation
// ---------------------------------------------------------------------------

export async function prepareIncomingUpload(file: File): Promise<PreparedIncomingUpload> {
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

export function buildUploadedDocumentCreateInput(input: {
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

export function buildPendingUploadedDocumentCreateInput(input: {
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

// ---------------------------------------------------------------------------
// Document ingestion queue
// ---------------------------------------------------------------------------

export function computeDocumentIngestionRetryDelayMs(attemptCount: number) {
  const exponent = Math.min(Math.max(attemptCount - 1, 0), 5);
  return documentIngestionRetryBaseDelayMs * 2 ** exponent;
}

export function normalizeQueueErrorMessage(error: unknown) {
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

export async function claimDocumentIngestionJob(): Promise<ClaimedDocumentIngestionJob | null> {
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

export async function processDocumentIngestionQueueItem(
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

    analysisDocumentLogger.info("Queued document ingestion completed.", {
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
        analysisDocumentLogger.warn("Failed to update uploaded document after queue processing error.", {
          queueJobId: job.id,
          uploadedDocumentId: job.uploadedDocumentId,
          updateError
        });
      });

    analysisDocumentLogger.warn("Queued document ingestion failed.", {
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

// ---------------------------------------------------------------------------
// Document ingestion
// ---------------------------------------------------------------------------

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

    analysisDocumentLogger.info("Document ingestion completed.", {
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
        analysisDocumentLogger.warn("Failed to remove stored file after ingestion error.", {
          analysisId: input.analysisId,
          storagePath,
          cleanupError
        });
      });
    }

    analysisDocumentLogger.warn("Document ingestion failed.", {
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

// ---------------------------------------------------------------------------
// Document category & extraction
// ---------------------------------------------------------------------------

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

export function shouldRetryExtraction(document: UploadedDocument) {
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

export function isSupportedExtractionMimeType(mimeType: string) {
  return (
    mimeType === "application/pdf" ||
    mimeType === "text/plain" ||
    mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  );
}

export function hasManualCategoryOverride(notes: string | null) {
  if (!notes) {
    return false;
  }

  return normalizeSearchText(notes).includes("categoria ajustada manualmente pelo usuario");
}

export function buildDocumentNotes(input: {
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

export async function refreshStoredDocumentExtractions(documents: UploadedDocument[]) {
  for (const document of documents) {
    if (!shouldRetryExtraction(document)) {
      continue;
    }

    try {
      await processStoredUploadedDocument(document);
    } catch (error) {
      analysisDocumentLogger.warn("Failed to refresh extraction for stored document.", {
        documentId: document.id,
        analysisId: document.analysisId,
        storagePath: document.storagePath,
        error
      });
    }
  }
}

export async function processStoredUploadedDocument(document: UploadedDocument) {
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

  analysisDocumentLogger.info("Stored document extraction processed.", {
    documentId: document.id,
    analysisId: document.analysisId,
    originalName: document.originalName,
    extractionStatus: extraction.extractionStatus,
    textLength: extraction.text.length,
    chunkCount: chunkResult.count
  });
}
