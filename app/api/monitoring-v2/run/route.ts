import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { serverEnv } from "@/server/config/env";
import { handleApiRouteError } from "@/server/http/api-response";
import { runMonitoringOrchestrator } from "@/src/modules/monitoring-v2/services/monitoring-orchestrator.service";

const runSchema = z.object({
  portal: z.string().trim().optional(),
  maxEvents: z.coerce.number().int().min(1).max(500).optional()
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
    const user = await requireCurrentUserForApi(request);
    const body = runSchema.parse(await request.json().catch(() => ({})));

    const result = await runMonitoringOrchestrator({
      userId: user.id,
      portal: body.portal,
      maxEvents: body.maxEvents
    });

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
      error: error instanceof Error && error.message === "MONITORING_DISABLED" ? new Error("Monitoramento desabilitado.") : error,
      route: "POST /api/monitoring-v2/run",
      fallbackMessage: "Falha ao executar monitoramento."
    });
  }
}
