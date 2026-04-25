import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { createOpportunityManualCardSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { createOpportunityPipelineManualCard } from "@/server/services/opportunity/opportunity-pipeline-manual-card-service";

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const payload = createOpportunityManualCardSchema.parse(await request.json());

    const card = await createOpportunityPipelineManualCard({
      userId: user.id,
      title: payload.title,
      description: payload.description || null,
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
      route: "POST /api/opportunities/manual-cards",
      fallbackMessage: "Falha ao criar card manual do pipeline."
    });
  }
}
