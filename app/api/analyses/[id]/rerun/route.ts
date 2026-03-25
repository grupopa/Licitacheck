import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { handleApiRouteError } from "@/server/http/api-response";
import { rerunAnalysis } from "@/server/services/analysis-service";
import { createUserNotification } from "@/server/services/notifications/user-notification-service";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const user = await requireCurrentUserForApi(request);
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
    await rerunAnalysis(user.id, id);
    const analysisPathPrefix =
      analysisSummary?.kind === "OPPORTUNITY_SCOUT" ? "/opportunities" : "/analyses";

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
      linkUrl: `${analysisPathPrefix}/${id}/report`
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
