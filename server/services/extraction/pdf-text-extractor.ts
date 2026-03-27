import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/logging/logger";
import { ocrService, type PdfOcrService } from "@/server/services/extraction/ocr-service";

const DOCX_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export type ExtractedTextResult = {
  text: string;
  extractionStatus: "EXTRACTED" | "FAILED" | "MANUAL_REVIEW";
  unreadable: boolean;
  warnings: string[];
};

type ExtractTextOptions = {
  ocrService?: PdfOcrService;
};

const extractionLogger = logger.child({
  scope: "pdf-text-extractor"
});

export async function extractTextFromFile(
  buffer: Buffer,
  mimeType: string,
  options: ExtractTextOptions = {}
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
          text || warnings.length > 0
            ? warnings
            : ["Arquivo DOCX sem conteudo legivel."]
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
        warnings: [
          "Falha na extracao textual de DOCX. Recomenda-se validacao manual do arquivo."
        ]
      };
    }
  }

  if (mimeType !== "application/pdf") {
    return {
      text: "",
      extractionStatus: "MANUAL_REVIEW",
      unreadable: false,
      warnings: [
        "Formato sem extração automática no MVP. Recomenda-se revisão manual."
      ]
    };
  }

  let nativeText = "";
  const warnings: string[] = [];
  let nativeExtractionFailed = false;

  try {
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: buffer });
    const result = await parser.getText();
    await parser.destroy();
    nativeText = normalizeExtractedPdfText(result.text);
  } catch (error) {
    nativeExtractionFailed = true;
    extractionLogger.warn("Automatic PDF text extraction failed.", {
      mimeType,
      bytes: buffer.byteLength,
      error
    });
    warnings.push(
      serverEnv.OCR_ENABLED
        ? "Falha na extração textual nativa do PDF. Foi iniciada uma tentativa adicional via OCR."
        : "Falha na extração textual nativa do PDF. Recomenda-se revisão manual."
    );
  }

  if (hasMeaningfulExtractedText(nativeText)) {
    return {
      text: nativeText,
      extractionStatus: "EXTRACTED",
      unreadable: false,
      warnings
    };
  }

  if (nativeText) {
    warnings.push(
      serverEnv.OCR_ENABLED
        ? "A extração textual nativa retornou conteúdo parcial. Uma tentativa adicional via OCR foi iniciada."
        : "A extração textual nativa retornou conteúdo parcial. Recomenda-se validação manual."
    );
  }

  const resolvedOcrService = options.ocrService ?? ocrService;

  if (serverEnv.OCR_ENABLED) {
    try {
      const ocrResult = await resolvedOcrService.extractTextFromPdf(buffer);
      const normalizedOcrText = normalizeExtractedPdfText(ocrResult.text);

      warnings.push(
        `Texto extraído via OCR (${serverEnv.OCR_LANGUAGES}) em ${ocrResult.pagesProcessed} página(s).`
      );
      warnings.push(...ocrResult.warnings);

      if (ocrResult.averageConfidence !== null) {
        warnings.push(
          `Confiança média estimada do OCR: ${Math.round(ocrResult.averageConfidence)}%.`
        );
      }

      if (hasMeaningfulExtractedText(normalizedOcrText)) {
        return {
          text: normalizedOcrText,
          extractionStatus: "EXTRACTED",
          unreadable: false,
          warnings
        };
      }
    } catch (error) {
      extractionLogger.warn("OCR fallback failed.", {
        mimeType,
        bytes: buffer.byteLength,
        error
      });
      warnings.push(
        "A tentativa de OCR também falhou. Recomenda-se revisão manual do arquivo."
      );
    }
  }

  if (nativeText) {
    warnings.push(
      "O arquivo apresentou apenas conteúdo parcial após as tentativas automáticas. Recomenda-se validação manual."
    );

    return {
      text: nativeText,
      extractionStatus: nativeExtractionFailed ? "MANUAL_REVIEW" : "EXTRACTED",
      unreadable: nativeExtractionFailed,
      warnings
    };
  }

  return {
    text: "",
    extractionStatus: nativeExtractionFailed ? "MANUAL_REVIEW" : "FAILED",
    unreadable: true,
    warnings:
      warnings.length > 0
        ? warnings
        : [
            "O PDF foi processado, mas nenhum texto legível foi identificado automaticamente."
          ]
  };
}

export function normalizeExtractedPdfText(text: string) {
  return text
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .trim();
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
    alphanumericCharacters >= serverEnv.OCR_TRIGGER_MIN_CHARACTERS ||
    meaningfulTokens >= 8
  );
}
