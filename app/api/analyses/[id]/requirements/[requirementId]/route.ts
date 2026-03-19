import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { updateRequirementSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { updateRequirement } from "@/server/services/analysis-service";

type Params = {
  params: Promise<{
    id: string;
    requirementId: string;
  }>;
};

export async function PATCH(request: Request, { params }: Params) {
  const { id, requirementId } = await params;

  try {
    const user = await requireCurrentUserForApi(request);
    const payload = updateRequirementSchema.parse(await request.json());

    await updateRequirement({
      userId: user.id,
      analysisId: id,
      requirementId,
      title: payload.title,
      description: payload.description,
      category: payload.category,
      isRequired: payload.isRequired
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
      route: "PATCH /api/analyses/[id]/requirements/[requirementId]",
      fallbackMessage: "Falha ao atualizar o requisito.",
      context: {
        analysisId: id,
        requirementId
      }
    });
  }
}
