import type { PdfOcrPageResult, PdfPageDiagnostic, PdfTextPage, PdfTextQualityReport } from "./types";

export function countChars(text: string) {
  return text.replace(/\s+/g, "").length;
}

export function detectTextQuality(pages: PdfTextPage[]): PdfTextQualityReport {
  const totalChars = pages.reduce((total, page) => total + page.charCount, 0);
  const emptyPages = pages.filter((page) => page.charCount === 0).length;
  const avgChars = pages.length > 0 ? totalChars / pages.length : 0;
  const quality = avgChars > 500 ? "good" : avgChars >= 200 ? "medium" : "bad";

  return {
    quality,
    avgChars,
    emptyPages,
    totalChars
  };
}

export function hasTooManyEmptyPages(pages: PdfTextPage[]) {
  if (pages.length === 0) {
    return true;
  }

  const emptyPages = pages.filter((page) => page.charCount === 0).length;

  return emptyPages >= Math.max(2, Math.ceil(pages.length * 0.3));
}

export function findProblematicPages(pages: PdfTextPage[]) {
  return pages
    .filter((page) => page.charCount === 0 || page.charCount < 200 || looksMostlyGarbage(page.text))
    .map((page) => page.pageNumber);
}

export function looksMostlyGarbage(text: string) {
  const trimmed = text.trim();

  if (!trimmed) {
    return true;
  }

  const letters = trimmed.match(/[A-Za-zÀ-ÿ]/g)?.length ?? 0;
  const replacement = trimmed.match(/[\uFFFD�□■▪]/g)?.length ?? 0;
  const words = trimmed.match(/[A-Za-zÀ-ÿ]{2,}/g)?.length ?? 0;
  const visible = trimmed.replace(/\s/g, "").length;

  if (visible === 0) {
    return true;
  }

  return words < 8 || letters / visible < 0.35 || replacement / visible > 0.03;
}

export function hasMeaningfulPageText(text: string) {
  return countChars(text) >= 200 && !looksMostlyGarbage(text);
}

export function buildPageDiagnostics(input: {
  nativePages: PdfTextPage[];
  finalPages: PdfTextPage[];
  ocrPages: PdfOcrPageResult[];
}): PdfPageDiagnostic[] {
  const ocrByPage = new Map(input.ocrPages.map((page) => [page.pageNumber, page]));
  const nativeByPage = new Map(input.nativePages.map((page) => [page.pageNumber, page]));

  return input.finalPages.map((page) => {
    const native = nativeByPage.get(page.pageNumber);
    const ocr = ocrByPage.get(page.pageNumber);
    const nativeTextLength = native?.text.length ?? 0;
    const normalizedTextLength = page.text.length;
    const hasMeaningfulText = hasMeaningfulPageText(page.text);
    const likelyScanned = (native?.charCount ?? 0) < 50 && Boolean(ocr);
    const warnings: string[] = [];

    if (!native || native.charCount === 0) {
      warnings.push("native_text_empty");
    } else if (native.charCount < 200) {
      warnings.push("native_text_short");
    }

    if (native && looksMostlyGarbage(native.text)) {
      warnings.push("native_text_garbage");
    }

    if (ocr?.orientationDegrees) {
      warnings.push(`ocr_orientation_corrected_${ocr.orientationDegrees}`);
    }

    if (!hasMeaningfulText) {
      warnings.push("page_text_low_quality");
    }

    return {
      pageNumber: page.pageNumber,
      nativeTextLength,
      normalizedTextLength,
      hasMeaningfulText,
      likelyScanned,
      usedOCR: Boolean(ocr),
      extractionStatus: hasMeaningfulText ? (ocr ? "ocr" : "native") : "failed",
      warnings
    };
  });
}
