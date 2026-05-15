/**
 * Document Downloader — downloads tender documents (PDF, DOC, DOCX, ZIP).
 *
 * Features:
 * - Rate-limited downloads
 * - SHA-256 hash calculation
 * - Size tracking
 * - MIME type detection
 * - Safe file naming
 */

import { createHash } from "node:crypto";
import { mkdir, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import type { DownloadedDocument } from "./types";
import { tenderConfig } from "./config";
import { createConnectorLogger } from "./logger";

const log = createConnectorLogger("downloader");

const MAX_FILE_SIZE = 100 * 1024 * 1024; // 100MB
const ALLOWED_EXTENSIONS = new Set([
  ".pdf", ".doc", ".docx", ".xls", ".xlsx",
  ".zip", ".rar", ".7z", ".odt", ".ods",
  ".txt", ".html", ".htm", ".rtf"
]);

export async function downloadDocument(
  url: string,
  tenderFingerprint: string,
  sourceId: string
): Promise<DownloadedDocument | null> {
  const storageDir = path.resolve(tenderConfig.storageDir, "documents", tenderFingerprint);

  try {
    await mkdir(storageDir, { recursive: true });

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), tenderConfig.browserTimeoutMs);

    const response = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; LicitaCheck/1.0)",
        Accept: "*/*"
      },
      signal: controller.signal
    });
    clearTimeout(timeout);

    if (!response.ok) {
      log.warn("download failed", { url, status: response.status });
      return null;
    }

    // Check content length
    const contentLength = parseInt(response.headers.get("content-length") || "0", 10);
    if (contentLength > MAX_FILE_SIZE) {
      log.warn("file too large, skipping", { url, sizeBytes: contentLength });
      return null;
    }

    const buffer = Buffer.from(await response.arrayBuffer());

    // Determine filename
    const filename = resolveFilename(url, response.headers.get("content-disposition"));
    const ext = path.extname(filename).toLowerCase();

    if (ext && !ALLOWED_EXTENSIONS.has(ext)) {
      log.warn("unsupported file extension, skipping", { url, ext });
      return null;
    }

    // Calculate SHA-256
    const sha256 = createHash("sha256").update(buffer).digest("hex");

    // Save file
    const localPath = path.join(storageDir, filename);
    await writeFile(localPath, buffer);

    const mimeType = response.headers.get("content-type") || guessMimeType(ext);

    log.info("document downloaded", { filename, sizeBytes: buffer.length, sha256: sha256.slice(0, 12) });

    return {
      sourceId,
      tenderFingerprint,
      url,
      filename,
      mimeType: mimeType || undefined,
      localPath,
      sizeBytes: buffer.length,
      sha256
    };
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "AbortError") {
      log.error("download timed out", { url });
    } else {
      log.error("download error", { url, error: String(err) });
    }
    return null;
  }
}

export async function downloadMultipleDocuments(
  urls: string[],
  tenderFingerprint: string,
  sourceId: string
): Promise<DownloadedDocument[]> {
  const results: DownloadedDocument[] = [];

  for (const url of urls) {
    const doc = await downloadDocument(url, tenderFingerprint, sourceId);
    if (doc) results.push(doc);

    // Rate limit between downloads
    await new Promise((resolve) => setTimeout(resolve, tenderConfig.rateLimitMs));
  }

  return results;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function resolveFilename(url: string, contentDisposition: string | null): string {
  // Try content-disposition header
  if (contentDisposition) {
    const match = contentDisposition.match(/filename[*]?=(?:UTF-8''|"?)([^";]+)/i);
    if (match) {
      return sanitizeFilename(decodeURIComponent(match[1]!.trim()));
    }
  }

  // Extract from URL path
  try {
    const urlObj = new URL(url);
    const pathParts = urlObj.pathname.split("/");
    const lastPart = pathParts[pathParts.length - 1];
    if (lastPart && lastPart.includes(".")) {
      return sanitizeFilename(decodeURIComponent(lastPart));
    }
  } catch {
    // Invalid URL
  }

  // Fallback: generate name from hash
  const hash = createHash("md5").update(url).digest("hex").slice(0, 8);
  return `document_${hash}.pdf`;
}

function sanitizeFilename(name: string): string {
  return name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .replace(/\s+/g, "_")
    .slice(0, 200);
}

function guessMimeType(ext: string): string {
  const mimeMap: Record<string, string> = {
    ".pdf": "application/pdf",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".zip": "application/zip",
    ".rar": "application/x-rar-compressed",
    ".7z": "application/x-7z-compressed",
    ".txt": "text/plain",
    ".html": "text/html",
    ".htm": "text/html",
    ".rtf": "application/rtf",
    ".odt": "application/vnd.oasis.opendocument.text"
  };
  return mimeMap[ext] || "application/octet-stream";
}
