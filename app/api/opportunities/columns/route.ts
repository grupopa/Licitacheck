import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { createOpportunityPipelineColumnSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { createOpportunityPipelineColumn } from "@/server/services/opportunity/opportunity-pipeline-column-service";

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const payload = createOpportunityPipelineColumnSchema.parse(await request.json());

    const column = await createOpportunityPipelineColumn({
      userId: user.id,
      title: payload.title,
      description: payload.description || null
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
      route: "POST /api/opportunities/columns",
      fallbackMessage: "Falha ao criar coluna do kanban."
    });
  }
}
