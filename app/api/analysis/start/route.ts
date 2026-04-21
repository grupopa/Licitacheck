import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { analysisStartSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/logging/logger";
import { createUserNotification } from "@/server/services/notifications/user-notification-service";
import { startRadarOpportunityAnalysis } from "@/server/services/radar/radar-opportunity-service";

const routeLogger = logger.child({
  scope: "api",
  route: "POST /api/analysis/start"
});

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const payload = analysisStartSchema.parse(await request.json());

    routeLogger.info("Starting explicit edital analysis request.", {
      userId: user.id,
      editalId: payload.editalId,
      reanalyze: payload.reanalyze
    });

    const result = await startRadarOpportunityAnalysis({
      userId: user.id,
      editalId: payload.editalId,
      reanalyze: payload.reanalyze
    });

    if (result.analysisId && result.status === "PROCESSING") {
      await createUserNotification({
        userId: user.id,
        type: "RADAR_IMPORTED",
        title: payload.reanalyze ? "Edital reenviado para análise" : "Edital enviado para análise",
        message: result.message,
        linkUrl: `/opportunities/${result.analysisId}`
      });
    }

    revalidatePath("/dashboard");
    revalidatePath("/radar");
    revalidatePath("/opportunities");
    if (result.analysisId) {
      revalidatePath(`/opportunities/${result.analysisId}`);
      revalidatePath(`/opportunities/${result.analysisId}/report`);
    }

    return NextResponse.json(result);
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/analysis/start",
      fallbackMessage: "Falha ao enviar edital para análise."
    });
  }
}
