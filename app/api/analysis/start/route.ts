import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { analysisStartSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/logging/logger";
import { createUserNotification } from "@/server/services/notifications/user-notification-service";
import { getRadarAnalysisStatus, startRadarOpportunityAnalysis } from "@/server/services/radar/radar-opportunity-service";

const routeLogger = logger.child({
  scope: "api",
  route: "POST /api/analysis/start"
});

export async function POST(request: Request) {
  const startedAt = Date.now();
  try {
    const user = await requireCurrentUserForApi(request);
    const payload = analysisStartSchema.parse(await request.json());

    routeLogger.info("Starting explicit edital analysis request.", {
      userId: user.id,
      numeroControlePNCP: payload.numeroControlePNCP,
      pncpId: payload.pncpId,
      ano: payload.ano,
      sequencialCompra: payload.sequencialCompra,
      sequencialArquivo: payload.sequencialArquivo,
      reanalyze: payload.reanalyze
    });

    const result = await startRadarOpportunityAnalysis({
      userId: user.id,
      numeroControlePNCP: payload.numeroControlePNCP,
      pncpId: payload.pncpId,
      ano: payload.ano,
      sequencialCompra: payload.sequencialCompra,
      sequencialArquivo: payload.sequencialArquivo,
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
      revalidatePath(`/opportunities/${result.analysisId}`);
    }

    const statusDetail = result.analysisId
      ? await getRadarAnalysisStatus({
          userId: user.id,
          analysisId: result.analysisId
        }, { allowReconcile: false }).catch(() => null)
      : null;

    const responseBody = {
      success: true,
      editalId: result.editalId,
      analysisId: result.analysisId,
      analysisRunId: statusDetail?.analysisRunId ?? null,
      jobId: statusDetail?.jobId ?? null,
      status: result.status === "ANALYZED"
        ? (statusDetail?.professionalReport ? "completed" : "processing")
        : "processing",
      pipelineStatus: result.status,
      reportSource: statusDetail?.reportSource ?? null,
      message: result.message
    };

    routeLogger.info("Explicit edital analysis request finished.", {
      userId: user.id,
      numeroControlePNCP: payload.numeroControlePNCP,
      analysisId: result.analysisId,
      pipelineStatus: result.status,
      lifecycleStatus: responseBody.status,
      durationMs: Date.now() - startedAt
    });

    return NextResponse.json(responseBody);
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/analysis/start",
      fallbackMessage: "Falha ao enviar edital para análise."
    });
  }
}
