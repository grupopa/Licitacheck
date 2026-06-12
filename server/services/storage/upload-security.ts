import path from "node:path";

import { serverEnv } from "@/server/config/env";
import { AppError } from "@/server/errors/app-error";

const pdfSignature = Buffer.from("%PDF-");
const zipSignature = Buffer.from([0x50, 0x4b]);
const docxMimeType =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const textMimeType = "text/plain";
const genericBinaryMimeTypes = new Set([
  "application/octet-stream",
  "binary/octet-stream",
  "application/x-download"
]);
const controlCharactersRegex = /[\u0000-\u001f\u007f]/g;
const controlCharactersTestRegex = /[\u0000-\u001f\u007f]/;
const maxFileNameLength = 180;

const extensionToMimeTypeMap = {
  ".pdf": "application/pdf",
  ".docx": docxMimeType,
  ".txt": textMimeType
} as const;

export function assertUploadBatchAllowed(files: File[]) {
  if (files.length === 0) {
    throw new AppError({
      message: "Selecione ao menos um arquivo para envio.",
      code: "UPLOAD_EMPTY",
      statusCode: 400
    });
  }

  if (files.length > serverEnv.MAX_UPLOAD_FILES_PER_REQUEST) {
    throw new AppError({
      message: `Envie no maximo ${serverEnv.MAX_UPLOAD_FILES_PER_REQUEST} arquivo(s) por requisicao.`,
      code: "UPLOAD_TOO_MANY_FILES",
      statusCode: 400
    });
  }

  for (const file of files) {
    assertUploadMetadataAllowed(file);
  }
}

export function assertUploadMetadataAllowed(file: File) {
  const originalName = file.name ?? "";
  const fileName = path.basename(originalName).trim();

  if (!fileName) {
    throw new AppError({
      message: "Arquivo com nome inválido.",
      code: "UPLOAD_INVALID_NAME",
      statusCode: 400
    });
  }

  if (path.basename(originalName) !== originalName) {
    throw new AppError({
      message: "O nome do arquivo informado não é permitido.",
      code: "UPLOAD_INVALID_FILE_BASENAME",
      statusCode: 400
    });
  }

  if (controlCharactersTestRegex.test(fileName)) {
    throw new AppError({
      message: "O nome do arquivo contém caracteres não permitidos.",
      code: "UPLOAD_INVALID_NAME_CHARACTERS",
      statusCode: 400
    });
  }

  if (fileName.length > maxFileNameLength) {
    throw new AppError({
      message: `Use no maximo ${maxFileNameLength} caracteres no nome do arquivo.`,
      code: "UPLOAD_FILE_NAME_TOO_LONG",
      statusCode: 400
    });
  }

  if (file.size <= 0) {
    throw new AppError({
      message: "Arquivo vazio não é permitido.",
      code: "UPLOAD_EMPTY_FILE",
      statusCode: 400
    });
  }

  if (file.size > serverEnv.MAX_UPLOAD_FILE_SIZE_BYTES) {
    throw new AppError({
      message: `Cada arquivo deve ter no maximo ${Math.round(
        serverEnv.MAX_UPLOAD_FILE_SIZE_BYTES / (1024 * 1024)
      )} MB.`,
      code: "UPLOAD_FILE_TOO_LARGE",
      statusCode: 413
    });
  }

  const extension = getFileExtension(fileName);
  if (!extension || !serverEnv.allowedUploadExtensions.has(extension)) {
    throw new AppError({
      message: `Extensao nao permitida. Use apenas: ${[
        ...serverEnv.allowedUploadExtensions
      ].join(", ")}.`,
      code: "UPLOAD_INVALID_EXTENSION",
      statusCode: 415
    });
  }
}

