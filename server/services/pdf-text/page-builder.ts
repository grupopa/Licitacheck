import type {
  TextDocumentBlock,
  TextDocumentPage,
  TextDocumentStructure,
  TextQualityReport
} from "@/server/services/parser/types";

import type {
  PdfTextExtractionResult,
  PdfTextPage,
  PdfTextQualityReport
} from "./types";

const SECTION_TITLE_PATTERN =
  /^(?:\d+(?:\.\d+)*\s*[-.)]?\s*)?(OBJETO|DO OBJETO|TERMO DE REFER[EÊ]NCIA|VALOR|SESS[AÃ]O|SESS[AÃ]O P[UÚ]BLICA|RECEBIMENTO DAS PROPOSTAS|ABERTURA|PROPOSTAS?|HABILITA[CÇ][AÃ]O|QUALIFICA[CÇ][AÃ]O T[EÉ]CNICA|JULGAMENTO|PRAZOS?|PRAZO|ENTREGA|IMPUGNA[CÇ][AÃ]O|ESCLARECIMENTOS|CONDI[CÇ][OÕ]ES|ANEXO|EDITAL|PROCESSO)\b/i;

export function normalizePdfText(text: string) {
  return text
    .normalize("NFKC")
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

export function toDocumentPage(page: PdfTextPage): TextDocumentPage {
  const text = normalizePdfText(page.text);
  const lines = splitLines(text);

  return {
    pageNumber: page.pageNumber,
    text,
    lines,
    blocks: detectTextBlocks(lines)
  };
}

export function buildTextDocumentStructure(input: {
  extraction: PdfTextExtractionResult;
  quality: PdfTextQualityReport;
}): TextDocumentStructure {
  const pages = input.extraction.pages.map(toDocumentPage);
  const normalizedText = normalizePdfText(pages.map((page) => page.text).join("\n\n"));
  const quality: TextQualityReport = {
    textQuality:
      input.quality.quality === "good"
        ? "HIGH"
        : input.quality.quality === "medium"
          ? "MEDIUM"
          : "LOW",
    requiresOcr: input.quality.quality === "bad" || input.quality.emptyPages > 0,
    characterDensity: input.quality.avgChars,
    readableWordPercentage: normalizedText.trim() ? 1 : 0,
    brokenEncodingPercentage: 0,
    textLength: normalizedText.length,
    pageCount: pages.length,
    warnings:
      input.quality.quality === "bad"
        ? ["Texto bruto extraido com qualidade ruim."]
        : input.quality.emptyPages > 0
          ? ["Uma ou mais paginas nao retornaram texto nativo."]
          : []
  };

  return {
    provider: input.extraction.method,
    providerRequestId: null,
    rawText: pages.map((page) => page.text).join("\n\n"),
    fullText: normalizedText,
    normalizedText,
    pages,
    quality,
    readingOrder: pages.flatMap((page) => page.lines)
  };
}
