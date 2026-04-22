import path from "node:path";

import { serverEnv } from "@/server/config/env";
import { AppError, isAppError } from "@/server/errors/app-error";
import type { FileStorage } from "@/server/services/storage/file-storage";
import { assertUploadBufferAllowed } from "@/server/services/storage/upload-security";

export const DOCUMENT_PIPELINE_STATUSES = [
  "DOCUMENT_URL_MISSING",
  "DOCUMENT_DOWNLOAD_FAILED",
  "DOCUMENT_INVALID_DOWNLOAD",
  "DOCUMENT_PERSIST_FAILED",
  "DOCUMENT_NOT_FOUND_IN_STORAGE",
  "DOCUMENT_EMPTY",
  "DOCUMENT_UNSUPPORTED",
  "TEXT_EXTRACTION_FAILED"
] as const;

export type DocumentPipelineStatus = (typeof DOCUMENT_PIPELINE_STATUSES)[number];

export type GateDocumentReference = {
  documentId: string;
  originalName: string;
  storagePath: string | null;
  mimeType: string;
  fileSizeBytes: number;
};

export type ValidatedDocumentSource = {
  document: GateDocumentReference;
  storagePath: string;
  mimeType: string;
  buffer: Buffer;
};

export type DownloadedOriginalDocument = {
  originalName: string;
  mimeType: string;
  buffer: Buffer;
  sourceUrl: string;
  download: DownloadInspection;
};

type FetchLike = (url: string) => Promise<{
  ok: boolean;
  status: number;
  statusText: string;
  headers: {
    get(name: string): string | null;
  };
  arrayBuffer(): Promise<ArrayBuffer>;
}>;

const pdfSignature = Buffer.from("%PDF-");
const docxMimeType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const supportedStructuredMimeTypes = new Set(["application/pdf"]);
const textualPreviewBytes = 512;

export type DetectedDocumentFormat =
  | "pdf"
  | "html"
  | "json"
  | "xml"
  | "text"
  | "binary"
  | "empty";

export type DocumentFormatDetection = {
  format: DetectedDocumentFormat;
  mimeType: string;
  supportedForStructuredExtraction: boolean;
  signatureHex: string;
  signatureAscii: string;
  firstBytesHex: string;
  reason: string;
};

export type DownloadInspection = DocumentFormatDetection & {
  originalUrl: string;
  httpStatus: number;
  statusText: string;
  contentType: string | null;
  contentLength: number | null;
  originalExtension: string | null;
  originalName: string;
  bytes: number;
};

export type OriginalSourceResolution = {
  pageUrl: string | null;
  documentUrl: string | null;
  resolvedDownloadSource: "documentUrl" | "fileReference" | "persistedAttachment" | "none";
  referencesInspected: number;
};

export function throwDocumentPipelineError(input: {
  status: DocumentPipelineStatus;
  message?: string;
  details?: unknown;
  cause?: unknown;
}): never {
  throw new AppError({
    message: input.message ?? documentPipelineStatusMessage(input.status),
    code: input.status,
    statusCode: statusCodeForDocumentPipelineStatus(input.status),
    exposeMessage: true,
    details: {
      status: input.status,
      ...(input.details && typeof input.details === "object" && !Array.isArray(input.details)
        ? input.details
        : input.details
          ? { details: input.details }
          : {}),
      cause:
        input.cause instanceof Error
          ? {
              name: input.cause.name,
              message: input.cause.message
            }
          : undefined
    }
  });
}

export function documentPipelineStatusMessage(status: DocumentPipelineStatus) {
  switch (status) {
    case "DOCUMENT_URL_MISSING":
      return "Documento original nao localizado para este edital.";
    case "DOCUMENT_DOWNLOAD_FAILED":
      return "Falha ao baixar novamente o documento original do edital.";
    case "DOCUMENT_INVALID_DOWNLOAD":
      return "O download do edital retornou HTML, JSON, XML ou pagina de erro em vez de um PDF valido.";
    case "DOCUMENT_PERSIST_FAILED":
      return "Falha ao persistir o documento original no armazenamento.";
    case "DOCUMENT_NOT_FOUND_IN_STORAGE":
      return "Documento original nao foi encontrado no armazenamento.";
    case "DOCUMENT_EMPTY":
      return "Documento original esta vazio.";
    case "DOCUMENT_UNSUPPORTED":
      return "Documento original nao e um PDF suportado para extracao estruturada.";
    case "TEXT_EXTRACTION_FAILED":
      return "Falha ao extrair texto do documento original.";
  }
}

