import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { updateDocumentSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { updateDocumentCategory } from "@/server/services/analysis-service";

type Params = {
  params: Promise<{
    id: string;
    documentId: string;
  }>;
};

export async function PATCH(request: Request, { params }: Params) {
  const { id, documentId } = await params;

  try {
    const user = await requireCurrentUserForApi(request);
    const payload = updateDocumentSchema.parse(await request.json());

    await updateDocumentCategory({
      userId: user.id,
      analysisId: id,
      documentId,
      category: payload.category
    });

    revalidatePath(`/analyses/${id}`);
    revalidatePath(`/analyses/${id}/report`);
    revalidatePath(`/opportunities/${id}`);
    revalidatePath(`/opportunities/${id}/report`);
    revalidatePath("/opportunities");
    revalidatePath("/reports");
    revalidatePath("/dashboard");

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "PATCH /api/analyses/[id]/documents/[documentId]",
      fallbackMessage: "Falha ao atualizar a categoria do documento.",
      context: {
        analysisId: id,
        documentId
      }
    });
  }
}
