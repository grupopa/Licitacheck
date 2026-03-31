import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { serverEnv } from "@/server/config/env";
import { handleApiRouteError } from "@/server/http/api-response";
import { detectPortalForMonitoringUrl } from "@/src/modules/monitoring-v2/services/monitoring-item.service";

const detectSchema = z.object({
  url: z.string().trim().min(1)
});

function ensureEnabled() {
  if (!serverEnv.MONITORING_V2_ENABLED) {
    throw new Error("MONITORING_DISABLED");
  }
}

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    ensureEnabled();
    await requireCurrentUserForApi(request);
    const body = detectSchema.parse(await request.json());
    const detection = await detectPortalForMonitoringUrl(body.url);

    return NextResponse.json(
      {
        ok: true,
        detection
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
      route: "POST /api/monitoring-v2/detect",
      fallbackMessage: "Falha ao detectar portal pelo link informado."
    });
  }
}

