import { serverEnv } from "@/server/config/env";
import { isAppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";
import { PdfTextExtractionError } from "@/server/services/pdf-text/pipeline";
import {
  extractTextFromPDF,
  normalizePdfText
} from "@/server/services/pdf/extract-text";

const DOCX_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export type ExtractedTextResult = {
  text: string;
  extractionStatus: "EXTRACTED" | "FAILED" | "MANUAL_REVIEW";
  unreadable: boolean;
  warnings: string[];
};

type ExtractTextOptions = Record<string, never>;

const extractionLogger = logger.child({
  scope: "pdf-text-extractor"
});

export async function extractTextFromFile(
  buffer: Buffer,
  mimeType: string,
  _options: ExtractTextOptions = {}
): Promise<ExtractedTextResult> {
  if (mimeType === "text/plain") {
    const text = normalizeExtractedPdfText(buffer.toString("utf-8"));

    return {
      text,
      extractionStatus: text.trim() ? "EXTRACTED" : "FAILED",
      unreadable: !text.trim(),
      warnings: text.trim() ? [] : ["Arquivo de texto sem conteúdo legível."]
    };
  }

  if (mimeType === DOCX_MIME_TYPE) {
    try {
      const mammoth = await import("mammoth");
      const result = await mammoth.extractRawText({
        buffer
      });
      const text = normalizeExtractedPdfText(result.value ?? "");
      const warnings = result.messages
        .map((message) => message.message?.trim())
        .filter((message): message is string => Boolean(message));

      return {
        text,
        extractionStatus: text ? "EXTRACTED" : "FAILED",
        unreadable: !text,
        warnings:
          text || warnings.length > 0 ? warnings : ["Arquivo DOCX sem conteúdo legível."]
      };
    } catch (error) {
      extractionLogger.warn("Automatic DOCX text extraction failed.", {
        mimeType,
        bytes: buffer.byteLength,
        error
      });

      return {
        text: "",
        extractionStatus: "MANUAL_REVIEW",
        unreadable: true,
        warnings: ["Falha na extração textual de DOCX. Recomenda-se validação manual do arquivo."]
      };
    }
  }

  if (mimeType !== "application/pdf") {
    return {
      text: "",
      extractionStatus: "MANUAL_REVIEW",
      unreadable: false,
      warnings: ["Formato sem extração automática no MVP. Recomenda-se revisão manual."]
    };
  }

  try {
    const structure = await extractTextFromPDF({
      documentId: "uploaded-pdf",
      buffer,
      fileSizeBytes: buffer.byteLength
    });

    return {
      text: structure.normalizedText,
      extractionStatus: structure.normalizedText.trim() ? "EXTRACTED" : "MANUAL_REVIEW",
      unreadable: structure.quality.requiresOcr,
      warnings: [
        ...structure.quality.warnings,
        ...(structure.quality.requiresOcr
          ? ["PDF exigiu fallback OCR seletivo durante a extracao."]
          : [])
      ]
    };
  } catch (error) {
    if (
      error instanceof PdfTextExtractionError ||
      (isAppError(error) &&
        (error.code === "TEXT_EXTRACTION_FAILED" || error.code === "DOCUMENT_INVALID"))
    ) {
      throw error;
    }

    extractionLogger.warn("PDF text extraction failed.", {
      mimeType,
      bytes: buffer.byteLength,
      error
    });

    return {
      text: "",
      extractionStatus: "MANUAL_REVIEW",
      unreadable: true,
      warnings: ["Falha na extracao textual de PDF. Documento requer revisao manual."]
    };
  }
}

export function normalizeExtractedPdfText(text: string) {
  return normalizePdfText(text);
}

export function hasMeaningfulExtractedText(text: string) {
  const normalized = normalizeExtractedPdfText(text);

  if (!normalized) {
    return false;
  }

  const alphanumericCharacters = normalized.replace(/[^a-z0-9]+/gi, "").length;
  const meaningfulTokens = normalized
    .split(/[^a-z0-9]+/gi)
    .filter((token) => token.length >= 2).length;

  return (
    alphanumericCharacters >= serverEnv.OCR_TRIGGER_MIN_CHARACTERS || meaningfulTokens >= 8
  );
}
