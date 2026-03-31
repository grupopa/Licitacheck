import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { serverEnv } from "@/server/config/env";
import { handleApiRouteError } from "@/server/http/api-response";
import { listPortalCards } from "@/src/modules/monitoring-v2/services/monitoring-item.service";

function ensureEnabled() {
  if (!serverEnv.MONITORING_V2_ENABLED) {
    throw new Error("MONITORING_DISABLED");
  }
}

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    ensureEnabled();
    const user = await requireCurrentUserForApi(request);
    const items = await listPortalCards(user.id);

    return NextResponse.json(
      {
        items
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error:
        error instanceof Error && error.message === "MONITORING_DISABLED"
          ? new Error("Monitoramento desabilitado.")
          : error,
      route: "GET /api/monitoring-v2/portals",
      fallbackMessage: "Falha ao carregar portais do monitoramento."
    });
  }
}

