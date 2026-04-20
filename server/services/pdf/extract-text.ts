import { logger } from "@/server/logging/logger";
import { validateTextQuality } from "@/server/services/parser/validate-text";
import type {
  TextDocumentBlock,
  TextDocumentPage,
  TextDocumentStructure
} from "@/server/services/parser/types";

const pdfLogger = logger.child({
  scope: "pdf-parse-text-extractor"
});

export function normalizePdfText(text: string) {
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

function splitLines(text: string) {
  return normalizePdfText(text).split("\n").map((line) => line.trim()).filter(Boolean);
}

const SECTION_TITLE_PATTERN =
  /^(?:\d+(?:\.\d+)*\s*[-.)]?\s*)?(OBJETO|VALOR|SESS[AÃ]O|ABERTURA|PROPOSTAS?|HABILITA[CÇ][AÃ]O|JULGAMENTO|PRAZOS?|CONDI[CÇ][OÕ]ES|ANEXO|EDITAL|PROCESSO)\b/i;

function isMostlyUppercase(line: string) {
  const letters = line.replace(/[^A-Za-zÀ-ÿ]/g, "");

  if (letters.length < 5) {
    return false;
  }

  const uppercase = letters.replace(/[^A-ZÀ-Ý]/g, "").length;
  return uppercase / letters.length >= 0.76;
}

export function detectTextBlocks(lines: string[]): TextDocumentBlock[] {
  const blocks: TextDocumentBlock[] = [];
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length === 0) {
      return;
    }

    blocks.push({
      type: "paragraph",
      text: paragraph.join(" ").replace(/\s+/g, " ").trim()
    });
    paragraph = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();

    if (!trimmed) {
      flushParagraph();
      continue;
    }

    const looksLikeTitle = trimmed.length <= 120 && isMostlyUppercase(trimmed);
    const looksLikeSection = trimmed.length <= 160 && SECTION_TITLE_PATTERN.test(trimmed);

    if (looksLikeTitle || looksLikeSection) {
      flushParagraph();
      blocks.push({
        type: looksLikeSection ? "section" : "title",
        text: trimmed
      });
      continue;
    }

    paragraph.push(trimmed);

    if (/[.;:]$/.test(trimmed) || paragraph.join(" ").length >= 420) {
      flushParagraph();
    }
  }

  flushParagraph();
  return blocks;
}

function pageFromText(pageNumber: number, text: string): TextDocumentPage {
  const normalized = normalizePdfText(text);
  const lines = splitLines(normalized);

  return {
    pageNumber,
    text: normalized,
    lines,
    blocks: detectTextBlocks(lines)
  };
}

function splitPagesFromJoinedText(text: string) {
  const byPdfMarker = text
    .split(/\n\[\[LICITACHECK_PAGE\s+\d+\s+OF\s+\d+\]\]\n/g)
    .map((page) => page.trim())
    .filter(Boolean);

  if (byPdfMarker.length > 1) {
    return byPdfMarker;
  }

  const byFormFeed = text.split(/\f+/g).map((page) => page.trim()).filter(Boolean);

  if (byFormFeed.length > 1) {
    return byFormFeed;
  }

  return text
    .split(/\n\s*\n\s*\n\s*(?=(?:P[áa]gina\s+\d+|PREFEITURA|MUNIC[IÍ]PIO|EDITAL|PROCESSO)\b)/gi)
    .map((page) => page.trim())
    .filter(Boolean);
}

export async function extractTextFromPDF(input: {
  documentId: string;
  buffer: Buffer;
  fileSizeBytes?: number;
}): Promise<TextDocumentStructure> {
  const startedAt = Date.now();
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: input.buffer });

  try {
    const result = await parser.getText({
      pageJoiner: "\n[[LICITACHECK_PAGE page_number OF total_number]]\n"
    });
    const rawText = result.text ?? "";
    const normalizedText = normalizePdfText(rawText);
    const fallbackPageTexts = splitPagesFromJoinedText(rawText);
    const pageCount = result.total || result.pages.length || fallbackPageTexts.length || 1;
    const pages =
      result.pages.length > 0
        ? result.pages.map((page) => pageFromText(page.num, page.text))
        : fallbackPageTexts.length > 0
          ? fallbackPageTexts.map((pageText, index) => pageFromText(index + 1, pageText))
          : [pageFromText(1, normalizedText)];
    const quality = validateTextQuality({
      text: normalizedText,
      pageCount,
      fileSizeBytes: input.fileSizeBytes ?? input.buffer.byteLength
    });

    pdfLogger.info("PDF text extracted with pdf-parse.", {
      documentId: input.documentId,
      pageCount,
      textLength: normalizedText.length,
      textQuality: quality.textQuality,
      requiresOcr: quality.requiresOcr,
      durationMs: Date.now() - startedAt
    });

    return {
      provider: "pdf-parse-text",
      providerRequestId: null,
      rawText,
      fullText: normalizedText,
      normalizedText,
      pages,
      quality,
      readingOrder: pages.flatMap((page) => page.lines)
    };
  } finally {
    await parser.destroy();
  }
}
