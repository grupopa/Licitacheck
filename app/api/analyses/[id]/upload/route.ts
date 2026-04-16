import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { uploadDocumentSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { uploadDocuments } from "@/server/services/analysis-service";
import { assertUploadBatchAllowed } from "@/server/services/storage/upload-security";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const user = await requireCurrentUserForApi(request);
    const formData = await request.formData();
    const files = formData
      .getAll("files")
      .filter((value): value is File => value instanceof File);
    const parsed = uploadDocumentSchema.parse({
      bucket: formData.get("bucket")
    });

    assertUploadBatchAllowed(files);

    const uploaded = await uploadDocuments({
      userId: user.id,
      analysisId: id,
      bucket: parsed.bucket,
      files
    });

    revalidatePath("/dashboard");
    revalidatePath("/reports");
    revalidatePath(`/analyses/${id}`);
    revalidatePath(`/analyses/${id}/report`);
    revalidatePath(`/opportunities/${id}`);
    revalidatePath(`/opportunities/${id}/report`);
    revalidatePath("/opportunities");

    return NextResponse.json({
      queued: uploaded.length,
      uploaded: uploaded.map((item) => item.id),
      processing: "ASYNC_QUEUE"
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/analyses/[id]/upload",
      fallbackMessage: "Falha no upload dos documentos.",
      context: {
        analysisId: id
      }
    });
  }
}
