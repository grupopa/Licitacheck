import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { updateOpportunityPipelineColumnSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  deleteOpportunityPipelineColumn,
  updateOpportunityPipelineColumn
} from "@/server/services/opportunity/opportunity-pipeline-column-service";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const user = await requireCurrentUserForApi(request);
    const payload = updateOpportunityPipelineColumnSchema.parse(await request.json());

    const column = await updateOpportunityPipelineColumn({
      userId: user.id,
      columnId: id,
      title: payload.title,
      description: payload.description === undefined ? undefined : payload.description || null,
      direction: payload.direction
    });

    revalidatePath("/dashboard");
    revalidatePath("/opportunities");

    return NextResponse.json({
      ok: true,
      column
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "PATCH /api/opportunities/columns/[id]",
      fallbackMessage: "Falha ao atualizar coluna do kanban.",
      context: {
        columnId: id
      }
    });
  }
}

export async function DELETE(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const user = await requireCurrentUserForApi(request);

    await deleteOpportunityPipelineColumn({
      userId: user.id,
      columnId: id
    });

    revalidatePath("/dashboard");
    revalidatePath("/opportunities");

    return NextResponse.json({
      ok: true
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "DELETE /api/opportunities/columns/[id]",
      fallbackMessage: "Falha ao excluir coluna do kanban.",
      context: {
        columnId: id
      }
    });
  }
}
