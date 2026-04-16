import { NextResponse } from "next/server";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  getRadarOpportunityIndexStatus,
  syncRadarOpportunityIndex
} from "@/server/services/radar/radar-opportunity-service";

export async function GET(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");
    const status = await getRadarOpportunityIndexStatus();

    return NextResponse.json(
      {
        ok: true,
        status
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
      route: "GET /api/admin/radar/sync",
      fallbackMessage: "Falha ao consultar status de sincronizacao do Radar."
    });
  }
}

export async function POST(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");
    const body = (await request.json().catch(() => ({}))) as {
      force?: boolean;
      maxPages?: number;
      reason?: string;
    };

    await syncRadarOpportunityIndex({
      force: body.force === true,
      maxPages: body.maxPages,
      reason: typeof body.reason === "string" ? body.reason : "admin-api"
    });

    const status = await getRadarOpportunityIndexStatus();
    return NextResponse.json(
      {
        ok: true,
        status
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
      route: "POST /api/admin/radar/sync",
      fallbackMessage: "Falha ao executar sincronizacao do Radar."
    });
  }
}
