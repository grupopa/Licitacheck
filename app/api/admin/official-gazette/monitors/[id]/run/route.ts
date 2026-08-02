import { NextRequest, NextResponse } from "next/server";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";
import { runMonitor } from "@/server/services/radar/official-gazette-clipping-service";
import { logger } from "@/server/infra/logging/logger";

const routeLogger = logger.child({ scope: "admin-gazette-run" });

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const route = "POST /api/admin/official-gazette/monitors/[id]/run";
  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");
    const { id } = await params;

    routeLogger.info("Manual monitor run requested.", { monitorId: id });
    const result = await runMonitor(id);

    return NextResponse.json({ ok: true, result });
  } catch (error) {
    return handleApiRouteError({ error, route, fallbackMessage: "Falha ao executar monitor." });
  }
}
