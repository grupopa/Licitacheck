import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { newOpportunityAnalysisSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { createOpportunityAnalysis } from "@/server/services/analysis-service";
import { createUserNotification } from "@/server/services/notifications/user-notification-service";

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const payload = newOpportunityAnalysisSchema.parse(await request.json());
    const analysis = await createOpportunityAnalysis(user.id, payload);

    await createUserNotification({
      userId: user.id,
      type: "ANALYSIS_CREATED",
      title: "Analise criada",
      message: `O caso ${payload.caseName} foi registrado com sucesso.`,
      linkUrl: `/opportunities/${analysis.id}`
    });
    await createUserNotification({
      userId: user.id,
      type: "ANALYSIS_UPDATED",
      title: "Analise inicial pronta",
      message: "A leitura inicial já está disponível para revisão.",
      linkUrl: `/opportunities/${analysis.id}`
    });

    revalidatePath("/dashboard");
    revalidatePath("/analyses");
    revalidatePath("/opportunities");

    return NextResponse.json({ analysisId: analysis.id }, { status: 201 });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/opportunities",
      fallbackMessage: "Falha ao criar a análise de licitação."
    });
  }
}
