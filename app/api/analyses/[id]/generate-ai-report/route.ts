import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { handleApiRouteError } from "@/server/http/api-response";
import { generateAiOnlyReport } from "@/server/services/analysis-service";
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

    await generateAiOnlyReport(user.id, id);
    const analysisPathPrefix =
      analysisSummary?.kind === "OPPORTUNITY_SCOUT" ? "/opportunities" : "/analyses";

    await createUserNotification({
      userId: user.id,
      type: "REPORT_READY",
      title: "Relatorio IA gerado",
      message: analysisSummary
        ? `Relatorio IA de ${analysisSummary.caseName} atualizado com sucesso.`
        : "Relatorio IA atualizado com sucesso.",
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
      route: "POST /api/analyses/[id]/generate-ai-report",
      fallbackMessage: "Falha ao gerar relatorio IA.",
      context: {
        analysisId: id
      }
    });
  }
}
