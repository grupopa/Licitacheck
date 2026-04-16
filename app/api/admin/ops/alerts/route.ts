import { NextResponse } from "next/server";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { getAdminOperationalAlerts } from "@/server/admin/admin-operational-alerts-service";
import { handleApiRouteError } from "@/server/http/api-response";

export async function GET(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");
    const result = await getAdminOperationalAlerts();

    return NextResponse.json(
      {
        ok: true,
        result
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
      route: "GET /api/admin/ops/alerts",
      fallbackMessage: "Falha ao carregar alertas operacionais do admin."
    });
  }
}

