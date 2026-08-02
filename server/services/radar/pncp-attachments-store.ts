import { Prisma } from "@prisma/client";

import { toPrismaJsonValue } from "@/lib/prisma-json";
import { normalizeSafeExternalUrl } from "@/lib/security/url";
import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { classifyDocumentRole } from "@/server/services/document-intelligence/document-role";

const attachmentStoreLogger = logger.child({
  scope: "pncp-attachments-store"
});

const cacheKeyPrefix = "pncp-attachments:";
const persistentAttachmentTtlMs = 1000 * 60 * 60 * 24 * 365;

export type PncpAttachmentDownloadStatus =
  | "LISTED"
  | "DOWNLOADING"
  | "DOWNLOADED"
  | "FAILED"
  | "SKIPPED";

export type PncpAttachmentInput = {
  url: string;
  titulo?: string | null;
  tipoDocumentoNome?: string | null;
  tipoDocumentoId?: number | null;
  sequencialDocumento?: number | null;
  mimeType?: string | null;
};

export type PncpPersistedAttachment = {
  id: string;
  editalId: string;
  originalName: string;
  sanitizedName: string;
  label: string | null;
  documentType: string | null;
  documentTypeId: number | null;
  downloadUrl: string;
  mimeType: string | null;
  isPrimary: boolean;
  priority: number;
  storageKey: string | null;
  filePath: string | null;
  uploadedDocumentId: string | null;
  downloadStatus: PncpAttachmentDownloadStatus;
  lastError: string | null;
  listedAt: string;
  updatedAt: string;
};

export type PncpAttachmentCollection = {
  editalId: string;
  primaryAttachmentId: string | null;
  attachments: PncpPersistedAttachment[];
  updatedAt: string;
};

