import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { serverEnv } from "@/server/config/env";
import { handleApiRouteError } from "@/server/http/api-response";
import { runMonitoringItemNow } from "@/src/modules/monitoring-v2/services/monitoring-orchestrator.service";

const runSchema = z.object({
  itemId: z.string().trim().min(1),
  maxEvents: z.coerce.number().int().min(1).max(200).optional()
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
    const body = runSchema.parse(await request.json());

    const result = await runMonitoringItemNow({
      userId: user.id,
      itemId: body.itemId,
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
      error:
        error instanceof Error && error.message === "MONITORING_DISABLED"
          ? new Error("Monitoramento desabilitado.")
          : error,
      route: "POST /api/monitoring-v2/items/run",
      fallbackMessage: "Falha ao executar item monitorado."
    });
  }
}

