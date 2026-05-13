import { NextResponse } from "next/server";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  getAiLabAnalysisHistory,
  resolveAiLabServerApiKey
} from "@/server/services/ai/ai-lab-client";

export async function GET(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");

    const apiKey = resolveAiLabServerApiKey();
    if (!apiKey) {
      return NextResponse.json({ runs: [] });
    }

    const runs = await getAiLabAnalysisHistory(apiKey);
    return NextResponse.json({ runs });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/admin/ai-lab/history",
      fallbackMessage: "Falha ao carregar histórico do AI Lab.",
    });
  }
}