export function sanitizePncpAttachmentFileName(value: string | null | undefined) {
  const normalized = (value?.trim() || "documento.pdf")
    .replace(/[\\/:*?"<>|]+/g, "_")
    .replace(/\s+/g, " ")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 160);

  return normalized || "documento.pdf";
}

export function scorePncpAttachmentForPrimary(input: {
  title?: string | null;
  documentType?: string | null;
  fileName?: string | null;
  tipoDocumentoId?: number | null;
}) {
  const merged = [
    input.title,
    input.documentType,
    input.fileName,
    input.tipoDocumentoId
  ]
    .map((value) => String(value ?? "").toLowerCase())
    .join(" ");

  const role = classifyDocumentRole({
    fileName: [input.title, input.documentType, input.fileName].filter(Boolean).join(" "),
    url: input.fileName
  });
  let score = Math.round(role.confidence * 100);

  if (role.role === "main_edital") {
    score += 100;
  }

  if (/\bedital\b/i.test(String(input.documentType ?? ""))) {
    score += 40;
  }

  if (role.role === "termo_referencia") {
    score += 80;
  }

  if (role.role === "etp") {
    score += 60;
  }

  if (role.role === "technical_annex" || role.role === "item_spreadsheet") {
    score += 45;
  }

  if (role.role === "aviso" || role.role === "extrato") {
    score -= 45;
  }

  if (/ato\s+autorizador|autoriza[cç][aã]o/i.test(merged)) {
    score += 40;
  }

  if (input.tipoDocumentoId === 2) {
    score += 25;
  }

  if (/\.pdf\b/i.test(merged)) {
    score += 12;
  }

  if (/\.zip\b/i.test(merged)) {
    score += 8;
  }

  return score;
}

export async function persistPncpAttachments(input: {
  editalId: string;
  files: PncpAttachmentInput[];
}) {
  const now = new Date().toISOString();
  const existing = await readPncpAttachmentCollection(input.editalId);
  const existingByUrl = new Map(
    (existing?.attachments ?? []).map((attachment) => [attachment.downloadUrl, attachment])
  );
  const seenUrls = new Set<string>();
  const attachments: PncpPersistedAttachment[] = [];

  input.files.forEach((file, index) => {
    const downloadUrl = normalizeSafeExternalUrl(file.url);

    if (!downloadUrl || seenUrls.has(downloadUrl)) {
      return;
    }

    seenUrls.add(downloadUrl);

    const originalName = file.titulo?.trim() || `arquivo-${file.sequencialDocumento ?? index + 1}.bin`;
    const sanitizedName = sanitizePncpAttachmentFileName(originalName);
    const priority = scorePncpAttachmentForPrimary({
      title: file.titulo,
      documentType: file.tipoDocumentoNome,
      fileName: originalName,
      tipoDocumentoId: file.tipoDocumentoId
    });
    const existingAttachment = existingByUrl.get(downloadUrl);

    if (originalName !== sanitizedName) {
      attachmentStoreLogger.info("filenameSanitized", {
        editalId: input.editalId,
        originalName,
        sanitizedName
      });
    }

    attachments.push({
      id: existingAttachment?.id ?? `${input.editalId}:${file.sequencialDocumento ?? index + 1}:${index}`,
      editalId: input.editalId,
      originalName,
      sanitizedName,
      label: file.titulo ?? null,
      documentType: file.tipoDocumentoNome ?? null,
      documentTypeId: file.tipoDocumentoId ?? null,
      downloadUrl,
      mimeType: file.mimeType ?? existingAttachment?.mimeType ?? null,
      isPrimary: false,
      priority,
      storageKey: existingAttachment?.storageKey ?? null,
      filePath: existingAttachment?.filePath ?? null,
      uploadedDocumentId: existingAttachment?.uploadedDocumentId ?? null,
      downloadStatus: existingAttachment?.downloadStatus ?? "LISTED",
      lastError: existingAttachment?.lastError ?? null,
      listedAt: existingAttachment?.listedAt ?? now,
      updatedAt: now
    });
  });

  attachments.sort((left, right) => right.priority - left.priority);
  const primary = attachments[0] ?? null;
  const normalizedAttachments = attachments.map((attachment) => ({
    ...attachment,
    isPrimary: primary ? attachment.id === primary.id : false
  }));
  const collection: PncpAttachmentCollection = {
    editalId: input.editalId,
    primaryAttachmentId: primary?.id ?? null,
    attachments: normalizedAttachments,
    updatedAt: now
  };

  await prisma.radarSearchCache.upsert({
    where: {
      cacheKey: cacheKeyFor(input.editalId)
    },
    update: {
      payload: toPrismaJsonValue(collection) as Prisma.InputJsonValue,
      itemCount: normalizedAttachments.length,
      expiresAt: new Date(Date.now() + persistentAttachmentTtlMs)
    },
    create: {
      cacheKey: cacheKeyFor(input.editalId),
      ufScope: "PNCP_ATTACHMENTS",
      modalityScope: "ALL",
      daysBack: 0,
      itemCount: normalizedAttachments.length,
      payload: toPrismaJsonValue(collection) as Prisma.InputJsonValue,
      expiresAt: new Date(Date.now() + persistentAttachmentTtlMs)
    }
  });

  attachmentStoreLogger.info("attachmentsPersisted", {
    editalId: input.editalId,
    attachmentsPersisted: normalizedAttachments.length,
    primaryAttachmentChosen: primary
      ? {
          id: primary.id,
          originalName: primary.originalName,
          sanitizedName: primary.sanitizedName,
          documentUrl: primary.downloadUrl,
          priority: primary.priority
        }
      : null
  });

  return collection;
}

export async function readPncpAttachmentCollection(editalId: string) {
  const cached = await prisma.radarSearchCache.findUnique({
    where: {
      cacheKey: cacheKeyFor(editalId)
    }
  });

  if (!cached || !cached.payload || typeof cached.payload !== "object" || Array.isArray(cached.payload)) {
    return null;
  }

  const payload = cached.payload as Partial<PncpAttachmentCollection>;

  if (!Array.isArray(payload.attachments)) {
    return null;
  }

  return payload as PncpAttachmentCollection;
}

export async function updatePncpAttachmentDownloadState(input: {
  editalId: string;
  downloadUrl: string;
  status: PncpAttachmentDownloadStatus;
  storageKey?: string | null;
  filePath?: string | null;
  uploadedDocumentId?: string | null;
  mimeType?: string | null;
  error?: string | null;
}) {
  const collection = await readPncpAttachmentCollection(input.editalId);

  if (!collection) {
    return null;
  }

  const now = new Date().toISOString();
  const attachments = collection.attachments.map((attachment) =>
    attachment.downloadUrl === input.downloadUrl
      ? {
          ...attachment,
          downloadStatus: input.status,
          storageKey: input.storageKey ?? attachment.storageKey,
          filePath: input.filePath ?? attachment.filePath,
          uploadedDocumentId: input.uploadedDocumentId ?? attachment.uploadedDocumentId,
          mimeType: input.mimeType ?? attachment.mimeType,
          lastError: input.error ?? null,
          updatedAt: now
        }
      : attachment
  );
  const updated: PncpAttachmentCollection = {
    ...collection,
    attachments,
    updatedAt: now
  };

  await prisma.radarSearchCache.update({
    where: {
      cacheKey: cacheKeyFor(input.editalId)
    },
    data: {
      payload: toPrismaJsonValue(updated) as Prisma.InputJsonValue,
      itemCount: attachments.length,
      expiresAt: new Date(Date.now() + persistentAttachmentTtlMs)
    }
  });

  return updated;
}

export function choosePrimaryPncpAttachment(collection: PncpAttachmentCollection | null) {
  if (!collection) {
    return null;
  }

  return (
    collection.attachments.find((attachment) => attachment.isPrimary) ??
    collection.attachments.slice().sort((left, right) => right.priority - left.priority)[0] ??
    null
  );
}

function cacheKeyFor(editalId: string) {
  return `${cacheKeyPrefix}${editalId.trim()}`;
}
