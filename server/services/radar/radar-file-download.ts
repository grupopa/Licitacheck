import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { lookup } from "node:dns/promises";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { isIP } from "node:net";
import path from "node:path";
import { path7za } from "7zip-bin";

import { normalizeSafeExternalUrl } from "@/lib/security/url";
import {
  detectDocumentFormat,
  isKnownPublicEditalPageUrl
} from "@/server/services/analysis/document-source-gate";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";
import { sanitizePncpAttachmentFileName } from "@/server/services/radar/pncp-attachments-store";
import { normalizeSearchText } from "@/server/services/radar/opportunity-normalization";
import {
  remoteDownloadTimeoutMs,
  maxRemoteDownloadBytes,
  maxExtractedFilesPerArchive,
  maxExtractedFileBytes,
  maxExtractedArchiveBytes,
  archiveExtractionTimeoutMs
} from "@/server/services/radar/radar-constants";
import type { PncpFileReference } from "@/server/services/radar/radar-server-types";

const downloadLogger = logger.child({ scope: "radar-file-download" });

const trustedResolvedHostCache = new Map<string, { allowed: boolean; expiresAt: number }>();
const trustedResolvedHostCacheTtlMs = 5 * 60 * 1000;

export async function downloadPncpFile(url: string, title?: string) {
  try {
    const trustedUrl = await assertTrustedDownloadUrl(url);

    if (isKnownPublicEditalPageUrl(trustedUrl)) {
      downloadLogger.warn("PNCP page URL ignored as document download source.", {
        pageUrl: trustedUrl,
        title
      });
      return null;
    }

    const response = await fetch(trustedUrl, {
      method: "GET",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(remoteDownloadTimeoutMs)
    });

    if (!response.ok) {
      return null;
    }

    const contentType = response.headers.get("content-type");
    const contentDisposition = response.headers.get("content-disposition");
    const rawBuffer = await readResponseBufferWithLimit(response, maxRemoteDownloadBytes);
    const detected = detectDocumentFormat(rawBuffer);

    downloadLogger.info("PNCP file download inspected.", {
      documentUrl: trustedUrl,
      httpStatus: response.status,
      contentType,
      contentLength: response.headers.get("content-length"),
      fileSignature: detected.signatureAscii,
      detectedFormat: detected.format,
      detectedMimeType: detected.mimeType
    });

    const fileName = sanitizeDownloadedFileName(
      parseFileNameFromContentDisposition(contentDisposition) ??
        normalizeSuggestedFileName(title) ??
        `${randomUUID()}.bin`
    );

    return {
      fileName,
      buffer: rawBuffer,
      contentType
    };
  } catch (error) {
    downloadLogger.warn("PNCP file download failed.", {
      url,
      error
    });
    return null;
  }
}

export async function normalizeDownloadedFile(
  downloaded: {
    fileName: string;
    buffer: Buffer;
    contentType: string | null;
  },
  tempRoot: string,
  warnings: string[]
) {
  const extension = path.extname(downloaded.fileName).toLowerCase();

  if (!isArchiveExtension(extension)) {
    return [downloaded];
  }

  const archiveTempDir = resolvePathInsideRoot(tempRoot, randomUUID());
  const archiveFile = resolvePathInsideRoot(
    archiveTempDir,
    sanitizeDownloadedFileName(downloaded.fileName)
  );
  const extractionDir = resolvePathInsideRoot(archiveTempDir, "extracted");

  await mkdir(extractionDir, { recursive: true });
  await writeFile(archiveFile, downloaded.buffer);

  const extracted = await extractArchiveWith7z(archiveFile, extractionDir).catch((error) => {
    warnings.push(
      `Arquivo compactado não processado (${downloaded.fileName}). A extração automática .zip/.rar/.7z falhou nesta execução.`
    );
    downloadLogger.warn("Archive extraction failed.", {
      archiveFile: downloaded.fileName,
      error
    });
    return [];
  });

  const flattened: Array<{ fileName: string; buffer: Buffer; contentType: string | null }> = [];
  let extractedTotalBytes = 0;

  for (const filePath of extracted.slice(0, maxExtractedFilesPerArchive)) {
    let safeFilePath: string;

    try {
      safeFilePath = resolvePathInsideRoot(
        extractionDir,
        path.relative(extractionDir, filePath)
      );
    } catch {
      warnings.push(`Arquivo extraido fora da pasta permitida foi ignorado: ${path.basename(filePath)}`);
      continue;
    }

    const fileName = sanitizeDownloadedFileName(path.basename(safeFilePath));
    const mimeType = inferMimeType(fileName);
    const fileStats = await stat(safeFilePath).catch(() => null);

    if (!isSupportedUploadMimeType(mimeType)) {
      continue;
    }

    if (!fileStats || !fileStats.isFile()) {
      continue;
    }

    if (fileStats.size > maxExtractedFileBytes) {
      warnings.push(`Arquivo extraído ignorado por tamanho: ${fileName}`);
      continue;
    }

    if (extractedTotalBytes + fileStats.size > maxExtractedArchiveBytes) {
      warnings.push(`Limite total de extração atingido para ${downloaded.fileName}.`);
      break;
    }

    extractedTotalBytes += fileStats.size;

    flattened.push({
      fileName,
      buffer: await readFile(safeFilePath),
      contentType: mimeType
    });
  }

  if (flattened.length === 0) {
    warnings.push(
      `Nenhum PDF/TXT útil encontrado dentro de ${downloaded.fileName}.`
    );
  }

  return flattened;
}

