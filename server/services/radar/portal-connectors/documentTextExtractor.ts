/**
 * Document Text Extractor — extracts text from downloaded tender documents.
 *
 * Supports: PDF, DOCX, DOC (via textract-like approach), TXT, HTML.
 * Uses existing project dependencies (pdfjs-dist, mammoth).
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import type { DownloadedDocument } from "./types";
import { createConnectorLogger } from "./logger";

const log = createConnectorLogger("extractor");

const MAX_TEXT_LENGTH = 500_000; // 500KB of text max

export async function extractTextFromDocument(doc: DownloadedDocument): Promise<string | null> {
  if (!doc.localPath) {
    log.warn("no local path for document", { filename: doc.filename });
    return null;
  }

  const ext = path.extname(doc.filename).toLowerCase();

  try {
    switch (ext) {
      case ".pdf":
        return await extractFromPdf(doc.localPath);
      case ".docx":
        return await extractFromDocx(doc.localPath);
      case ".doc":
        return await extractFromDoc(doc.localPath);
      case ".txt":
        return await extractFromTxt(doc.localPath);
      case ".html":
      case ".htm":
        return await extractFromHtml(doc.localPath);
      default:
        log.info("unsupported format for text extraction", { ext, filename: doc.filename });
        return null;
    }
  } catch (err) {
    log.error("text extraction failed", { filename: doc.filename, ext, error: String(err) });
    return null;
  }
}

// ---------------------------------------------------------------------------
// PDF extraction using pdfjs-dist
// ---------------------------------------------------------------------------

async function extractFromPdf(filePath: string): Promise<string | null> {
  try {
    const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");

    const data = await readFile(filePath);
    const loadingTask = pdfjsLib.getDocument({ data });
    const pdfDoc = await loadingTask.promise;

    const textParts: string[] = [];
    const numPages = pdfDoc.numPages;

    for (let i = 1; i <= numPages; i++) {
      const page = await pdfDoc.getPage(i);
      const textContent = await page.getTextContent();
      const pageText = textContent.items
        .map((item: { str?: string }) => item.str || "")
        .join(" ");
      textParts.push(pageText);

      // Stop if we've accumulated enough text
      if (textParts.join(" ").length > MAX_TEXT_LENGTH) break;
    }

    const fullText = textParts.join("\n").trim();

    if (!fullText) {
      log.info("PDF appears to be image-based (no extractable text)", { filePath });
      return null;
    }

    return fullText.slice(0, MAX_TEXT_LENGTH);
  } catch (err) {
    log.error("PDF extraction error", { filePath, error: String(err) });
    return null;
  }
}

// ---------------------------------------------------------------------------
// DOCX extraction using mammoth
// ---------------------------------------------------------------------------

async function extractFromDocx(filePath: string): Promise<string | null> {
  try {
    const mammoth = await import("mammoth");
    const buffer = await readFile(filePath);
    const result = await mammoth.extractRawText({ buffer });
    return result.value.slice(0, MAX_TEXT_LENGTH) || null;
  } catch (err) {
    log.error("DOCX extraction error", { filePath, error: String(err) });
    return null;
  }
}

// ---------------------------------------------------------------------------
// DOC extraction (basic — try mammoth, fallback to raw text scan)
// ---------------------------------------------------------------------------

async function extractFromDoc(filePath: string): Promise<string | null> {
  // mammoth can sometimes handle .doc files
  try {
    const mammoth = await import("mammoth");
    const buffer = await readFile(filePath);
    const result = await mammoth.extractRawText({ buffer });
    if (result.value.trim()) {
      return result.value.slice(0, MAX_TEXT_LENGTH);
    }
  } catch {
    // mammoth doesn't support this .doc format
  }

  // Fallback: extract readable ASCII/UTF-8 strings from binary
  try {
    const buffer = await readFile(filePath);
    const text = buffer
      .toString("latin1")
      .replace(/[^\x20-\x7E\xC0-\xFF\n\r\t]/g, " ")
      .replace(/\s{3,}/g, " ")
      .trim();

    if (text.length > 50) {
      return text.slice(0, MAX_TEXT_LENGTH);
    }
  } catch {
    // Ignore
  }

  log.info("DOC extraction not possible", { filePath });
  return null;
}

// ---------------------------------------------------------------------------
// TXT extraction
// ---------------------------------------------------------------------------

async function extractFromTxt(filePath: string): Promise<string | null> {
  const content = await readFile(filePath, "utf-8");
  return content.slice(0, MAX_TEXT_LENGTH) || null;
}

// ---------------------------------------------------------------------------
// HTML extraction
// ---------------------------------------------------------------------------

async function extractFromHtml(filePath: string): Promise<string | null> {
  const content = await readFile(filePath, "utf-8");
  // Strip HTML tags
  const text = content
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();

  return text.slice(0, MAX_TEXT_LENGTH) || null;
}

// ---------------------------------------------------------------------------
// Batch extraction
// ---------------------------------------------------------------------------

export async function extractTextFromDocuments(
  docs: DownloadedDocument[]
): Promise<Map<string, string>> {
  const results = new Map<string, string>();

  for (const doc of docs) {
    const text = await extractTextFromDocument(doc);
    if (text) {
      results.set(doc.filename, text);
    }
  }

  return results;
}
