import { NextResponse } from "next/server";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  checkAiLabHealth,
  getAiLabKnowledgeStats,
  resolveAiLabServerApiKey
} from "@/server/services/ai/ai-lab-client";

export async function GET(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");

    const apiKey = resolveAiLabServerApiKey();
    if (!apiKey) {
      return NextResponse.json({ health: false, stats: null, message: "AI_LAB_API_KEY/AI_LAB_ADMIN_KEY não configurada." });
    }

    const [health, stats] = await Promise.all([
      checkAiLabHealth(apiKey),
      getAiLabKnowledgeStats(apiKey),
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
