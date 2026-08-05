import { NextResponse } from "next/server";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { prisma } from "@/server/infra/database/db";
import { fileStorage } from "@/server/services/storage/file-storage";
import { assertUploadBufferAllowed, resolveAllowedUploadMimeType } from "@/server/services/storage/upload-security";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireCurrentUserForApi(request);
    const { id } = await params;

    const analysis = await prisma.analysis.findFirst({
      where: { id, userId: user.id }
    });

    if (!analysis) {
      return NextResponse.json({ error: "Análise não encontrada" }, { status: 404 });
    }

    const attachments = await prisma.editalFile.findMany({
      where: { analysisId: id },
      select: {
        id: true,
        originalName: true,
        mimeType: true,
        fileSizeBytes: true,
        storagePath: true,
        createdAt: true
      },
      orderBy: { createdAt: "desc" }
    });

    return NextResponse.json({ attachments });
  } catch (error) {
    return handleApiRouteError({ error, route: "GET /api/opportunities/[id]/attachments", fallbackMessage: "Erro ao buscar anexos" });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireCurrentUserForApi(request);
    const { id } = await params;

    const analysis = await prisma.analysis.findFirst({
      where: { id, userId: user.id }
    });

    if (!analysis) {
      return NextResponse.json({ error: "Análise não encontrada" }, { status: 404 });
    }

    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "Arquivo não fornecido" }, { status: 400 });
    }

    const mimeType = resolveAllowedUploadMimeType(file);
    const buffer = Buffer.from(await file.arrayBuffer());
    assertUploadBufferAllowed(file.name, mimeType, buffer);

    const uploadedDoc = await prisma.uploadedDocument.create({
      data: {
        analysisId: id,
        originalName: file.name,
        storagePath: "",
        mimeType,
        bucket: "EDITAL",
        category: "UNKNOWN",
        extractionStatus: "PENDING",
        classificationConfidence: 0,
        fileSizeBytes: file.size
      }
    });

    const { storagePath } = await fileStorage.save({
      analysisId: id,
      originalName: file.name,
      buffer
    });

    await prisma.uploadedDocument.update({
      where: { id: uploadedDoc.id },
      data: { storagePath }
    });

    const attachment = await prisma.editalFile.create({
      data: {
        analysisId: id,
        uploadedDocumentId: uploadedDoc.id,
        originalName: file.name,
        storagePath,
        mimeType,
        fileSizeBytes: file.size
      }
    });

    return NextResponse.json({ attachment }, { status: 201 });
  } catch (error) {
    return handleApiRouteError({ error, route: "POST /api/opportunities/[id]/attachments", fallbackMessage: "Erro ao enviar anexo" });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireCurrentUserForApi(request);
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const attachmentId = searchParams.get("attachmentId");

    if (!attachmentId) {
      return NextResponse.json({ error: "attachmentId é obrigatório" }, { status: 400 });
    }

    const attachment = await prisma.editalFile.findFirst({
      where: { id: attachmentId, analysisId: id },
      select: { id: true, storagePath: true }
    });

    if (!attachment) {
      return NextResponse.json({ error: "Anexo não encontrado" }, { status: 404 });
    }

    await fileStorage.remove(attachment.storagePath);
    await prisma.editalFile.delete({ where: { id: attachment.id } });

    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiRouteError({ error, route: "DELETE /api/opportunities/[id]/attachments", fallbackMessage: "Erro ao deletar anexo" });
  }
}
