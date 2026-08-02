import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { prisma } from "@/server/infra/database/db";

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const [
      pendingAnalyses,
      upcomingDeadlines,
      urgentNotifications,
    ] = await Promise.all([
      prisma.analysis.count({
        where: {
          userId: user.id,
          createdAt: { gte: startOfToday },
          status: { not: "COMPLETED" },
        },
      }),
      prisma.analysis.count({
        where: {
          userId: user.id,
          opportunityPipelineStage: {
            in: ["NOVA_OPORTUNIDADE", "EM_TRIAGEM", "EM_ANALISE"],
          },
          sessionDate: {
            gte: startOfToday.toISOString(),
            lte: new Date(startOfToday.getTime() + 3 * 24 * 60 * 60 * 1000).toISOString(),
          },
        },
      }),
      prisma.userNotification.count({
        where: {
          userId: user.id,
          readAt: null,
          createdAt: { gte: startOfToday },
        },
      }),
    ]);

    const kpis: Array<{ label: string; value: number; icon: "clock" | "file" | "alert" }> = [];

    if (urgentNotifications > 0) {
      kpis.push({ label: "notificações", value: urgentNotifications, icon: "alert" });
    }
    if (upcomingDeadlines > 0) {
      kpis.push({ label: "prazos", value: upcomingDeadlines, icon: "clock" });
    }
    if (pendingAnalyses > 0) {
      kpis.push({ label: "análises", value: pendingAnalyses, icon: "file" });
    }

    return NextResponse.json({ ok: true, kpis });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/dashboard/status-kpis",
      fallbackMessage: "Falha ao carregar KPIs.",
    });
  }
}
