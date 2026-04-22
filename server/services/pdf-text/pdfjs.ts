import { normalizePdfText } from "./page-builder";
import { getServerPdfJs } from "./pdfjs-server";
import { countChars } from "./quality";
import type { PdfTextExtractionResult, PdfTextPage } from "./types";

type TextToken = {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  hasEOL: boolean;
};

function lineBucket(token: TextToken) {
  return Math.round(token.y / Math.max(2, token.height * 0.45));
}

function joinLineTokens(tokens: TextToken[]) {
  const sorted = [...tokens].sort((a, b) => a.x - b.x);
  let line = "";
  let previous: TextToken | null = null;

  for (const token of sorted) {
    const value = token.text.normalize("NFKC");

    if (!value) {
      continue;
    }

    if (previous) {
      const gap = token.x - (previous.x + previous.width);
      const shouldInsertSpace =
        gap > Math.max(1.5, previous.height * 0.16) &&
        !/\s$/.test(line) &&
        !/^\s/.test(value);

      if (shouldInsertSpace) {
        line += " ";
      }
    }

    line += value;
    previous = token;
  }

  return line.replace(/[ \t]+/g, " ").trim();
}

function buildReadingOrderText(tokens: TextToken[]) {
  const lines = new Map<number, TextToken[]>();

  for (const token of tokens) {
    const bucket = lineBucket(token);
    lines.set(bucket, [...(lines.get(bucket) ?? []), token]);
  }

  return [...lines.values()]
    .sort((a, b) => {
      const ay = a.reduce((sum, token) => sum + token.y, 0) / a.length;
      const by = b.reduce((sum, token) => sum + token.y, 0) / b.length;
      return by - ay;
    })
    .map(joinLineTokens)
    .filter(Boolean)
    .join("\n");
}

export async function extractWithPdfJs(buffer: Buffer): Promise<PdfTextExtractionResult> {
  const pdfjs = await getServerPdfJs();
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    disableWorker: true,
    useSystemFonts: true,
    isEvalSupported: false
  });
  const pdf = await loadingTask.promise;

  try {
    const pages: PdfTextPage[] = [];

    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent({
        includeMarkedContent: false,
        disableNormalization: false
      });
      const tokens = content.items
        .map((item) => {
          const transform = item.transform ?? [1, 0, 0, 1, 0, 0];
          const text = (item.str ?? "").normalize("NFKC");

          return {
            text,
            x: transform[4] ?? 0,
            y: transform[5] ?? 0,
            width: item.width ?? Math.max(text.length * 4, 0),
            height: item.height ?? (Math.abs(transform[3] ?? 10) || 10),
            hasEOL: Boolean(item.hasEOL)
          };
        })
        .filter((token) => token.text.trim().length > 0);
      const text = normalizePdfText(buildReadingOrderText(tokens));

      pages.push({
        pageNumber,
        text,
        charCount: countChars(text)
      });

      page.cleanup?.();
    }

    return {
      pages,
      totalChars: pages.reduce((total, page) => total + page.charCount, 0),
      method: "pdfjs"
    };
  } finally {
    await pdf.destroy?.();
  }
}
