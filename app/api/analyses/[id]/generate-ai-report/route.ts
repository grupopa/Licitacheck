import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { isAppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import { generateAiOnlyReport, refreshReport } from "@/server/services/analysis-service";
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

    let degraded = false;
    let warning: string | null = null;
    try {
      await generateAiOnlyReport(user.id, id);
    } catch (error) {
      if (isAppError(error) && error.code === "AI_REPORT_UNAVAILABLE") {
        await refreshReport(user.id, id, {
          aiMode: "DEFAULT",
          requireAiInsight: false
        });
        degraded = true;
        warning =
          "IA indisponível no momento. Geramos um relatório em modo de contingência com os dados consolidados.";
      } else {
        throw error;
      }
    }
    const analysisPathPrefix =
      analysisSummary?.kind === "OPPORTUNITY_SCOUT" ? "/opportunities" : "/analyses";

    await createUserNotification({
      userId: user.id,
      type: "REPORT_READY",
      title: degraded ? "Relatório atualizado em contingência" : "Relatório IA gerado",
      message: analysisSummary
        ? degraded
          ? `Relatório de ${analysisSummary.caseName} atualizado sem IA externa por indisponibilidade temporária do provedor.`
          : `Relatório IA de ${analysisSummary.caseName} atualizado com sucesso.`
        : degraded
          ? "Relatório atualizado sem IA externa por indisponibilidade temporária do provedor."
          : "Relatório IA atualizado com sucesso.",
      linkUrl: `${analysisPathPrefix}/${id}/report`
    });

    revalidatePath("/dashboard");
    revalidatePath("/reports");
    revalidatePath(`/analyses/${id}`);
    revalidatePath(`/analyses/${id}/report`);
    revalidatePath(`/opportunities/${id}`);
    revalidatePath(`/opportunities/${id}/report`);
    revalidatePath("/opportunities");

    return NextResponse.json({ ok: true, degraded, warning });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/analyses/[id]/generate-ai-report",
      fallbackMessage: "Falha ao gerar relatório IA.",
      context: {
        analysisId: id
      }
    });
  }
}
