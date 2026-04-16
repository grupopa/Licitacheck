import { NextResponse } from "next/server";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";
import { getAiOrchestrationMetrics } from "@/server/services/ai/ai-orchestration-metrics";
import { listRadarSearchLogs } from "@/server/services/radar/radar-search-log-service";

function parseBooleanQuery(value: string | null) {
  if (value == null) {
    return undefined;
  }

  const normalized = value.trim().toLowerCase();
  if (["1", "true", "sim", "on", "yes"].includes(normalized)) {
    return true;
  }

  if (["0", "false", "nao", "off", "no"].includes(normalized)) {
    return false;
  }

  return undefined;
}

export async function GET(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");

    const { searchParams } = new URL(request.url);
    const limit = Number(searchParams.get("limit"));
    const source = searchParams.get("source") ?? undefined;
    const success = parseBooleanQuery(searchParams.get("success"));
    const userId = searchParams.get("userId") ?? undefined;

    const logs = await listRadarSearchLogs({
      limit: Number.isFinite(limit) ? limit : undefined,
      source,
      success,
      userId
    });

    return NextResponse.json(
      {
        ok: true,
        count: logs.length,
        logs,
        aiOrchestration: getAiOrchestrationMetrics()
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/admin/radar/search-logs",
      fallbackMessage: "Falha ao consultar logs de busca do Radar."
    });
  }
}
