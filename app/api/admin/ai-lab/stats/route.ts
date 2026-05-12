import { NextResponse } from "next/server";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";
import { serverEnv } from "@/server/config/env";
import { getAiLabKnowledgeStats, checkAiLabHealth } from "@/server/services/ai/ai-lab-client";

export async function GET(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");

    const adminKey = serverEnv.AI_LAB_ADMIN_KEY ?? "";
    if (!adminKey) {
      return NextResponse.json({ health: false, stats: null, message: "AI_LAB_ADMIN_KEY não configurado." });
    }

    const [health, stats] = await Promise.all([
      checkAiLabHealth(adminKey),
      getAiLabKnowledgeStats(adminKey),
    ]);

    return NextResponse.json({ health, stats });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/admin/ai-lab/stats",
      fallbackMessage: "Falha ao obter status do AI Lab.",
    });
  }
}
