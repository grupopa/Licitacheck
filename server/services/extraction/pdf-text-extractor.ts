import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/logging/logger";
import {
  generateOpenAiChatCompletion,
  OpenAIRequestError,
  type OpenAiChatContentPart
} from "@/server/services/ai/openai-client";
import {
  ocrService,
  renderPdfPages,
  type PdfOcrService
} from "@/server/services/extraction/ocr-service";

const DOCX_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const OPENAI_DOCUMENT_IMAGE_MIME_TYPE = "image/png";
const OPENAI_DOCUMENT_READER_MAX_REQUEST_BYTES = 8 * 1024 * 1024;
const OPENAI_DOCUMENT_READER_MAX_PAGES_PER_REQUEST = 10;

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
const localRequire = createRequire(import.meta.url);
let pdfJsWorkerConfigured = false;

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

  let nativeText = "";
  let pdfJsText = "";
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
        ? "Falha na extração textual nativa do PDF. Uma tentativa adicional via OCR será iniciada."
        : "Falha na extração textual nativa do PDF. Recomenda-se revisão manual."
    );
  }

  const shouldTryPdfJsFallback =
    nativeExtractionFailed || !hasMeaningfulExtractedText(nativeText) || nativeText.length < 1200;

  if (shouldTryPdfJsFallback) {
    try {
      pdfJsText = await extractTextWithPdfJs(buffer);

      if (pdfJsText) {
        warnings.push("Extração complementar via PDF.js aplicada para ampliar cobertura de texto.");
      }
    } catch (error) {
      extractionLogger.warn("PDF.js fallback text extraction failed.", {
        mimeType,
        bytes: buffer.byteLength,
        error
      });
      warnings.push("Falha na extração complementar via PDF.js.");
    }
  }

  const bestNativeCandidate = pickBestExtractedText(nativeText, pdfJsText);
  const mergedNativeCandidate = mergeExtractedTexts(nativeText, pdfJsText);
  let bestExtractedText =
    mergedNativeCandidate.length > bestNativeCandidate.length
      ? mergedNativeCandidate
      : bestNativeCandidate;

  if (isExtractionSufficientForAnalysis(bestExtractedText)) {
    return {
      text: bestExtractedText,
      extractionStatus: "EXTRACTED",
      unreadable: false,
      warnings
    };
  }

  if (bestExtractedText) {
    warnings.push(
      serverEnv.OCR_ENABLED
        ? "A extração nativa retornou conteúdo parcial. Uma tentativa adicional via OCR foi iniciada."
        : "A extração nativa retornou conteúdo parcial. Recomenda-se validação manual."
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

      let bestOcrText = normalizedOcrText;

      if (!hasMeaningfulExtractedText(bestOcrText) && serverEnv.OCR_RENDER_SCALE < 2) {
        warnings.push(
          "OCR inicial com baixa cobertura; nova tentativa em resolução ampliada foi aplicada."
        );

        const ocrRetry = await resolvedOcrService.extractTextFromPdf(buffer, {
          renderScale: Math.max(2, serverEnv.OCR_RENDER_SCALE)
        });
        const normalizedRetryText = normalizeExtractedPdfText(ocrRetry.text);

        warnings.push(...ocrRetry.warnings);

        if (ocrRetry.averageConfidence !== null) {
          warnings.push(
            `Confiança média na segunda tentativa de OCR: ${Math.round(ocrRetry.averageConfidence)}%.`
          );
        }

        bestOcrText = pickBestExtractedText(bestOcrText, normalizedRetryText);
      }

      bestExtractedText = mergeExtractedTexts(bestExtractedText, bestOcrText);

      if (isExtractionSufficientForAnalysis(bestExtractedText)) {
        return {
          text: bestExtractedText,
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
      warnings.push("A tentativa de OCR também falhou. Recomenda-se revisão manual do arquivo.");
    }
  }

  const openAiExtraction = await tryExtractTextWithOpenAiDocumentReader({
    buffer,
    mimeType,
    currentText: bestExtractedText
  });

  if (openAiExtraction.text) {
    bestExtractedText = mergeExtractedTexts(bestExtractedText, openAiExtraction.text);
  }

  warnings.push(...openAiExtraction.warnings);

  if (isExtractionSufficientForAnalysis(bestExtractedText)) {
    return {
      text: bestExtractedText,
      extractionStatus: "EXTRACTED",
      unreadable: false,
      warnings
    };
  }

  if (bestExtractedText) {
    warnings.push(
      "O arquivo apresentou apenas conteudo parcial apos as tentativas automaticas. Recomenda-se validacao manual."
    );

    return {
      text: bestExtractedText,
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
        : ["O PDF foi processado, mas nenhum texto legível foi identificado automaticamente."]
  };
}

function isExtractionSufficientForAnalysis(text: string) {
  const normalized = normalizeExtractedPdfText(text);

  if (!hasMeaningfulExtractedText(normalized)) {
    return false;
  }

  if (!serverEnv.OPENAI_DOCUMENT_READER_ENABLED || !serverEnv.openaiApiKey) {
    return true;
  }

  const minCharacters = Math.max(40, serverEnv.OPENAI_DOCUMENT_READER_MIN_CHARACTERS);
  return normalized.length >= minCharacters;
}

function shouldTryOpenAiDocumentReader(input: {
  mimeType: string;
  buffer: Buffer;
  currentText: string;
}) {
  if (input.mimeType !== "application/pdf") {
    return false;
  }

  if (!serverEnv.OPENAI_DOCUMENT_READER_ENABLED) {
    return false;
  }

  if (!serverEnv.openaiApiKey) {
    return false;
  }

  if (input.buffer.byteLength > serverEnv.OPENAI_DOCUMENT_READER_MAX_FILE_SIZE_BYTES) {
    return false;
  }

  return !isExtractionSufficientForAnalysis(input.currentText);
}

async function tryExtractTextWithOpenAiDocumentReader(input: {
  mimeType: string;
  buffer: Buffer;
  currentText: string;
}) {
  const warnings: string[] = [];

  if (!shouldTryOpenAiDocumentReader(input)) {
    return {
      text: "",
      warnings
    };
  }

  try {
    const rendered = await renderPdfPages(input.buffer, {
      maxPages: serverEnv.OPENAI_DOCUMENT_READER_MAX_PAGES,
      renderScale: serverEnv.OPENAI_DOCUMENT_READER_RENDER_SCALE
    });

    if (rendered.warnings.length > 0) {
      warnings.push(
        ...rendered.warnings.map((warning) => `Leitura visual OpenAI: ${warning}`)
      );
    }

    const userContentParts: OpenAiChatContentPart[] = [
      {
        type: "text",
        text:
          "Extraia texto fiel das paginas do PDF. Nao resuma, nao explique e nao invente. " +
          "Preserve valores, datas, numeracoes e tabelas quando legiveis. " +
          "Retorne apenas o texto extraido com marcador [PAGINA X]."
      }
    ];

    let payloadBytes = 0;
    let pagesIncluded = 0;

    for (const page of rendered.pages.slice(0, OPENAI_DOCUMENT_READER_MAX_PAGES_PER_REQUEST)) {
      const base64Image = page.imageBuffer.toString("base64");
      const nextBytes = Buffer.byteLength(base64Image, "utf8");

      if (payloadBytes + nextBytes > OPENAI_DOCUMENT_READER_MAX_REQUEST_BYTES) {
        if (pagesIncluded === 0) {
          warnings.push(
            "Leitura visual OpenAI ignorada: payload de imagem acima do limite de envio."
          );
          break;
        }

        warnings.push(
          `Leitura visual OpenAI limitada a ${pagesIncluded} pagina(s) por tamanho de payload.`
        );
        break;
      }

      payloadBytes += nextBytes;
      pagesIncluded += 1;

      userContentParts.push({
        type: "text",
        text: `Pagina ${page.pageNumber}`
      });
      userContentParts.push({
        type: "image_url",
        image_url: {
          url: `data:${OPENAI_DOCUMENT_IMAGE_MIME_TYPE};base64,${base64Image}`,
          detail: "high"
        }
      });
    }

    if (pagesIncluded === 0) {
      return {
        text: "",
        warnings
      };
    }

    const openAiApiKey = serverEnv.openaiApiKey;

    if (!openAiApiKey) {
      return {
        text: "",
        warnings
      };
    }

    const response = await generateOpenAiChatCompletion({
      baseUrl: serverEnv.OPENAI_BASE_URL,
      apiKey: openAiApiKey,
      model: serverEnv.OPENAI_MODEL,
      timeoutMs: Math.max(serverEnv.OPENAI_TIMEOUT_MS, 45000),
      maxTokens: 3200,
      temperature: 0,
      messages: [
        {
          role: "system",
          content:
            "You are an OCR extraction engine. Return only extracted text, no summary, no markdown."
        },
        {
          role: "user",
          content: userContentParts
        }
      ]
    });

    const normalizedOpenAiText = normalizeExtractedPdfText(
      stripMarkdownCodeFence(response.content)
    );

    if (normalizedOpenAiText) {
      warnings.push(
        `Leitura visual OpenAI aplicada em ${pagesIncluded} pagina(s) para complementar o texto do PDF.`
      );
    }

    return {
      text: normalizedOpenAiText,
      warnings
    };
  } catch (error) {
    extractionLogger.warn("OpenAI visual extraction fallback failed.", {
      bytes: input.buffer.byteLength,
      error
    });

    warnings.push(buildOpenAiReaderWarning(error));
    return {
      text: "",
      warnings
    };
  }
}

function buildOpenAiReaderWarning(error: unknown) {
  if (!(error instanceof OpenAIRequestError)) {
    return "Falha na leitura visual via OpenAI. Mantido melhor texto disponivel localmente.";
  }

  if (error.code === "OPENAI_TIMEOUT") {
    return "Leitura visual via OpenAI excedeu o tempo limite. Mantido melhor texto local.";
  }

  if (error.code === "OPENAI_RATE_LIMIT") {
    return "Leitura visual via OpenAI indisponivel por limite de requisicoes (429).";
  }

  if (error.code === "OPENAI_HTTP_ERROR") {
    if (error.status === 401 || error.status === 403) {
      return "Leitura visual via OpenAI bloqueada por credenciais/permissoes. Revise OPENAI_API_KEY.";
    }

    if (error.status === 429) {
      return "Leitura visual via OpenAI indisponivel por limite de requisicoes (429).";
    }
  }

  return "Leitura visual via OpenAI indisponivel nesta tentativa. Mantido melhor texto local.";
}

function stripMarkdownCodeFence(value: string) {
  const trimmed = value.trim();

  if (!trimmed.startsWith("```")) {
    return value;
  }

  return trimmed.replace(/^```[a-zA-Z0-9_-]*\s*/u, "").replace(/```$/u, "").trim();
}

async function extractTextWithPdfJs(buffer: Buffer) {
  const { getDocument, GlobalWorkerOptions } = await import("pdfjs-dist/legacy/build/pdf.mjs");

  if (!pdfJsWorkerConfigured) {
    const workerPath = localRequire.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs");
    GlobalWorkerOptions.workerSrc = pathToFileURL(workerPath).toString();
    pdfJsWorkerConfigured = true;
  }

  const loadingTask = getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    isEvalSupported: false
  });
  const document = await loadingTask.promise;
  const pages: string[] = [];

  try {
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const textContent = await page.getTextContent();
      const pageLines: string[] = [];
      let currentLine = "";

      for (const item of textContent.items) {
        const chunk = "str" in item ? String(item.str ?? "") : "";
        if (!chunk) {
          continue;
        }

        currentLine = `${currentLine}${chunk}`.trimEnd();
        if ("hasEOL" in item && item.hasEOL) {
          if (currentLine.trim()) {
            pageLines.push(currentLine.trim());
          }
          currentLine = "";
        } else {
          currentLine = `${currentLine} `;
        }
      }

      if (currentLine.trim()) {
        pageLines.push(currentLine.trim());
      }

      const normalizedPage = normalizeExtractedPdfText(pageLines.join("\n"));
      if (normalizedPage) {
        pages.push(normalizedPage);
      }

      page.cleanup();
    }
  } finally {
    await document.destroy();
  }

  return normalizeExtractedPdfText(pages.join("\n\n"));
}

