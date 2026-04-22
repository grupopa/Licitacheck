import { execFile } from "child_process";
import { randomUUID } from "crypto";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { promisify } from "util";

import { normalizePdfText } from "./page-builder";
import { countChars } from "./quality";
import { withTempPdfFile } from "./temp-file";
import type { PdfTextExtractionResult, PdfTextPage } from "./types";

const execFileAsync = promisify(execFile);

function splitPopplerPages(text: string): PdfTextPage[] {
  const rawPages = text.split(/\f/g);

  while (rawPages.length > 1 && rawPages[rawPages.length - 1]?.trim() === "") {
    rawPages.pop();
  }

  const pages = rawPages.length > 0 ? rawPages : [text];

  return pages.map((pageText, index) => {
    const text = normalizePdfText(pageText);

    return {
      pageNumber: index + 1,
      text,
      charCount: countChars(text)
    };
  });
}

export async function extractWithPoppler(buffer: Buffer): Promise<PdfTextExtractionResult> {
  const outputDir = await fs.mkdtemp(path.join(os.tmpdir(), "licitacheck-poppler-"));
  const outputPath = path.join(outputDir, `${randomUUID()}.txt`);

  try {
    return await withTempPdfFile(buffer, async (filePath) => {
      await execFileAsync("pdftotext", ["-layout", "-enc", "UTF-8", filePath, outputPath], {
        windowsHide: true,
        timeout: 30000,
        maxBuffer: 1024 * 1024
      });
      const text = await fs.readFile(outputPath, "utf8");
      const pages = splitPopplerPages(text);

      return {
        pages,
        totalChars: pages.reduce((total, page) => total + page.charCount, 0),
        method: "poppler"
      };
    });
  } finally {
    await fs.rm(outputDir, {
      recursive: true,
      force: true
    });
  }
}
