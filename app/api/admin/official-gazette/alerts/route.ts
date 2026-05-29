import { NextRequest, NextResponse } from "next/server";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";
import { listAlerts } from "@/server/services/radar/official-gazette-clipping-service";

export async function GET(request: NextRequest) {
  const route = "GET /api/admin/official-gazette/alerts";
  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");

    const params = {
      monitorId: request.nextUrl.searchParams.get("monitorId") ?? undefined,
      status: request.nextUrl.searchParams.get("status") ?? undefined,
      limit: request.nextUrl.searchParams.get("limit")
        ? parseInt(request.nextUrl.searchParams.get("limit")!)
        : 50,
      offset: request.nextUrl.searchParams.get("offset")
        ? parseInt(request.nextUrl.searchParams.get("offset")!)
        : 0
    };

    const alerts = await listAlerts(params);
    return NextResponse.json({ ok: true, alerts });
  } catch (error) {
    return handleApiRouteError({ error, route, fallbackMessage: "Falha ao listar alertas." });
  }
}