function pickBestExtractedText(...candidates: string[]) {
  let bestText = "";
  let bestScore = -1;

  for (const candidate of candidates) {
    const normalized = normalizeExtractedPdfText(candidate);
    const score = scoreExtractedText(normalized);
    if (score > bestScore) {
      bestScore = score;
      bestText = normalized;
    }
  }

  return bestText;
}

function scoreExtractedText(text: string) {
  if (!text) {
    return 0;
  }

  const alphanumericCharacters = text.replace(/[^a-z0-9]+/gi, "").length;
  const meaningfulTokens = text.split(/[^a-z0-9]+/gi).filter((token) => token.length >= 3).length;
  const replacementCharacters = (text.match(/\uFFFD/g) ?? []).length;
  const replacementPenalty = replacementCharacters * 25;

  return alphanumericCharacters + meaningfulTokens * 8 - replacementPenalty;
}

function mergeExtractedTexts(...candidates: string[]) {
  const mergedLines: string[] = [];
  const seen = new Set<string>();

  for (const candidate of candidates) {
    const normalized = normalizeExtractedPdfText(candidate);
    if (!normalized) {
      continue;
    }

    for (const rawLine of normalized.split("\n")) {
      const line = rawLine.trim();
      if (!line) {
        continue;
      }

      const dedupeKey = line.replace(/\s+/g, " ").toLowerCase();
      if (seen.has(dedupeKey)) {
        continue;
      }

      seen.add(dedupeKey);
      mergedLines.push(line);
    }
  }

  return normalizeExtractedPdfText(mergedLines.join("\n"));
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
    alphanumericCharacters >= serverEnv.OCR_TRIGGER_MIN_CHARACTERS || meaningfulTokens >= 8
  );
}