export function resolveAllowedUploadMimeType(file: File) {
  const extension = getFileExtension(file.name);
  const fallbackMimeType =
    extension === ".pdf"
      ? "application/pdf"
      : extension === ".txt"
        ? textMimeType
        : extension === ".docx"
          ? docxMimeType
          : "application/octet-stream";
  const browserMimeType = file.type.trim().toLowerCase();
  const normalizedMimeType =
    !browserMimeType || genericBinaryMimeTypes.has(browserMimeType)
      ? fallbackMimeType
      : browserMimeType;
  const expectedMimeType =
    extension && extension in extensionToMimeTypeMap
      ? extensionToMimeTypeMap[extension as keyof typeof extensionToMimeTypeMap]
      : null;

  if (
    !serverEnv.allowedUploadMimeTypes.has(normalizedMimeType) &&
    !serverEnv.allowedUploadMimeTypes.has(fallbackMimeType)
  ) {
    throw new AppError({
      message: `Tipo de arquivo nao suportado. Use apenas: ${[
        ...serverEnv.allowedUploadMimeTypes
      ].join(", ")}.`,
      code: "UPLOAD_INVALID_MIME_TYPE",
      statusCode: 415
    });
  }

  if (expectedMimeType && normalizedMimeType !== expectedMimeType) {
    throw new AppError({
      message: "A extensão do arquivo não corresponde ao tipo MIME informado.",
      code: "UPLOAD_MIME_EXTENSION_MISMATCH",
      statusCode: 415
    });
  }

  return serverEnv.allowedUploadMimeTypes.has(normalizedMimeType)
    ? normalizedMimeType
    : fallbackMimeType;
}

export function assertUploadBufferAllowed(fileName: string, mimeType: string, buffer: Buffer) {
  if (mimeType === "application/pdf") {
    if (!buffer.subarray(0, pdfSignature.length).equals(pdfSignature)) {
      throw new AppError({
        message: `O arquivo ${path.basename(fileName)} nao parece ser um PDF valido.`,
        code: "UPLOAD_INVALID_PDF_SIGNATURE",
        statusCode: 415
      });
    }
    return;
  }

  if (mimeType === docxMimeType) {
    if (!buffer.subarray(0, zipSignature.length).equals(zipSignature)) {
      throw new AppError({
        message: `O arquivo ${path.basename(fileName)} nao parece ser um DOCX valido.`,
        code: "UPLOAD_INVALID_DOCX_SIGNATURE",
        statusCode: 415
      });
    }
    return;
  }

  if (mimeType === textMimeType && looksBinary(buffer)) {
    throw new AppError({
      message: `O arquivo ${path.basename(
        fileName
      )} nao foi reconhecido como texto simples valido.`,
      code: "UPLOAD_INVALID_TEXT_CONTENT",
      statusCode: 415
    });
  }
}

export function sanitizeUploadFileName(fileName: string) {
  const baseName = path.basename(fileName ?? "");
  const extension = getFileExtension(baseName);
  const stem = extension ? baseName.slice(0, -extension.length) : baseName;

  const safeStem = stem
    .replace(controlCharactersRegex, "")
    .replace(/\s+/g, " ")
    .replace(/[^a-zA-Z0-9._()\- ]+/g, "_")
    .trim()
    .slice(0, 120);

  const safeExtension = extension.replace(/[^a-z0-9.]/g, "").slice(0, 8);
  const fallbackStem = safeStem || "arquivo";

  return `${fallbackStem}${safeExtension}`.slice(0, maxFileNameLength);
}

export function sanitizeUploadMetadataText(value: string | null | undefined, maxLength = 200) {
  if (!value) {
    return "";
  }

  const normalized = value
    .replace(controlCharactersRegex, "")
    .replace(/\s+/g, " ")
    .trim();

  return normalized.slice(0, Math.max(40, maxLength));
}

export function getUploadSecuritySnapshot() {
  return {
    allowedExtensions: [...serverEnv.allowedUploadExtensions],
    allowedMimeTypes: [...serverEnv.allowedUploadMimeTypes],
    maxFileSizeBytes: serverEnv.MAX_UPLOAD_FILE_SIZE_BYTES,
    maxFilesPerRequest: serverEnv.MAX_UPLOAD_FILES_PER_REQUEST
  };
}

function getFileExtension(fileName: string) {
  return path.extname(fileName).trim().toLowerCase();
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
