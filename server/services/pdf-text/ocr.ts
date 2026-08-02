import { execFile } from "child_process";
import { randomUUID } from "crypto";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { promisify } from "util";

import { logger } from "@/server/infra/logging/logger";

import { normalizePdfText } from "./page-builder";
import { countChars } from "./quality";
import type { PdfOcrPageResult } from "./types";
import { withTempPdfFile } from "./temp-file";

const ocrLogger = logger.child({ scope: "pdf-text-ocr" });
const execFileAsync = promisify(execFile);

async function renderPageToImage(buffer: Buffer, pageNumber: number, rotationDegrees: number) {
  const outputDir = await fs.mkdtemp(path.join(os.tmpdir(), "licitacheck-ocr-page-"));
  const outputBase = path.join(outputDir, randomUUID());

  try {
    return await withTempPdfFile(buffer, async (filePath) => {
      const args = ["-r", "200", "-f", String(pageNumber), "-l", String(pageNumber)];

      if (rotationDegrees !== 0) {
        args.push("-rot", String(rotationDegrees));
      }

      args.push(filePath, outputBase);

      await execFileAsync(
        "pdftoppm",
        args,
        {
          windowsHide: true,
          timeout: 30000,
          maxBuffer: 1024 * 1024
        }
      );

      const files = (await fs.readdir(outputDir))
        .filter((entry) => entry.startsWith(path.basename(outputBase)) && entry.endsWith(".ppm"))
        .sort((left, right) => left.localeCompare(right, undefined, { numeric: true }));

      const outputFile = files[0] ? path.join(outputDir, files[0]) : null;

      if (!outputFile) {
        throw new Error(`pdftoppm did not produce an OCR image for page ${pageNumber}.`);
      }

      const image = await fs.readFile(outputFile);

      return image;
    });
  } finally {
    await fs.rm(outputDir, {
      recursive: true,
      force: true
    });
  }
}

function readOrientationDegrees(detectResult: unknown) {
  if (!detectResult || typeof detectResult !== "object") {
    return null;
  }

  const data = "data" in detectResult ? (detectResult as { data?: unknown }).data : detectResult;

  if (!data || typeof data !== "object") {
    return null;
  }

  const degrees = (data as { orientation_degrees?: unknown }).orientation_degrees;

  return typeof degrees === "number" && Number.isFinite(degrees) ? degrees : null;
}

function readRecognizedText(result: unknown) {
  if (!result || typeof result !== "object") {
    return "";
  }

  const data = "data" in result ? (result as { data?: unknown }).data : result;

  if (!data || typeof data !== "object") {
    return "";
  }

  const text = (data as { text?: unknown }).text;

  return typeof text === "string" ? text : "";
}

function readRecognizedConfidence(result: unknown) {
  if (!result || typeof result !== "object") {
    return null;
  }

  const data = "data" in result ? (result as { data?: unknown }).data : result;

  if (!data || typeof data !== "object") {
    return null;
  }

  const confidence = (data as { confidence?: unknown }).confidence;

  return typeof confidence === "number" && Number.isFinite(confidence) ? confidence : null;
}

export async function runSelectiveOcr(input: {
  buffer: Buffer;
  pageNumbers: number[];
}): Promise<PdfOcrPageResult[]> {
  if (input.pageNumbers.length === 0) {
    return [];
  }

  const tesseract = await import("tesseract.js");
  const results: PdfOcrPageResult[] = [];

  for (const pageNumber of input.pageNumbers) {
    const initialImage = await renderPageToImage(input.buffer, pageNumber, 0);
    let orientationDegrees: number | null = null;

    try {
      const detection = await tesseract.detect(initialImage);
      orientationDegrees = readOrientationDegrees(detection);
    } catch (error) {
      ocrLogger.warn("Tesseract OSD failed; continuing OCR without rotation correction.", {
        pageNumber,
        error
      });
    }

    const image =
      orientationDegrees && orientationDegrees !== 0
        ? await renderPageToImage(input.buffer, pageNumber, 360 - orientationDegrees)
        : initialImage;
    const recognized = await tesseract.recognize(image, "por+eng", {
      rotateAuto: true
    } as never);
    const text = normalizePdfText(readRecognizedText(recognized));

    results.push({
      pageNumber,
      text,
      charCount: countChars(text),
      orientationDegrees,
      confidence: readRecognizedConfidence(recognized)
    });
  }

  return results;
}
