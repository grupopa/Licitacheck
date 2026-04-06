import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { serverEnv } from "@/server/config/env";
import { handleApiRouteError } from "@/server/http/api-response";
import { listComprasGovActiveProcesses } from "@/src/modules/monitoring-v2/services/monitoring-orchestrator.service";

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
    const result = await listComprasGovActiveProcesses(user.id);

    return NextResponse.json(result, {
      headers: {
        "Cache-Control": "no-store"
      }
    });
  } catch (error) {
    return handleApiRouteError({
      error:
        error instanceof Error && error.message === "MONITORING_DISABLED"
          ? new Error("Monitoramento desabilitado.")
          : error,
      route: "GET /api/monitoring-v2/comprasgov/processes",
      fallbackMessage: "Falha ao listar processos ativos do Compras.gov."
    });
  }
}