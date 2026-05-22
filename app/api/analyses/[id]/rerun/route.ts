import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/logging/logger";
import { rerunAnalysis } from "@/server/services/analysis-service";
import { createUserNotification } from "@/server/services/notifications/user-notification-service";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  const routeLogger = logger.child({
    scope: "api",
    route: "POST /api/analyses/[id]/rerun",
    editalId: id,
    analysisId: id
  });

  routeLogger.info("Starting analysis rerun route.", {
    editalId: id
  });

  try {
    const user = await requireCurrentUserForApi(request);
    routeLogger.info("Analysis rerun route received authenticated user.", {
      editalId: id,
      userId: user.id
    });

    const analysisSummary = await prisma.analysis.findFirst({
      where: {
        id,
        userId: user.id
      },
      select: {
        kind: true,
        caseName: true
      }
    });

    routeLogger.info("Analysis rerun route loaded edital summary.", {
      editalId: id,
      userId: user.id,
      found: Boolean(analysisSummary),
      kind: analysisSummary?.kind ?? null,
      caseName: analysisSummary?.caseName ?? null
    });

    await rerunAnalysis(user.id, id);
    const analysisPathPrefix =
      analysisSummary?.kind === "OPPORTUNITY_SCOUT" ? "/opportunities" : "/analyses";
    const reportSuffix = analysisSummary?.kind === "OPPORTUNITY_SCOUT" ? "" : "/report";

    await createUserNotification({
      userId: user.id,
      type: "ANALYSIS_UPDATED",
      title: "Analise reprocessada",
      message: analysisSummary
        ? `A analise ${analysisSummary.caseName} foi reprocessada com sucesso.`
        : "Uma analise foi reprocessada com sucesso.",
      linkUrl: `${analysisPathPrefix}/${id}`
    });
    await createUserNotification({
      userId: user.id,
      type: "REPORT_READY",
      title: "Relatorio atualizado",
      message: "A nova versao do relatorio ja esta pronta para revisao.",
      linkUrl: `${analysisPathPrefix}/${id}${reportSuffix}`
    });

    revalidatePath("/dashboard");
    revalidatePath("/reports");
    revalidatePath(`/analyses/${id}`);
    revalidatePath(`/analyses/${id}/report`);
    revalidatePath(`/opportunities/${id}`);
    revalidatePath(`/opportunities/${id}/report`);
    revalidatePath("/opportunities");

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/analyses/[id]/rerun",
      fallbackMessage: "Falha ao reprocessar a análise.",
      context: {
        analysisId: id
      }
    });
  }
}