export function inferDocumentBucket(file: PncpFileReference, fileName: string) {
  const typeName = normalizeLooseText(file.tipoDocumentoNome);
  const title = normalizeLooseText(file.titulo);
  const normalizedFile = normalizeLooseText(fileName);
  const merged = `${typeName} ${title} ${normalizedFile}`;

  if (merged.includes("termo de referencia") || merged.includes("termo referencia")) {
    return "TERMO_REFERENCIA" as const;
  }

  if (
    merged.includes("estudo tecnico preliminar") ||
    merged.includes("estudo tecnico") ||
    merged.includes("etp") ||
    merged.includes("ato autorizador")
  ) {
    return "TERMO_REFERENCIA" as const;
  }

  if (merged.includes("edital") || file.tipoDocumentoId === 2) {
    return "EDITAL" as const;
  }

  return "PROPOSTA_CATALOGO" as const;
}

export function sortPncpFilesForEditalDiscovery(files: PncpFileReference[]) {
  return files
    .slice()
    .sort((left, right) => scorePncpFileForEditalDiscovery(right) - scorePncpFileForEditalDiscovery(left));
}

export function scorePncpFileForEditalDiscovery(file: PncpFileReference) {
  const merged = [
    file.tipoDocumentoNome,
    file.titulo,
    file.url,
    file.sequencialDocumento,
    file.tipoDocumentoId
  ]
    .map((value) => String(value ?? "").toLowerCase())
    .join(" ");

  let score = 0;

  if (merged.includes("edital")) {
    score += 100;
  }

  if (merged.includes("instrumento convocatorio") || merged.includes("aviso")) {
    score += 40;
  }

  if (file.tipoDocumentoId === 2) {
    score += 35;
  }

  if (merged.includes(".pdf")) {
    score += 14;
  }

  if (merged.includes(".zip")) {
    score += 10;
  }

  return score;
}

export function inferMimeType(fileName: string, contentType?: string | null, buffer?: Buffer) {
  if (buffer) {
    const detected = detectDocumentFormat(buffer);

    if (detected.format === "pdf") {
      return "application/pdf";
    }

    if (detected.format === "text") {
      return "text/plain";
    }
  }

  const normalizedContentType = contentType?.split(";")[0]?.trim().toLowerCase();

  if (normalizedContentType === "application/pdf" || normalizedContentType === "text/plain") {
    return normalizedContentType;
  }

  const extension = path.extname(fileName).toLowerCase();

  if (extension === ".pdf") {
    return "application/pdf";
  }

  if (extension === ".txt") {
    return "text/plain";
  }

  return normalizedContentType ?? "application/octet-stream";
}

export function isSupportedUploadMimeType(mimeType: string) {
  return mimeType === "application/pdf" || mimeType === "text/plain";
}

export function isArchiveExtension(extension: string) {
  return extension === ".zip" || extension === ".rar" || extension === ".7z";
}

export function sanitizeDownloadedFileName(value: string) {
  const baseName = sanitizePncpAttachmentFileName(value).slice(0, 140);
  return baseName || `${randomUUID()}.bin`;
}

export function resolvePathInsideRoot(root: string, ...segments: string[]) {
  const candidate = path.resolve(root, ...segments);

  if (candidate !== root && !candidate.startsWith(`${root}${path.sep}`)) {
    throw new AppError({
      message: "Caminho de arquivo remoto inválido para importação.",
      code: "RADAR_IMPORT_INVALID_PATH",
      statusCode: 400
    });
  }

  return candidate;
}

export function parseFileNameFromContentDisposition(value: string | null) {
  if (!value) {
    return null;
  }

  const utf8Match = value.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1]).trim();
    } catch {
      return null;
    }
  }

  const basicMatch = value.match(/filename=\"?([^\";]+)\"?/i);
  if (basicMatch?.[1]) {
    return basicMatch[1].trim();
  }

  return null;
}

export function normalizeSuggestedFileName(value: string | undefined) {
  if (!value) {
    return null;
  }

  const normalized = value
    .trim()
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/\s+/g, " ");

  return normalized || null;
}

// --- Private helpers ---

