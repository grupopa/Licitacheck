import { prisma } from "@/server/infra/database/db";
import { fileStorage } from "@/server/services/storage/file-storage";
import { assertUploadBufferAllowed, resolveAllowedUploadMimeType } from "@/server/services/storage/upload-security";
import { AppError } from "@/server/errors/app-error";
import type {
  DriveFileItem,
  DriveFilters,
  DriveQualificationFileItem,
  DriveAnalysisFileItem,
  DriveUploadInput
} from "@/types/drive";

export async function listDriveFiles(
  userId: string,
  filters: DriveFilters = {}
): Promise<{ items: DriveFileItem[]; total: number }> {
  const [analysisDocs, qualificationDocs] = await Promise.all([
    prisma.uploadedDocument.findMany({
      where: { analysis: { userId } },
      include: { analysis: { select: { pncpVisibleTitle: true, caseName: true } } },
      orderBy: { uploadedAt: "desc" }
    }),
    prisma.companyQualificationDocument.findMany({
      where: { userId },
      orderBy: { uploadedAt: "desc" }
    })
  ]);

  const analysisItems: DriveAnalysisFileItem[] = analysisDocs.map((doc) => ({
    source: "analysis" as const,
    id: doc.id,
    originalName: doc.originalName,
    storagePath: doc.storagePath,
    mimeType: doc.mimeType,
    bucket: doc.bucket,
    category: doc.category,
    extractionStatus: doc.extractionStatus,
    classificationConfidence: doc.classificationConfidence,
    fileSizeBytes: doc.fileSizeBytes,
    uploadedAt: doc.uploadedAt.toISOString(),
    opportunityTitle: doc.analysis?.pncpVisibleTitle ?? doc.analysis?.caseName ?? null
  }));

  // CompanyQualificationDocument doesn't have a bucket field — synthesize QUALIFICACAO
  const qualificationItems: DriveQualificationFileItem[] = qualificationDocs.map((doc) => ({
    source: "qualification" as const,
    id: doc.id,
    originalName: doc.originalName,
    storagePath: doc.storagePath,
    mimeType: doc.mimeType,
    bucket: "QUALIFICACAO",
    category: doc.category,
    fileSizeBytes: doc.fileSizeBytes,
    uploadedAt: doc.uploadedAt.toISOString(),
    opportunityTitle: null
  }));

  let items: DriveFileItem[] = [...analysisItems, ...qualificationItems];

  if (filters.source === "analysis") {
    items = items.filter((i): i is DriveAnalysisFileItem => i.source === "analysis");
  } else if (filters.source === "qualification") {
    items = items.filter((i): i is DriveQualificationFileItem => i.source === "qualification");
  }

  if (filters.bucket) {
    items = items.filter((i) => i.bucket === filters.bucket);
  }

  if (filters.category) {
    items = items.filter((i) => i.category === filters.category);
  }

  if (filters.extractionStatus) {
    items = items.filter(
      (i) => i.source === "analysis" && i.extractionStatus === filters.extractionStatus
    );
  }

  if (filters.search) {
    const search = filters.search.toLowerCase();
    items = items.filter((i) => i.originalName.toLowerCase().includes(search));
  }

  return { items, total: items.length };
}

export async function uploadDriveFile(
  userId: string,
  input: DriveUploadInput
): Promise<DriveQualificationFileItem> {
  const { file, bucket, category } = input;

  const mimeType = resolveAllowedUploadMimeType(file);
  const buffer = Buffer.from(await file.arrayBuffer());
  assertUploadBufferAllowed(file.name, mimeType, buffer);

  const { storagePath } = await fileStorage.save({
    analysisId: "drive",
    originalName: file.name,
    buffer
  });

  const doc = await prisma.companyQualificationDocument.create({
    data: {
      userId,
      originalName: file.name,
      storagePath,
      mimeType,
      category: category ?? "UNKNOWN",
      fileSizeBytes: file.size
    }
  });

  return {
    source: "qualification",
    id: doc.id,
    originalName: doc.originalName,
    storagePath: doc.storagePath,
    mimeType: doc.mimeType,
    bucket,
    category: doc.category,
    fileSizeBytes: doc.fileSizeBytes,
    uploadedAt: doc.uploadedAt.toISOString(),
    opportunityTitle: null
  };
}

export async function deleteDriveFile(
  userId: string,
  id: string,
  source: "analysis" | "qualification"
): Promise<void> {
  if (source === "analysis") {
    const doc = await prisma.uploadedDocument.findFirst({
      where: { id, analysis: { userId } },
      select: { id: true, storagePath: true }
    });
    if (!doc) throw new AppError({ message: "Documento não encontrado", code: "NOT_FOUND", statusCode: 404 });

    await fileStorage.remove(doc.storagePath);
    await prisma.uploadedDocument.delete({ where: { id: doc.id } });
  } else {
    const doc = await prisma.companyQualificationDocument.findFirst({
      where: { id, userId },
      select: { id: true, storagePath: true }
    });
    if (!doc) throw new AppError({ message: "Documento não encontrado", code: "NOT_FOUND", statusCode: 404 });

    await fileStorage.remove(doc.storagePath);
    await prisma.companyQualificationDocument.delete({ where: { id: doc.id } });
  }
}

export async function getDriveFileForDownload(
  userId: string,
  id: string,
  source: "analysis" | "qualification"
): Promise<{ buffer: Buffer; originalName: string; mimeType: string }> {
  if (source === "analysis") {
    const doc = await prisma.uploadedDocument.findFirst({
      where: { id, analysis: { userId } },
      select: { storagePath: true, originalName: true, mimeType: true }
    });
    if (!doc) throw new AppError({ message: "Documento não encontrado", code: "NOT_FOUND", statusCode: 404 });

    const buffer = await fileStorage.read(doc.storagePath);
    return { buffer, originalName: doc.originalName, mimeType: doc.mimeType };
  } else {
    const doc = await prisma.companyQualificationDocument.findFirst({
      where: { id, userId },
      select: { storagePath: true, originalName: true, mimeType: true }
    });
    if (!doc) throw new AppError({ message: "Documento não encontrado", code: "NOT_FOUND", statusCode: 404 });

    const buffer = await fileStorage.read(doc.storagePath);
    return { buffer, originalName: doc.originalName, mimeType: doc.mimeType };
  }
}
