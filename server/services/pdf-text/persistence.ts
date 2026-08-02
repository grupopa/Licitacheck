import type { Prisma } from "@prisma/client";

import { toPrismaJsonValue } from "@/lib/prisma-json";
import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";

import type { PdfTextPipelineResult } from "./types";

const persistenceLogger = logger.child({ scope: "pdf-text-persistence" });

export async function persistRawText(input: {
  analysisId: string;
  documentId: string;
  extraction: PdfTextPipelineResult;
  durationMs?: number | null;
}) {
  const rawExtraction = await prisma.editalRawExtraction.create({
    data: {
      analysisId: input.analysisId,
      uploadedDocumentId: input.documentId,
      provider: input.extraction.method,
      providerRequestId: null,
      durationMs: input.durationMs ?? null,
      rawResponse: toPrismaJsonValue({
        method: input.extraction.method,
        totalChars: input.extraction.totalChars,
        avgChars: input.extraction.quality.avgChars,
        quality: input.extraction.quality.quality,
        pages: input.extraction.pages,
        validation: input.extraction.validation,
        usedFallback: input.extraction.usedFallback,
        ocrUsed: input.extraction.ocrPages.length > 0,
        ocrPages: input.extraction.ocrPages,
        pageDiagnostics: input.extraction.pageDiagnostics,
        logs: {
          ...input.extraction.logs,
          persisted: true
        }
      }) as Prisma.InputJsonValue
    }
  });

  persistenceLogger.info("Raw PDF text persisted as official document source.", {
    documentId: input.documentId,
    analysisId: input.analysisId,
    rawExtractionId: rawExtraction.id,
    method: input.extraction.method,
    totalChars: input.extraction.totalChars,
    avgChars: input.extraction.quality.avgChars,
    quality: input.extraction.quality.quality,
    pageCount: input.extraction.pages.length,
    usedFallback: input.extraction.usedFallback,
    ocrPagesCount: input.extraction.ocrPages.length,
    persisted: true
  });

  return rawExtraction;
}
