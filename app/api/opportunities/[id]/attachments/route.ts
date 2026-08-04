import { NextResponse } from "next/server";
import { requireCurrentUser } from "@/server/auth/session";
import { prisma } from "@/server/infra/database/db";
import { fileStorage } from "@/server/services/storage/file-storage";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireCurrentUser();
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
    console.error("[API] Erro ao buscar anexos:", error);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireCurrentUser();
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

    // Upload do arquivo
    const buffer = Buffer.from(await file.arrayBuffer());
    const { storagePath } = await fileStorage.save({
      analysisId: id,
      originalName: file.name,
      buffer
    });

    // Criar UploadedDocument primeiro
    const uploadedDoc = await prisma.uploadedDocument.create({
      data: {
        analysisId: id,
        originalName: file.name,
        storagePath: storagePath,
        mimeType: file.type,
        fileSizeBytes: file.size,
        bucket: "EDITAL"
      }
    });

    // Criar EditalFile vinculado
    const attachment = await prisma.editalFile.create({
      data: {
        analysisId: id,
        uploadedDocumentId: uploadedDoc.id,
        originalName: file.name,
        storagePath: storagePath,
        mimeType: file.type,
        fileSizeBytes: file.size
      }
    });

    return NextResponse.json({ attachment });
  } catch (error) {
    console.error("[API] Erro ao enviar anexo:", error);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireCurrentUser();
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const attachmentId = searchParams.get("attachmentId");

    if (!attachmentId) {
      return NextResponse.json({ error: "ID do anexo não fornecido" }, { status: 400 });
    }

    const analysis = await prisma.analysis.findFirst({
      where: { id, userId: user.id }
    });

    if (!analysis) {
      return NextResponse.json({ error: "Análise não encontrada" }, { status: 404 });
    }

    await prisma.editalFile.delete({
      where: { id: attachmentId }
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[API] Erro ao deletar anexo:", error);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}
