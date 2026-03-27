import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { deleteOpportunityAnalysis } from "@/server/services/analysis-service";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function DELETE(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const user = await requireCurrentUserForApi(request);

    await deleteOpportunityAnalysis({
      userId: user.id,
      analysisId: id
    });

    revalidatePath("/dashboard");
    revalidatePath("/reports");
    revalidatePath("/opportunities");
    revalidatePath(`/opportunities/${id}`);
    revalidatePath(`/opportunities/${id}/report`);

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "DELETE /api/opportunities/[id]",
      fallbackMessage: "Falha ao excluir oportunidade.",
      context: {
        analysisId: id
      }
    });
  }
}
