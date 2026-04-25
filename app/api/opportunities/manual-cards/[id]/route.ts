import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { updateOpportunityManualCardSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  deleteOpportunityPipelineManualCard,
  updateOpportunityPipelineManualCard
} from "@/server/services/opportunity/opportunity-pipeline-manual-card-service";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const user = await requireCurrentUserForApi(request);
    const payload = updateOpportunityManualCardSchema.parse(await request.json());

    const card = await updateOpportunityPipelineManualCard({
      userId: user.id,
      cardId: id,
      title: payload.title,
      description: payload.description === undefined ? undefined : payload.description || null,
      columnId: payload.columnId
    });

    revalidatePath("/dashboard");
    revalidatePath("/opportunities");

    return NextResponse.json({
      ok: true,
      card
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "PATCH /api/opportunities/manual-cards/[id]",
      fallbackMessage: "Falha ao atualizar card manual do pipeline.",
      context: {
        cardId: id
      }
    });
  }
}

export async function DELETE(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const user = await requireCurrentUserForApi(request);

    await deleteOpportunityPipelineManualCard({
      userId: user.id,
      cardId: id
    });

    revalidatePath("/dashboard");
    revalidatePath("/opportunities");

    return NextResponse.json({
      ok: true
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "DELETE /api/opportunities/manual-cards/[id]",
      fallbackMessage: "Falha ao excluir card manual do pipeline.",
      context: {
        cardId: id
      }
    });
  }
}
