import { NextResponse } from "next/server";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";
import { serverEnv } from "@/server/config/env";
import { getAiLabAnalysisHistory } from "@/server/services/ai/ai-lab-client";

export async function GET(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");

    const adminKey = serverEnv.AI_LAB_ADMIN_KEY ?? "";
    if (!adminKey) {
      return NextResponse.json({ runs: [] });
    }

    const runs = await getAiLabAnalysisHistory(adminKey);
    return NextResponse.json({ runs });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/admin/ai-lab/history",
      fallbackMessage: "Falha ao carregar histórico do AI Lab.",
    });
  }
}
