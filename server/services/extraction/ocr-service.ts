import { mkdir } from "node:fs/promises";
import { execFile } from "child_process";
import path from "node:path";
import { promises as fs } from "fs";
import os from "os";
import { randomUUID } from "crypto";
import { promisify } from "util";

import Tesseract from "tesseract.js";

import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/infra/logging/logger";
import { withTempPdfFile } from "@/server/services/pdf-text/temp-file";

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
const execFileAsync = promisify(execFile);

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
  const warnings: string[] = [];
  const requestedScale =
    typeof options.renderScale === "number" && Number.isFinite(options.renderScale)
      ? options.renderScale
      : serverEnv.OCR_RENDER_SCALE;
  const renderScale = Math.min(4, Math.max(1, requestedScale));
  const dpi = Math.max(72, Math.round(72 * renderScale));
  const requestedMaxPages =
    typeof options.maxPages === "number" && Number.isFinite(options.maxPages)
      ? Math.max(0, Math.floor(options.maxPages))
      : serverEnv.OCR_MAX_PAGES_PER_DOCUMENT;
  const renderedPages: RenderedPdfPage[] = [];

  await withTempPdfFile(buffer, async (filePath) => {
    const outputDir = await fs.mkdtemp(path.join(os.tmpdir(), "licitacheck-ocr-render-"));
    const outputBase = path.join(outputDir, randomUUID());

    try {
      const args = ["-r", String(dpi)];

      if (requestedMaxPages > 0) {
        args.push("-l", String(requestedMaxPages));
      }

      args.push(filePath, outputBase);

      await execFileAsync("pdftoppm", args, {
        windowsHide: true,
        timeout: 60000,
        maxBuffer: 1024 * 1024
      });

      const files = (await fs.readdir(outputDir))
        .filter((entry) => entry.startsWith(path.basename(outputBase)) && entry.endsWith(".ppm"))
        .sort((left, right) => left.localeCompare(right, undefined, { numeric: true }));

      for (const file of files) {
        const match = file.match(/-(\d+)\.ppm$/);
        const pageNumber = match ? Number(match[1]) : renderedPages.length + 1;
        renderedPages.push({
          pageNumber,
          imageBuffer: await fs.readFile(path.join(outputDir, file))
        });
      }
    } finally {
      await fs.rm(outputDir, {
        recursive: true,
        force: true
      });
    }
  });

  if (requestedMaxPages > 0 && renderedPages.length >= requestedMaxPages) {
    warnings.push(
      `OCR executado nas primeiras ${renderedPages.length} páginas renderizadas. Ajuste OCR_MAX_PAGES_PER_DOCUMENT para ampliar o limite.`
    );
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