async function assertTrustedDownloadUrl(rawUrl: string) {
  const normalizedUrl = normalizeSafeExternalUrl(rawUrl);

  if (!normalizedUrl) {
    throw new AppError({
      message: "URL de download invalida para importacao do Radar.",
      code: "RADAR_IMPORT_INVALID_DOWNLOAD_URL",
      statusCode: 400
    });
  }

  const parsed = new URL(normalizedUrl);

  if (parsed.protocol !== "https:") {
    throw new AppError({
      message: "A importacao do Radar aceita apenas URLs HTTPS.",
      code: "RADAR_IMPORT_UNSAFE_PROTOCOL",
      statusCode: 400
    });
  }

  const cacheKey = parsed.hostname.toLowerCase();
  const cached = trustedResolvedHostCache.get(cacheKey);

  if (cached && cached.expiresAt > Date.now()) {
    if (!cached.allowed) {
      throw new AppError({
        message: "Host remoto bloqueado por politica de seguranca do Radar.",
        code: "RADAR_IMPORT_BLOCKED_HOST",
        statusCode: 400
      });
    }

    return parsed.toString();
  }

  const allowed = await isTrustedRemoteHost(parsed.hostname);

  trustedResolvedHostCache.set(cacheKey, {
    allowed,
    expiresAt: Date.now() + trustedResolvedHostCacheTtlMs
  });

  if (!allowed) {
    throw new AppError({
      message: "Host remoto bloqueado por politica de seguranca do Radar.",
      code: "RADAR_IMPORT_BLOCKED_HOST",
      statusCode: 400
    });
  }

  return parsed.toString();
}

async function isTrustedRemoteHost(hostname: string) {
  const normalizedHost = hostname.trim().toLowerCase();

  if (
    !normalizedHost ||
    normalizedHost === "localhost" ||
    normalizedHost.endsWith(".local") ||
    normalizedHost.endsWith(".internal")
  ) {
    return false;
  }

  if (isIP(normalizedHost)) {
    return !isPrivateIp(normalizedHost);
  }

  try {
    const records = await lookup(normalizedHost, {
      all: true,
      family: 0
    });

    if (records.length === 0) {
      return false;
    }

    return records.every((record) => !isPrivateIp(record.address));
  } catch {
    return false;
  }
}

function isPrivateIp(address: string) {
  const normalized = address.trim().toLowerCase();
  const ipVersion = isIP(normalized);

  if (ipVersion === 4) {
    const octets = normalized.split(".").map((value) => Number(value));

    if (octets.length !== 4 || octets.some((value) => Number.isNaN(value))) {
      return true;
    }

    if (octets[0] === 10) return true;
    if (octets[0] === 127) return true;
    if (octets[0] === 169 && octets[1] === 254) return true;
    if (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) return true;
    if (octets[0] === 192 && octets[1] === 168) return true;
    if (octets[0] === 100 && octets[1] >= 64 && octets[1] <= 127) return true;
    if (octets[0] === 0) return true;
    if (octets[0] >= 224) return true;

    return false;
  }

  if (ipVersion === 6) {
    if (normalized === "::1" || normalized === "::") return true;
    if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true;
    if (normalized.startsWith("fe80")) return true;
    if (normalized.startsWith("::ffff:127.")) return true;
    return false;
  }

  return true;
}

async function readResponseBufferWithLimit(response: Response, maxBytes: number) {
  const contentLengthHeader = response.headers.get("content-length");
  const declaredLength = contentLengthHeader ? Number(contentLengthHeader) : Number.NaN;

  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new AppError({
      message: "Arquivo remoto excede o limite permitido para importacao.",
      code: "RADAR_IMPORT_REMOTE_FILE_TOO_LARGE",
      statusCode: 413
    });
  }

  if (!response.body) {
    const fallbackBuffer = Buffer.from(await response.arrayBuffer());

    if (fallbackBuffer.byteLength > maxBytes) {
      throw new AppError({
        message: "Arquivo remoto excede o limite permitido para importacao.",
        code: "RADAR_IMPORT_REMOTE_FILE_TOO_LARGE",
        statusCode: 413
      });
    }

    return fallbackBuffer;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();

    if (done) {
      break;
    }

    if (!value) {
      continue;
    }

    totalBytes += value.byteLength;

    if (totalBytes > maxBytes) {
      await reader.cancel("radar_download_limit_exceeded").catch(() => undefined);
      throw new AppError({
        message: "Arquivo remoto excede o limite permitido para importacao.",
        code: "RADAR_IMPORT_REMOTE_FILE_TOO_LARGE",
        statusCode: 413
      });
    }

    chunks.push(value);
  }

  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
}

async function extractArchiveWith7z(archivePath: string, outputDir: string) {
  await runCommand(path7za, ["x", "-y", `-o${outputDir}`, archivePath], {
    timeoutMs: archiveExtractionTimeoutMs
  });
  return listFilesRecursively(outputDir);
}

function runCommand(
  command: string,
  args: string[],
  options: {
    timeoutMs?: number;
  } = {}
) {
  return new Promise<void>((resolve, reject) => {
    const proc = spawn(command, args, {
      stdio: "ignore"
    });
    const timeoutMs = options.timeoutMs ?? 20_000;
    let settled = false;
    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      proc.kill("SIGKILL");
      reject(new Error(`${command} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    proc.on("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      reject(error);
    });
    proc.on("exit", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`${command} exited with code ${code ?? -1}`));
      }
    });
  });
}

async function listFilesRecursively(directory: string) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      const nested = await listFilesRecursively(entryPath);
      files.push(...nested);
      continue;
    }
    if (entry.isFile()) {
      files.push(entryPath);
    }
  }

  return files;
}

function normalizeLooseText(value: string | undefined | null) {
  return normalizeSearchText(value);
}
