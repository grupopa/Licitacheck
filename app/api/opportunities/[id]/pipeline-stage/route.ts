import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { updateOpportunityPipelineStageSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { updateOpportunityPipelineStage } from "@/server/services/analysis-service";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const user = await requireCurrentUserForApi(request);
    const payload = updateOpportunityPipelineStageSchema.parse(await request.json());

    await updateOpportunityPipelineStage({
      userId: user.id,
      analysisId: id,
      stage: payload.stage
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
      route: "PATCH /api/opportunities/[id]/pipeline-stage",
      fallbackMessage: "Falha ao atualizar etapa da oportunidade.",
      context: {
        analysisId: id
      }
    });
  }
}
