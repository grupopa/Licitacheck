import path from "node:path";

import { serverEnv } from "@/server/config/env";
import { AppError } from "@/server/errors/app-error";

const pdfSignature = Buffer.from("%PDF-");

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
      message: `Envie no máximo ${serverEnv.MAX_UPLOAD_FILES_PER_REQUEST} arquivo(s) por requisição.`,
      code: "UPLOAD_TOO_MANY_FILES",
      statusCode: 400
    });
  }

  for (const file of files) {
    assertUploadMetadataAllowed(file);
  }
}

export function assertUploadMetadataAllowed(file: File) {
  if (!file.name.trim()) {
    throw new AppError({
      message: "Arquivo com nome inválido.",
      code: "UPLOAD_INVALID_NAME",
      statusCode: 400
    });
  }

  if (path.basename(file.name) !== file.name) {
    throw new AppError({
      message: "O nome do arquivo informado não é permitido.",
      code: "UPLOAD_INVALID_FILE_BASENAME",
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
      message: `Cada arquivo deve ter no máximo ${Math.round(
        serverEnv.MAX_UPLOAD_FILE_SIZE_BYTES / (1024 * 1024)
      )} MB.`,
      code: "UPLOAD_FILE_TOO_LARGE",
      statusCode: 413
    });
  }

  const extension = getFileExtension(file.name);

  if (!extension || !serverEnv.allowedUploadExtensions.has(extension)) {
    throw new AppError({
      message: `Extensão não permitida. Use apenas: ${[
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
        ? "text/plain"
        : "application/octet-stream";
  const normalizedMimeType = file.type.trim().toLowerCase() || fallbackMimeType;

  if (
    !serverEnv.allowedUploadMimeTypes.has(normalizedMimeType) &&
    !serverEnv.allowedUploadMimeTypes.has(fallbackMimeType)
  ) {
    throw new AppError({
      message: `Tipo de arquivo não suportado. Use apenas: ${[
        ...serverEnv.allowedUploadMimeTypes
      ].join(", ")}.`,
      code: "UPLOAD_INVALID_MIME_TYPE",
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
        message: `O arquivo ${path.basename(fileName)} não parece ser um PDF válido.`,
        code: "UPLOAD_INVALID_PDF_SIGNATURE",
        statusCode: 415
      });
    }

    return;
  }

  if (mimeType === "text/plain" && looksBinary(buffer)) {
    throw new AppError({
      message: `O arquivo ${path.basename(
        fileName
      )} não foi reconhecido como texto simples válido.`,
      code: "UPLOAD_INVALID_TEXT_CONTENT",
      statusCode: 415
    });
  }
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
