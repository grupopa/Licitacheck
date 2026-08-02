import { access, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";

import { serverEnv } from "@/server/config/env";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";

export type SaveFileInput = {
  analysisId: string;
  originalName: string;
  buffer: Buffer;
};

export type SavedFile = {
  storagePath: string;
  absolutePath: string;
};

export interface FileStorage {
  save(input: SaveFileInput): Promise<SavedFile>;
  read(storagePath: string): Promise<Buffer>;
  exists(storagePath: string): Promise<boolean>;
  remove(storagePath: string): Promise<void>;
}

export class LocalFileStorage implements FileStorage {
  private storageLogger = logger.child({
    scope: "file-storage",
    driver: "local"
  });

  async save({ analysisId, originalName, buffer }: SaveFileInput): Promise<SavedFile> {
    const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const safeAnalysisId = sanitizePathSegment(analysisId);
    const folderPath = resolveInsideStorageRoot(safeAnalysisId);
    const fileName = `${Date.now()}-${randomUUID()}-${safeName}`;
    const absolutePath = resolveInsideStorageRoot(safeAnalysisId, fileName);

    await mkdir(folderPath, { recursive: true });
    await writeFile(absolutePath, buffer);

    const storagePath = buildStoragePath(safeAnalysisId, fileName);
    this.storageLogger.info("Stored file in local storage.", {
      analysisId: safeAnalysisId,
      originalName,
      storagePath,
      bytes: buffer.byteLength
    });

    return {
      storagePath,
      absolutePath
    };
  }

  async remove(storagePath: string): Promise<void> {
    const absolutePath = resolveStoredFilePath(storagePath);

    await rm(absolutePath, { force: true });
    this.storageLogger.info("Removed file from local storage.", {
      storagePath
    });
  }

  async read(storagePath: string): Promise<Buffer> {
    const absolutePath = resolveStoredFilePath(storagePath);

    return readFile(absolutePath);
  }

  async exists(storagePath: string): Promise<boolean> {
    const absolutePath = resolveStoredFilePath(storagePath);

    try {
      await access(absolutePath);
      return true;
    } catch {
      return false;
    }
  }
}

export function createFileStorage(): FileStorage {
  if (serverEnv.STORAGE_DRIVER === "local") {
    return new LocalFileStorage();
  }

  throw new AppError({
    message: "Nenhum driver de armazenamento configurado para o ambiente atual.",
    code: "STORAGE_DRIVER_NOT_SUPPORTED",
    statusCode: 500,
    exposeMessage: false
  });
}

export const fileStorage = createFileStorage();

function resolveInsideStorageRoot(...segments: string[]) {
  const storageRoot = path.normalize(
    path.join(/*turbopackIgnore: true*/ process.cwd(), serverEnv.localStorageRoot)
  );
  const candidate = path.normalize(path.join(storageRoot, ...segments));

  if (candidate !== storageRoot && !candidate.startsWith(`${storageRoot}${path.sep}`)) {
    throw new AppError({
      message: "Caminho de armazenamento fora do diretório permitido.",
      code: "STORAGE_PATH_OUTSIDE_ROOT",
      statusCode: 400
    });
  }

  return candidate;
}

function resolveStoredFilePath(storagePath: string) {
  const normalized = storagePath.replaceAll("\\", "/").replace(/^\/+/, "");
  const normalizedStorageRoot = serverEnv.localStorageRoot.replaceAll("\\", "/");
  const storageRootWithoutLeadingSlash = normalizedStorageRoot.replace(/^\/+/, "");
  const relativePath = normalized
    .replace(new RegExp(`^${escapeRegExp(normalizedStorageRoot)}/?`), "")
    .replace(new RegExp(`^${escapeRegExp(storageRootWithoutLeadingSlash)}/?`), "");

  if (!relativePath) {
    throw new AppError({
      message: "Caminho de arquivo inválido para remoção.",
      code: "STORAGE_INVALID_FILE_PATH",
      statusCode: 400
    });
  }

  return resolveInsideStorageRoot(relativePath);
}

function sanitizePathSegment(segment: string) {
  const safeSegment = segment.replace(/[^a-zA-Z0-9_-]/g, "");

  if (!safeSegment) {
    throw new AppError({
      message: "Identificador de armazenamento inválido.",
      code: "STORAGE_INVALID_SEGMENT",
      statusCode: 400
    });
  }

  return safeSegment;
}

function buildStoragePath(...segments: string[]) {
  return path.join(serverEnv.localStorageRoot, ...segments).replaceAll("\\", "/");
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
