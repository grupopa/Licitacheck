import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";

import { buildTextDocumentStructure } from "./page-builder";
import { buildDocumentIntelligence } from "@/server/services/document-intelligence";
import { extractWithPdfJs } from "./pdfjs";
import { extractWithPoppler } from "./poppler";
import {
  buildPageDiagnostics,
  detectTextQuality,
  findProblematicPages,
  hasTooManyEmptyPages
} from "./quality";
import { runSelectiveOcr } from "./ocr";
import type { PdfTextExtractionResult, PdfTextPipelineResult } from "./types";
import type { PdfOcrPageResult } from "./types";
import { PdfTextExtractionError, validatePdfBuffer } from "./validation";

const pipelineLogger = logger.child({ scope: "pdf-text-pipeline" });

function shouldUsePopplerFallback(result: PdfTextExtractionResult) {
  return detectTextQuality(result.pages).quality === "bad" || hasTooManyEmptyPages(result.pages);
}

function applyOcrPages(
  extraction: PdfTextExtractionResult,
  ocrPages: Awaited<ReturnType<typeof runSelectiveOcr>>
): PdfTextExtractionResult {
  if (ocrPages.length === 0) {
    return extraction;
  }

  const ocrByPage = new Map(ocrPages.map((page) => [page.pageNumber, page]));
  const pages = extraction.pages.map((page) => {
    const ocr = ocrByPage.get(page.pageNumber);

    if (!ocr || ocr.charCount <= page.charCount) {
      return page;
    }

    return {
      pageNumber: page.pageNumber,
      text: ocr.text,
      charCount: ocr.charCount
    };
  });

  return {
    ...extraction,
    pages,
    totalChars: pages.reduce((total, page) => total + page.charCount, 0)
  };
}

export async function extractPdfTextPipeline(input: {
  documentId: string;
  buffer: Buffer;
}): Promise<PdfTextPipelineResult> {
  const validation = await validatePdfBuffer(input.buffer);
  let extraction: PdfTextExtractionResult;
  let usedFallback = false;
  let pdfjsFailure: unknown = null;

  try {
    extraction = await extractWithPdfJs(input.buffer);

    if (shouldUsePopplerFallback(extraction)) {
      usedFallback = true;
      pipelineLogger.warn("pdfjs extraction produced weak output; switching to Poppler fallback.", {
        documentId: input.documentId,
        extractionMethod: extraction.method,
        totalChars: extraction.totalChars,
        pageCount: extraction.pages.length
      });
      extraction = await extractWithPoppler(input.buffer);
      pipelineLogger.info("Poppler fallback succeeded after weak pdfjs extraction.", {
        documentId: input.documentId,
        extractionMethod: extraction.method,
        totalChars: extraction.totalChars,
        pageCount: extraction.pages.length
      });
    }
  } catch (error) {
    pdfjsFailure = error;
    pipelineLogger.warn("pdfjs extraction failed; trying mandatory Poppler fallback.", {
      documentId: input.documentId,
      error
    });

    try {
      usedFallback = true;
      extraction = await extractWithPoppler(input.buffer);
      pipelineLogger.info("Poppler fallback succeeded after pdfjs failure; continuing pipeline.", {
        documentId: input.documentId,
        extractionMethod: extraction.method,
        totalChars: extraction.totalChars,
        pageCount: extraction.pages.length
      });
    } catch (fallbackError) {
      throw new AppError({
        message:
          "Falha na extracao de texto bruto do PDF. A analise foi abortada antes da IA.",
        code: "TEXT_EXTRACTION_FAILED",
        statusCode: 422,
        exposeMessage: true,
        details: {
          documentId: input.documentId,
          pdfjsError:
            pdfjsFailure instanceof Error ? pdfjsFailure.message : String(pdfjsFailure),
          popplerError:
            fallbackError instanceof Error ? fallbackError.message : String(fallbackError),
          attemptedExtractors: ["pdfjs", "poppler"]
        }
      });
    }
  }

  const nativePages = extraction.pages.map((page) => ({ ...page }));
  let quality = detectTextQuality(extraction.pages);
  let ocrPages: PdfOcrPageResult[] = [];
  const problematicPages = findProblematicPages(extraction.pages);

  if (quality.quality === "bad" || problematicPages.length > 0) {
    try {
      ocrPages = await runSelectiveOcr({
        buffer: input.buffer,
        pageNumbers: problematicPages
      });
      extraction = applyOcrPages(extraction, ocrPages);
      quality = detectTextQuality(extraction.pages);
    } catch (error) {
      pipelineLogger.warn("Selective OCR failed; continuing with native extraction result.", {
        documentId: input.documentId,
        problematicPages,
        error
      });
    }
  }

  if (quality.totalChars === 0 || quality.quality === "bad") {
    throw new AppError({
      message:
        "Falha na extracao de texto bruto do PDF. A analise foi abortada antes da IA.",
      code: "TEXT_EXTRACTION_FAILED",
      statusCode: 422,
      exposeMessage: true,
      details: {
        documentId: input.documentId,
        totalChars: quality.totalChars,
        quality: quality.quality,
        method: extraction.method,
        usedFallback,
        ocrPagesCount: ocrPages.length
      }
    });
  }

  const intelligence = buildDocumentIntelligence(extraction);
  const structure = buildTextDocumentStructure({
    extraction,
    quality,
    intelligence
  });
  const pageDiagnostics = buildPageDiagnostics({
    nativePages,
    finalPages: extraction.pages,
    ocrPages
  });
  const logs = {
    pdfValid: validation.pdfValid,
    isEncrypted: validation.isEncrypted,
    isRestricted: validation.isRestricted,
    pageCount: extraction.pages.length,
    totalChars: quality.totalChars,
    avgCharsPerPage: quality.avgChars,
    extractionMethod: extraction.method,
    usedFallback,
    nativeExtractorUsed: extraction.method,
    ocrPagesCount: ocrPages.length,
    quality: quality.quality,
    persisted: false,
    intelligenceQualityScore: intelligence.quality.score,
    intelligenceQualityLevel: intelligence.quality.level,
    detectedSectionsCount: intelligence.sections.length,
    criticalDatesCount: intelligence.dates.candidates.length,
    operationalDate:
      intelligence.dates.operationalDate?.normalizedDateTime ??
      intelligence.dates.operationalDate?.value ??
      null,
    emptyPagesCount: intelligence.quality.emptyPages.length,
    warnings: intelligence.quality.warnings
  };

  pipelineLogger.info("PDF text extraction completed.", {
    documentId: input.documentId,
    ...logs,
    repeatedLineCount: intelligence.removedRepeatedLines.length,
    itemPreviewCount: intelligence.itemsPreview?.items.length ?? 0
  });

  return {
    ...extraction,
    validation,
    quality,
    usedFallback,
    nativeExtractorUsed: extraction.method,
    ocrPages,
    pageDiagnostics,
    structure,
    intelligence,
    logs
  };
}

export { PdfTextExtractionError };
