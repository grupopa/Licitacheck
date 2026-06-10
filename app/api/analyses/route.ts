import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { newAnalysisSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { createAnalysis } from "@/server/services/analysis-service";
import { createUserNotification } from "@/server/services/notifications/user-notification-service";

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const payload = newAnalysisSchema.parse(await request.json());
    const analysis = await createAnalysis(user.id, payload);

    await createUserNotification({
      userId: user.id,
      type: "ANALYSIS_CREATED",
      title: "Analise de concorrente criada",
      message: `O caso ${payload.caseName} foi criado e ja possui analise inicial.`,
      linkUrl: `/analyses/${analysis.id}`
    });
    await createUserNotification({
      userId: user.id,
      type: "ANALYSIS_UPDATED",
      title: "Analise inicial pronta",
      message: "A leitura inicial desta analise ja pode ser revisada pela equipe.",
      linkUrl: `/analyses/${analysis.id}`
    });

    revalidatePath("/dashboard");
    revalidatePath("/analyses");

    return NextResponse.json({ analysisId: analysis.id }, { status: 201 });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/analyses",
      fallbackMessage: "Falha ao criar a análise."
    });
  }
}
