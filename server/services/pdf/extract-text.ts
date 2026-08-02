import { logger } from "@/server/infra/logging/logger";
import { extractPdfTextPipeline } from "@/server/services/pdf-text";
import {
  detectTextBlocks,
  normalizePdfText
} from "@/server/services/pdf-text/page-builder";
import type { TextDocumentStructure } from "@/server/services/parser/types";

const pdfLogger = logger.child({
  scope: "pdf-text-extractor"
});

export { detectTextBlocks, normalizePdfText };

export async function extractTextFromPDF(input: {
  documentId: string;
  buffer: Buffer;
  fileSizeBytes?: number;
}): Promise<TextDocumentStructure> {
  const startedAt = Date.now();

  try {
    const result = await extractPdfTextPipeline({
      documentId: input.documentId,
      buffer: input.buffer
    });

    pdfLogger.info("PDF text extracted with robust pdf-text pipeline.", {
      documentId: input.documentId,
      pageCount: result.structure.pages.length,
      textLength: result.structure.normalizedText.length,
      textQuality: result.structure.quality.textQuality,
      requiresOcr: result.structure.quality.requiresOcr,
      extractionMethod: result.method,
      usedFallback: result.usedFallback,
      ocrPagesCount: result.ocrPages.length,
      intelligenceQualityScore: result.intelligence.quality.score,
      intelligenceQualityLevel: result.intelligence.quality.level,
      detectedSectionsCount: result.intelligence.sections.length,
      criticalDatesCount: result.intelligence.dates.candidates.length,
      operationalDate:
        result.intelligence.dates.operationalDate?.normalizedDateTime ??
        result.intelligence.dates.operationalDate?.value ??
        null,
      durationMs: Date.now() - startedAt
    });

    return result.structure;
  } catch (error) {
    pdfLogger.warn("Robust PDF text extraction failed.", {
      documentId: input.documentId,
      bytes: input.fileSizeBytes ?? input.buffer.byteLength,
      error
    });
    throw error;
  }
}
