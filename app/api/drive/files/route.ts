import { NextResponse } from "next/server";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { listDriveFiles, uploadDriveFile } from "@/server/services/drive/drive-service";
import type { DocumentBucket, DocumentCategory } from "@prisma/client";

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const { searchParams } = new URL(request.url);

    const filters = {
      search: searchParams.get("search") || undefined,
      bucket: (searchParams.get("bucket") as DocumentBucket) || undefined,
      category: (searchParams.get("category") as DocumentCategory) || undefined,
      extractionStatus: searchParams.get("extractionStatus") as "PENDING" | "EXTRACTED" | "FAILED" | "MANUAL_REVIEW" | undefined,
      source: (searchParams.get("source") as "analysis" | "qualification") || undefined
    };

    const result = await listDriveFiles(user.id, filters);
    return NextResponse.json(result);
  } catch (error) {
    console.error("[Drive] GET error:", error);
    if (error instanceof Error && "statusCode" in error) throw error;
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const bucket = formData.get("bucket") as DocumentBucket | null;
    const category = formData.get("category") as DocumentCategory | null;

    if (!file) {
      return NextResponse.json({ error: "Arquivo não fornecido" }, { status: 400 });
    }
    if (!bucket) {
      return NextResponse.json({ error: "Bucket não fornecido" }, { status: 400 });
    }

    const result = await uploadDriveFile(user.id, { file, bucket, category: category ?? undefined });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    console.error("[Drive] POST error:", error);
    if (error instanceof Error && "statusCode" in error) throw error;
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}
