import { NextRequest, NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { getStatePortalCatalog } from "@/server/services/radar/state-portal-catalog-service";

export const dynamic = "force-dynamic";

function parseBooleanFlag(value: string | null) {
  if (!value) {
    return false;
  }

  return ["1", "true", "yes", "on", "sim"].includes(value.trim().toLowerCase());
}

export async function GET(request: NextRequest) {
  try {
    await requireCurrentUserForApi(request);

    const enabledOnly = parseBooleanFlag(request.nextUrl.searchParams.get("enabledOnly"));
    const uf = request.nextUrl.searchParams.get("uf")?.trim() || undefined;

    const snapshot = getStatePortalCatalog({ enabledOnly, uf });

    return NextResponse.json({
      ...snapshot,
      requested: {
        enabledOnly,
        uf: uf ?? null,
      },
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/radar/state-portals",
      fallbackMessage: "Falha ao carregar catálogo de portais estaduais.",
    });
  }
}
