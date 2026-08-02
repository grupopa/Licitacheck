import { createHash } from "crypto";
import type { Prisma, UploadedDocument } from "@prisma/client";

import { toPrismaJsonValue } from "@/lib/prisma-json";
import { resolvePublicBiddingIdentity } from "@/server/domain/bidding/resolve-bidding-identity";
import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { extractTextFromPDF } from "@/server/services/pdf/extract-text";
import { extractPdfTextPipeline, persistRawText } from "@/server/services/pdf-text";
import { parseDocumentStructure, type ParsedDocument } from "@/server/services/parser/parse-document";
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
  throwDocumentPipelineError,
  validateDocumentSourceForParse
} from "@/server/services/analysis/document-source-gate";
import {
  hasMeaningfulExtractedText
} from "@/server/services/extraction/pdf-text-extractor";
import {
  choosePrimaryPncpAttachment,
  persistPncpAttachments,
  readPncpAttachmentCollection,
  type PncpPersistedAttachment
} from "@/server/services/radar/pncp-attachments-store";
import { fileStorage } from "@/server/services/storage/file-storage";
import { sanitizeUploadFileName } from "@/server/services/storage/upload-security";
import type { StructuredMetadataHints } from "@/server/services/structured-extraction/types";
import {
  resolveAnalysisOriginalSource,
  extractPncpControlFromSourceReferences,
  buildMetadataHintsFromPncpControl,
  type SourceResolutionResult
} from "@/server/services/analysis/analysis-source-resolution";

const editalLogger = logger.child({ scope: "analysis-edital-service" });

export const ORIGINAL_EDITAL_NOT_FOUND_MESSAGE =
  "Documento original não localizado para este edital. Reenvie ou reimporte o arquivo para permitir nova extração.";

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
    | "editalFiles"
    | "pncpAttachment";
  storageFields: {
    filePath: string | null;
    documentUrl: string | null;
    storageKey: string | null;
    blobPath: string | null;
    storagePath: string | null;
  };
  roleClassification: DocumentRoleClassification | null;
};

type RerunAnalysisRecord = {
  kind: string;
  uploadedDocuments: UploadedDocument[];
  editalFiles: Array<{
    storagePath: string;
    uploadedDocument: UploadedDocument;
    createdAt: Date;
  }>;
  sourceReferences?: unknown;
};

type ReprocessMode = "analysis_only" | "reextract_document";

export interface FrozenParsedDocumentResult {
  record: {
    id: string;
    uploadedDocumentId: string;
    version: number;
    provider: string;
    parsedDocumentJson: Prisma.JsonValue;
  } | null;
  parsedDocument: ParsedDocument | null;
  reused: boolean;
}

const documentIngestionQueueMaxAttempts = Math.min(
  Math.max(Number(process.env.DOCUMENT_INGESTION_QUEUE_MAX_ATTEMPTS ?? "3"), 1),
  8
);

export function readParsedDocumentJson(value: Prisma.JsonValue): ParsedDocument | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Partial<ParsedDocument>;

  if (!candidate.documentId || !candidate.fields || !candidate.provider) {
    return null;
  }

  return candidate as ParsedDocument;
}

export function getParsedFieldString(parsedDocument: ParsedDocument, key: keyof ParsedDocument["fields"]) {
  const field = parsedDocument.fields[key];

  if (!field || field.status !== "extracted" || field.normalizedValue == null) {
    return null;
  }

  return String(field.normalizedValue).trim() || null;
}

export function getParsedFieldDisplay(parsedDocument: ParsedDocument, key: keyof ParsedDocument["fields"]) {
  const field = parsedDocument.fields[key];

  if (!field || field.status !== "extracted") {
    return null;
  }

  return field.displayValue.trim() || null;
}

export function parseFrozenDate(value: string | null) {
  if (!value) {
    return null;
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function buildOriginalEditalDocument(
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

export function resolveOriginalEditalDocument(input: {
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

export async function downloadAndPersistOriginalEditalDocument(input: {
  userId: string;
  analysisId: string;
  pageUrl: string | null;
  documentUrl: string | null;
  resolvedDownloadSource?: string;
  logCheckpoint: (input: any) => void;
}) {
  input.logCheckpoint({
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
    input.logCheckpoint({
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
    input.logCheckpoint({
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

  input.logCheckpoint({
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
    input.logCheckpoint({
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

    input.logCheckpoint({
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
      editalLogger.warn("Failed to remove re-downloaded edital after persistence failure.", {
        analysisId: input.analysisId,
        storagePath: savedFile.storagePath,
        cleanupError
      });
    });

    input.logCheckpoint({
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

export async function ensureFrozenParsedDocument(input: {
  analysisId: string;
  userId: string;
  analysis: Pick<RerunAnalysisRecord, "kind" | "uploadedDocuments" | "editalFiles" | "sourceReferences">;
  mode: ReprocessMode;
  logCheckpoint: (input: any) => void;
}): Promise<FrozenParsedDocumentResult> {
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

  input.logCheckpoint({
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
      resolvedDownloadSource: sourceResolution.resolvedDownloadSource,
      logCheckpoint: input.logCheckpoint
    });
  } else if (!editalDocument) {
    input.logCheckpoint({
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

  editalLogger.info("Original edital document resolved.", {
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
        resolvedDownloadSource: sourceResolution.resolvedDownloadSource,
        logCheckpoint: input.logCheckpoint
      });

      validatedSource = await validateDocumentSourceForParse({
        document: editalDocument,
        storage: fileStorage,
        requireStructuredPdf: true
      });
    } else {
      if (isDocumentPipelineError(error)) {
        input.logCheckpoint({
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

  input.logCheckpoint({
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

  editalLogger.info("Starting edital document reextraction.", {
    analysisId: input.analysisId,
    documentId: editalDocument.documentId,
    originalName: editalDocument.originalName,
    storagePath: validatedSource.storagePath
  });

  input.logCheckpoint({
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
    input.logCheckpoint({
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
    input.logCheckpoint({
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

  input.logCheckpoint({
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
    input.logCheckpoint({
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

  editalLogger.info("Starting edital document parsing.", {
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

  input.logCheckpoint({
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

  input.logCheckpoint({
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

  editalLogger.info("Frozen parsed edital document stored.", {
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

export async function applyFrozenParsedMetadata(input: {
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
