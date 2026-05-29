import { NextRequest, NextResponse } from "next/server";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";
import { listPublications } from "@/server/services/radar/official-gazette-clipping-service";

export async function GET(request: NextRequest) {
  const route = "GET /api/admin/official-gazette/publications";
  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");

    const params = {
      source: request.nextUrl.searchParams.get("source") ?? undefined,
      publicationType: request.nextUrl.searchParams.get("publicationType") ?? undefined,
      limit: request.nextUrl.searchParams.get("limit")
        ? parseInt(request.nextUrl.searchParams.get("limit")!)
        : 50,
      offset: request.nextUrl.searchParams.get("offset")
        ? parseInt(request.nextUrl.searchParams.get("offset")!)
        : 0
    };

    const publications = await listPublications(params);
    return NextResponse.json({ ok: true, publications });
  } catch (error) {
    return handleApiRouteError({ error, route, fallbackMessage: "Falha ao listar publicacoes." });
  }
}