export function statusCodeForDocumentPipelineStatus(status: DocumentPipelineStatus) {
  switch (status) {
    case "DOCUMENT_INVALID_DOWNLOAD":
    case "DOCUMENT_UNSUPPORTED":
      return 415;
    case "TEXT_EXTRACTION_FAILED":
    case "DOCUMENT_EMPTY":
      return 422;
    default:
      return 409;
  }
}

export function isDocumentPipelineError(error: unknown): error is AppError & {
  code: DocumentPipelineStatus;
} {
  return isAppError(error) && DOCUMENT_PIPELINE_STATUSES.includes(error.code as DocumentPipelineStatus);
}

export function normalizeStoredMimeType(originalName: string, mimeType?: string | null) {
  const normalizedMimeType = mimeType?.trim().toLowerCase();

  if (normalizedMimeType && serverEnv.allowedUploadMimeTypes.has(normalizedMimeType)) {
    return normalizedMimeType;
  }

  const extension = path.extname(originalName).trim().toLowerCase();

  if (extension === ".pdf") {
    return "application/pdf";
  }

  if (extension === ".txt") {
    return "text/plain";
  }

  if (extension === ".docx") {
    return docxMimeType;
  }

  return normalizedMimeType || "application/octet-stream";
}

export function detectDocumentFormat(buffer: Buffer): DocumentFormatDetection {
  const firstBytes = buffer.subarray(0, Math.min(buffer.byteLength, 32));
  const firstBytesHex = firstBytes.toString("hex");
  const signatureHex = buffer.subarray(0, Math.min(buffer.byteLength, 8)).toString("hex");
  const signatureAscii = toPrintableAscii(buffer.subarray(0, Math.min(buffer.byteLength, 16)));

  if (buffer.byteLength === 0) {
    return {
      format: "empty",
      mimeType: "application/octet-stream",
      supportedForStructuredExtraction: false,
      signatureHex,
      signatureAscii,
      firstBytesHex,
      reason: "empty_file"
    };
  }

  if (buffer.subarray(0, pdfSignature.length).equals(pdfSignature)) {
    return {
      format: "pdf",
      mimeType: "application/pdf",
      supportedForStructuredExtraction: true,
      signatureHex,
      signatureAscii,
      firstBytesHex,
      reason: "pdf_magic_bytes"
    };
  }

  const preview = buffer.subarray(0, Math.min(buffer.byteLength, textualPreviewBytes)).toString("utf8");
  const trimmedPreview = preview.replace(/^\uFEFF/, "").trimStart();

  if (/^(?:<!doctype\s+html\b|<html\b)/i.test(trimmedPreview)) {
    return nonPdfDetection("html", "text/html", "html_magic_bytes", signatureHex, signatureAscii, firstBytesHex);
  }

  if (/^(?:\{|\[)/.test(trimmedPreview)) {
    return nonPdfDetection("json", "application/json", "json_magic_bytes", signatureHex, signatureAscii, firstBytesHex);
  }

  if (/^<\?xml\b/i.test(trimmedPreview)) {
    return nonPdfDetection("xml", "application/xml", "xml_magic_bytes", signatureHex, signatureAscii, firstBytesHex);
  }

  if (/^<[A-Za-z][\s\S]{0,80}>/.test(trimmedPreview)) {
    return nonPdfDetection("xml", "application/xml", "xml_or_markup_magic_bytes", signatureHex, signatureAscii, firstBytesHex);
  }

  const looksText = !looksBinary(buffer);

  return {
    format: looksText ? "text" : "binary",
    mimeType: looksText ? "text/plain" : "application/octet-stream",
    supportedForStructuredExtraction: false,
    signatureHex,
    signatureAscii,
    firstBytesHex,
    reason: looksText ? "plain_text_without_pdf_signature" : "binary_without_supported_signature"
  };
}

export function isInvalidDownloadedWebPage(format: DetectedDocumentFormat) {
  return format === "html" || format === "json" || format === "xml";
}

export function inferOriginalNameFromUrl(sourceUrl: string) {
  try {
    const parsed = new URL(sourceUrl);
    const baseName = path.basename(decodeURIComponent(parsed.pathname)).trim();
    return baseName || "edital-original.pdf";
  } catch {
    return "edital-original.pdf";
  }
}

export function resolveOriginalSourceUrl(sourceReferences: unknown) {
  return resolveOriginalSourceUrls(sourceReferences).documentUrl;
}

export function resolveOriginalSourceUrls(sourceReferences: unknown): OriginalSourceResolution {
  if (!Array.isArray(sourceReferences)) {
    return {
      pageUrl: null,
      documentUrl: null,
      resolvedDownloadSource: "none",
      referencesInspected: 0
    };
  }

  let pageUrl: string | null = null;
  let bestDocument:
    | {
        url: string;
        source: "documentUrl" | "fileReference";
        score: number;
      }
    | null = null;

  for (const item of sourceReferences) {
    if (!item || typeof item !== "object") {
      continue;
    }

    const record = item as Record<string, unknown>;
    const explicitPageUrl = normalizeHttpUrl(
      typeof record.pageUrl === "string" ? record.pageUrl : null
    );
    const explicitDocumentUrl = normalizeHttpUrl(
      typeof record.documentUrl === "string" ? record.documentUrl : null
    );
    const url = normalizeHttpUrl(typeof record.url === "string" ? record.url : null);

    if (!pageUrl && explicitPageUrl) {
      pageUrl = explicitPageUrl;
    }

    if (explicitDocumentUrl && !isKnownPublicEditalPageUrl(explicitDocumentUrl)) {
      const score = scoreDocumentReference(record, explicitDocumentUrl) + 20;
      if (!bestDocument || score > bestDocument.score) {
        bestDocument = {
          url: explicitDocumentUrl,
          source: "documentUrl",
          score
        };
      }
    }

    if (url && isKnownPublicEditalPageUrl(url)) {
      pageUrl ??= url;
      continue;
    }

    if (url && isDocumentReference(record, url)) {
      const score = scoreDocumentReference(record, url);
      if (!bestDocument || score > bestDocument.score) {
        bestDocument = {
          url,
          source: "fileReference",
          score
        };
      }
    }
  }

  return {
    pageUrl,
    documentUrl: bestDocument?.url ?? null,
    resolvedDownloadSource: bestDocument?.source ?? "none",
    referencesInspected: sourceReferences.length
  };
}

export function isKnownPublicEditalPageUrl(rawUrl: string) {
  try {
    const parsed = new URL(rawUrl);
    const hostname = parsed.hostname.toLowerCase();

    return hostname === "pncp.gov.br" && parsed.pathname.startsWith("/app/editais/");
  } catch {
    return false;
  }
}

function normalizeHttpUrl(value: string | null) {
  const url = value?.trim();

  if (!url) {
    return null;
  }

  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function isDocumentReference(record: Record<string, unknown>, url: string) {
  if (isKnownPublicEditalPageUrl(url)) {
    return false;
  }

  const type = String(record.type ?? record.referenceType ?? record.kind ?? "").toLowerCase();
  const label = String(record.label ?? record.title ?? "").toLowerCase();

  return (
    type === "document" ||
    type === "file" ||
    type === "arquivo" ||
    label.includes("arquivo") ||
    label.includes("documento") ||
    /\/arquivos\/\d+$/i.test(new URL(url).pathname)
  );
}

function scoreDocumentReference(record: Record<string, unknown>, url: string) {
  const merged = [
    record.label,
    record.title,
    record.fileName,
    record.tipoDocumentoNome,
    record.documentType,
    record.type,
    url
  ]
    .map((value) => String(value ?? "").toLowerCase())
    .join(" ");

  let score = 0;

  if (merged.includes("edital")) {
    score += 80;
  }

  if (merged.includes("aviso") || merged.includes("instrumento convocatorio")) {
    score += 35;
  }

  if (merged.includes("termo de referencia") || merged.includes("termo referencia")) {
    score += 20;
  }

  if (merged.includes(".pdf")) {
    score += 12;
  }

  if (merged.includes(".zip")) {
    score += 8;
  }

  if (/\/arquivos\/\d+$/i.test(new URL(url).pathname)) {
    score += 5;
  }

  return score;
}

export async function validateDocumentSourceForParse(input: {
  document: GateDocumentReference | null;
  storage: Pick<FileStorage, "exists" | "read">;
  requireStructuredPdf?: boolean;
}): Promise<ValidatedDocumentSource> {
  if (!input.document) {
    throwDocumentPipelineError({
      status: "DOCUMENT_URL_MISSING",
      details: {
        reason: "analysis_has_no_linked_edital_document"
      }
    });
  }

  const storagePath = input.document.storagePath?.trim();

  if (!storagePath) {
    throwDocumentPipelineError({
      status: "DOCUMENT_NOT_FOUND_IN_STORAGE",
      details: {
        documentId: input.document.documentId,
        originalName: input.document.originalName,
        reason: "empty_storage_path"
      }
    });
  }

  let exists = false;

  try {
    exists = await input.storage.exists(storagePath);
  } catch (error) {
    throwDocumentPipelineError({
      status: "DOCUMENT_NOT_FOUND_IN_STORAGE",
      details: {
        documentId: input.document.documentId,
        originalName: input.document.originalName,
        storagePath,
        reason: "storage_exists_failed"
      },
      cause: error
    });
  }

  if (!exists) {
    throwDocumentPipelineError({
      status: "DOCUMENT_NOT_FOUND_IN_STORAGE",
      details: {
        documentId: input.document.documentId,
        originalName: input.document.originalName,
        storagePath
      }
    });
  }

  let buffer: Buffer;

  try {
    buffer = await input.storage.read(storagePath);
  } catch (error) {
    throwDocumentPipelineError({
      status: "DOCUMENT_NOT_FOUND_IN_STORAGE",
      details: {
        documentId: input.document.documentId,
        originalName: input.document.originalName,
        storagePath,
        reason: "storage_read_failed"
      },
      cause: error
    });
  }

  return validateDownloadedOrStoredBuffer({
    document: input.document,
    storagePath,
    buffer,
    requireStructuredPdf: input.requireStructuredPdf ?? true
  });
}

export function validateDownloadedOrStoredBuffer(input: {
  document: GateDocumentReference;
  storagePath: string;
  buffer: Buffer;
  requireStructuredPdf?: boolean;
}): ValidatedDocumentSource {
  if (input.document.fileSizeBytes <= 0 || input.buffer.byteLength <= 0) {
    throwDocumentPipelineError({
      status: "DOCUMENT_EMPTY",
      details: {
        documentId: input.document.documentId,
        originalName: input.document.originalName,
        storagePath: input.storagePath,
        fileSizeBytes: input.document.fileSizeBytes,
        bufferBytes: input.buffer.byteLength
      }
    });
  }

  const detected = detectDocumentFormat(input.buffer);
  const mimeType =
    detected.format === "pdf"
      ? detected.mimeType
      : normalizeStoredMimeType(input.document.originalName, input.document.mimeType);

  if (isInvalidDownloadedWebPage(detected.format)) {
    throwDocumentPipelineError({
      status: "DOCUMENT_INVALID_DOWNLOAD",
      details: {
        documentId: input.document.documentId,
        originalName: input.document.originalName,
        storagePath: input.storagePath,
        declaredMimeType: input.document.mimeType,
        detectedMimeType: detected.mimeType,
        detectedFormat: detected.format,
        signatureHex: detected.signatureHex,
        signatureAscii: detected.signatureAscii,
        reason: detected.reason
      }
    });
  }

  if ((input.requireStructuredPdf ?? true) && !supportedStructuredMimeTypes.has(mimeType)) {
    throwDocumentPipelineError({
      status: "DOCUMENT_UNSUPPORTED",
      details: {
        documentId: input.document.documentId,
        originalName: input.document.originalName,
        storagePath: input.storagePath,
        mimeType,
        detectedMimeType: detected.mimeType,
        detectedFormat: detected.format,
        signatureHex: detected.signatureHex,
        signatureAscii: detected.signatureAscii,
        reason: detected.reason
      }
    });
  }

  try {
    assertUploadBufferAllowed(input.document.originalName, mimeType, input.buffer);
  } catch (error) {
    throwDocumentPipelineError({
      status: input.buffer.byteLength === 0 ? "DOCUMENT_EMPTY" : "DOCUMENT_UNSUPPORTED",
      details: {
        documentId: input.document.documentId,
        originalName: input.document.originalName,
        storagePath: input.storagePath,
        mimeType,
        detectedMimeType: detected.mimeType,
        detectedFormat: detected.format,
        signatureHex: detected.signatureHex,
        signatureAscii: detected.signatureAscii,
        reason: detected.reason
      },
      cause: error
    });
  }

  if (mimeType === "application/pdf" && !input.buffer.subarray(0, pdfSignature.length).equals(pdfSignature)) {
    throwDocumentPipelineError({
      status: "DOCUMENT_UNSUPPORTED",
      details: {
        documentId: input.document.documentId,
        originalName: input.document.originalName,
        storagePath: input.storagePath,
        mimeType,
        detectedMimeType: detected.mimeType,
        detectedFormat: detected.format,
        signatureHex: detected.signatureHex,
        signatureAscii: detected.signatureAscii,
        reason: "invalid_pdf_signature"
      }
    });
  }

  return {
    document: input.document,
    storagePath: input.storagePath,
    mimeType,
    buffer: input.buffer
  };
}

export async function downloadOriginalDocumentFromUrl(input: {
  sourceUrl: string | null;
  fetcher?: FetchLike;
  fallbackName?: string;
}): Promise<DownloadedOriginalDocument> {
  if (!input.sourceUrl) {
    throwDocumentPipelineError({
      status: "DOCUMENT_URL_MISSING",
      details: {
        reason: "analysis_has_no_original_url"
      }
    });
  }

  const fetcher = input.fetcher ?? (fetch as unknown as FetchLike);
  let response: Awaited<ReturnType<FetchLike>>;

  try {
    response = await fetcher(input.sourceUrl);
  } catch (error) {
    throwDocumentPipelineError({
      status: "DOCUMENT_DOWNLOAD_FAILED",
      details: {
        originalUrl: input.sourceUrl
      },
      cause: error
    });
  }

  const originalName = input.fallbackName?.trim() || inferOriginalNameFromUrl(input.sourceUrl);
  const headerContentType = response.headers.get("content-type");
  const headerMimeType = headerContentType?.split(";")[0]?.trim().toLowerCase() ?? null;
  const contentLengthHeader = response.headers.get("content-length");
  const contentLength = contentLengthHeader ? Number.parseInt(contentLengthHeader, 10) : null;

  if (!response.ok) {
    throwDocumentPipelineError({
      status: "DOCUMENT_DOWNLOAD_FAILED",
      details: {
        originalUrl: input.sourceUrl,
        httpStatus: response.status,
        statusText: response.statusText,
        contentType: headerContentType,
        contentLength: Number.isFinite(contentLength) ? contentLength : null,
        originalName,
        originalExtension: path.extname(originalName).toLowerCase() || null
      }
    });
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  const detected = detectDocumentFormat(buffer);
  const mimeType = detected.format === "pdf" ? detected.mimeType : normalizeStoredMimeType(originalName, headerMimeType);
  const download: DownloadInspection = {
    ...detected,
    originalUrl: input.sourceUrl,
    httpStatus: response.status,
    statusText: response.statusText,
    contentType: headerContentType,
    contentLength: Number.isFinite(contentLength) ? contentLength : null,
    originalExtension: path.extname(originalName).toLowerCase() || null,
    originalName,
    bytes: buffer.byteLength
  };

  validateDownloadedOrStoredBuffer({
    document: {
      documentId: "downloaded",
      originalName,
      storagePath: "downloaded",
      mimeType,
      fileSizeBytes: buffer.byteLength
    },
    storagePath: "downloaded",
    buffer,
    requireStructuredPdf: true
  });

  return {
    originalName,
    mimeType,
    buffer,
    sourceUrl: input.sourceUrl,
    download
  };
}

function nonPdfDetection(
  format: Exclude<DetectedDocumentFormat, "pdf" | "text" | "binary" | "empty">,
  mimeType: string,
  reason: string,
  signatureHex: string,
  signatureAscii: string,
  firstBytesHex: string
): DocumentFormatDetection {
  return {
    format,
    mimeType,
    supportedForStructuredExtraction: false,
    signatureHex,
    signatureAscii,
    firstBytesHex,
    reason
  };
}

function toPrintableAscii(buffer: Buffer) {
  return [...buffer]
    .map((byte) => (byte >= 32 && byte <= 126 ? String.fromCharCode(byte) : "."))
    .join("");
}

function looksBinary(buffer: Buffer) {
  if (buffer.length === 0) {
    return false;
  }

  let suspiciousBytes = 0;

  for (const value of buffer.subarray(0, Math.min(buffer.length, 512))) {
    const isAllowedControl = value === 9 || value === 10 || value === 13;
    const isPrintable = value >= 32 && value <= 126;
    const isExtendedText = value >= 128;

    if (!isAllowedControl && !isPrintable && !isExtendedText) {
      suspiciousBytes += 1;
    }
  }

  return suspiciousBytes / Math.min(buffer.length, 512) > 0.08;
}
