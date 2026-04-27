import type { PdfTextPage } from "@/server/services/pdf-text/types";

const ligatures: Record<string, string> = {
  "\uFB00": "ff",
  "\uFB01": "fi",
  "\uFB02": "fl",
  "\uFB03": "ffi",
  "\uFB04": "ffl",
  "\uFB05": "st",
  "\uFB06": "st"
};

export type PageNormalizationResult = {
  rawText: string;
  normalizedText: string;
  cleanText: string;
  removedRepeatedLines: string[];
  qualityNotes: string[];
};

function replaceLigatures(text: string) {
  return text.replace(/[\uFB00-\uFB06]/g, (match) => ligatures[match] ?? match);
}

function repairBrokenHyphenLines(text: string) {
  return text.replace(
    /([A-Za-zÀ-ÿ]{3,})-\n([a-zà-ÿ]{2,})/g,
    (_match, before: string, after: string) => `${before}${after}`
  );
}

function normalizeEditalTokens(text: string) {
  return text
    .replace(/\bn\s*[°.º]\s*/gi, "nº ")
    .replace(/\bn[uú]mero\b/gi, "nº")
    .replace(/\b(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{2,4})\b/g, "$1/$2/$3")
    .replace(/\b(\d{1,2})\s*h\s*(\d{2})(?:\s*min)?\b/gi, "$1:$2")
    .replace(/\b(\d{1,2})h(\d{2})(?:min)?\b/gi, "$1:$2")
    .replace(/\b(\d{1,2})\s*h\b/gi, "$1:00")
    .replace(/\b(\d{1,2})\s*:\s*(\d{2})\b/g, "$1:$2");
}

export function normalizeDocumentText(text: string) {
  return normalizeEditalTokens(repairBrokenHyphenLines(replaceLigatures(text.normalize("NFKC"))))
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, " ")
    .replace(/[ \f\v]+/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function lineKey(line: string) {
  return line.replace(/\s+/g, " ").trim().toLowerCase();
}

function findRepeatedLines(pages: PdfTextPage[]) {
  const occurrences = new Map<string, { line: string; pages: Set<number> }>();

  for (const page of pages) {
    const lines = normalizeDocumentText(page.text)
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length >= 6 && line.length <= 140);
    const candidates = [...lines.slice(0, 4), ...lines.slice(-4)];

    for (const line of candidates) {
      const key = lineKey(line);
      if (!key || /^\d+$/.test(key)) {
        continue;
      }
      const current = occurrences.get(key) ?? { line, pages: new Set<number>() };
      current.pages.add(page.pageNumber);
      occurrences.set(key, current);
    }
  }

  const threshold = Math.max(3, Math.ceil(pages.length * 0.5));
  return [...occurrences.values()]
    .filter((entry) => entry.pages.size >= threshold)
    .map((entry) => entry.line);
}

export function normalizeExtractedPages(pages: PdfTextPage[]) {
  const repeatedLines = findRepeatedLines(pages);
  const repeatedKeys = new Set(repeatedLines.map(lineKey));
  const qualityNotes =
    repeatedLines.length > 0
      ? [`Possiveis cabecalhos/rodapes repetidos detectados: ${repeatedLines.length}.`]
      : [];

  const normalizedPages = pages.map((page): PageNormalizationResult & { pageNumber: number } => {
    const normalizedText = normalizeDocumentText(page.text);
    const cleanLines = normalizedText
      .split("\n")
      .filter((line) => !repeatedKeys.has(lineKey(line)));
    const candidateCleanText = cleanLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
    const cleanText =
      candidateCleanText.length >= normalizedText.length * 0.5
        ? candidateCleanText
        : normalizedText;
    const pageQualityNotes =
      cleanText === normalizedText && repeatedLines.length > 0
        ? [...qualityNotes, "Cabecalho/rodape repetido marcado, mas texto preservado para evitar perda de conteudo."]
        : qualityNotes;

    return {
      pageNumber: page.pageNumber,
      rawText: page.text,
      normalizedText,
      cleanText,
      removedRepeatedLines: repeatedLines,
      qualityNotes: pageQualityNotes
    };
  });

  return {
    pages: normalizedPages,
    removedRepeatedLines: repeatedLines,
    qualityNotes
  };
}
