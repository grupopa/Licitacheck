import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

import Tesseract from "tesseract.js";

import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/logging/logger";

export type OcrPdfResult = {
  text: string;
  pagesProcessed: number;
  averageConfidence: number | null;
  warnings: string[];
  engine: "tesseract";
};

export type OcrExtractOptions = {
  renderScale?: number;
  maxPages?: number;
};

export interface PdfOcrService {
  extractTextFromPdf(buffer: Buffer, options?: OcrExtractOptions): Promise<OcrPdfResult>;
}

export type RenderedPdfPage = {
  pageNumber: number;
  imageBuffer: Buffer;
};

export type RenderedPdfPagesResult = {
  pages: RenderedPdfPage[];
  warnings: string[];
  renderScale: number;
};

const ocrLogger = logger.child({
  scope: "ocr-service",
  engine: "tesseract"
});
const require = createRequire(import.meta.url);
let pdfWorkerConfigured = false;

class TesseractPdfOcrService implements PdfOcrService {
  private workerPromise: Promise<Tesseract.Worker> | null = null;

  async extractTextFromPdf(
    buffer: Buffer,
    options: OcrExtractOptions = {}
  ): Promise<OcrPdfResult> {
    const rendered = await renderPdfPages(buffer, options);
    const worker = await this.getWorker();
    const pageTexts: string[] = [];
    const confidences: number[] = [];
    const warnings = [...rendered.warnings];

    await worker.setParameters({
      preserve_interword_spaces: "1",
      user_defined_dpi: String(Math.round(72 * rendered.renderScale))
    });

    for (const page of rendered.pages) {
      const result = await worker.recognize(page.imageBuffer, {
        rotateAuto: true
      });
      const normalizedText = normalizeOcrText(result.data.text);

      if (normalizedText) {
        pageTexts.push(normalizedText);
      }

      confidences.push(result.data.confidence);
      ocrLogger.info("OCR page processed.", {
        pageNumber: page.pageNumber,
        textLength: normalizedText.length,
        confidence: result.data.confidence
      });
    }

    return {
      text: pageTexts.join("\n\n"),
      pagesProcessed: rendered.pages.length,
      averageConfidence:
        confidences.length > 0
          ? Number(
              (
                confidences.reduce((total, confidence) => total + confidence, 0) /
                confidences.length
              ).toFixed(2)
            )
          : null,
      warnings,
      engine: "tesseract"
    };
  }

  private async getWorker() {
    if (!this.workerPromise) {
      this.workerPromise = this.createWorker();
    }

    return this.workerPromise;
  }

  private async createWorker() {
    const cachePath = await ensureOcrCacheDir();
    const workerOptions: Partial<Tesseract.WorkerOptions> = {
      cachePath,
      langPath: serverEnv.ocrLangPath,
      errorHandler: (error) => {
        ocrLogger.warn("OCR worker error.", {
          error
        });
      }
    };

    if (serverEnv.LOG_LEVEL === "debug") {
      workerOptions.logger = (message) => {
        ocrLogger.debug("OCR worker progress.", message);
      };
    }

    ocrLogger.info("Initializing OCR worker.", {
      languages: serverEnv.OCR_LANGUAGES,
      cachePath
    });

    return Tesseract.createWorker(
      serverEnv.OCR_LANGUAGES,
      Tesseract.OEM.DEFAULT,
      workerOptions
    );
  }
}

export const ocrService: PdfOcrService = new TesseractPdfOcrService();

export async function renderPdfPages(
  buffer: Buffer,
  options: OcrExtractOptions = {}
): Promise<RenderedPdfPagesResult> {
  const [{ getDocument, GlobalWorkerOptions }, { createCanvas }] = await Promise.all([
    import("pdfjs-dist/legacy/build/pdf.mjs"),
    import("@napi-rs/canvas")
  ]);
  const warnings: string[] = [];

  if (!pdfWorkerConfigured) {
    const workerPath = require.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs");
    GlobalWorkerOptions.workerSrc = pathToFileURL(workerPath).toString();
    pdfWorkerConfigured = true;
  }

  const loadingTask = getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    isEvalSupported: false
  });

  const document = await loadingTask.promise;
  const totalPages = document.numPages;
  const requestedMaxPages =
    typeof options.maxPages === "number" && Number.isFinite(options.maxPages)
      ? Math.max(0, Math.floor(options.maxPages))
      : serverEnv.OCR_MAX_PAGES_PER_DOCUMENT;
  const maxPages = requestedMaxPages > 0 ? Math.min(totalPages, requestedMaxPages) : totalPages;

  const requestedScale =
    typeof options.renderScale === "number" && Number.isFinite(options.renderScale)
      ? options.renderScale
      : serverEnv.OCR_RENDER_SCALE;
  const renderScale = Math.min(4, Math.max(1, requestedScale));

  const renderedPages: RenderedPdfPage[] = [];

  if (maxPages < totalPages) {
    warnings.push(
      `OCR executado nas primeiras ${maxPages} páginas de ${totalPages}. Ajuste OCR_MAX_PAGES_PER_DOCUMENT para ampliar o limite.`
    );
  }

  try {
    for (let pageNumber = 1; pageNumber <= maxPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const viewport = page.getViewport({
        scale: renderScale
      });
      const canvas = createCanvas(
        Math.max(1, Math.ceil(viewport.width)),
        Math.max(1, Math.ceil(viewport.height))
      );
      const context = canvas.getContext("2d");

      await page
        .render({
          canvas: canvas as unknown as HTMLCanvasElement,
          canvasContext: context as unknown as CanvasRenderingContext2D,
          viewport
        })
        .promise;

      renderedPages.push({
        pageNumber,
        imageBuffer: canvas.toBuffer("image/png")
      });

      page.cleanup();
    }
  } finally {
    await document.destroy();
  }

  return {
    pages: renderedPages,
    warnings,
    renderScale
  };
}

async function ensureOcrCacheDir() {
  const cacheDir = path.resolve(process.cwd(), serverEnv.ocrCacheRoot);
  await mkdir(cacheDir, {
    recursive: true
  });

  return cacheDir;
}

function normalizeOcrText(text: string) {
  return text
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line, index, lines) => line.length > 0 || lines[index - 1] !== "")
    .join("\n")
    .trim();
}

