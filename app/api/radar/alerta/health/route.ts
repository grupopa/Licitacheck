import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/infra/logging/logger";
import {
  getRadarAlertaHealth,
  isEnabled,
  resolveAiLabApiKey,
} from "@/server/infra/clients/ai-lab";

const routeLogger = logger.child({
  scope: "api",
  route: "GET /api/radar/alerta/health",
});

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);

    if (!isEnabled()) {
      return NextResponse.json(
        { error: "AI Lab está desabilitado.", code: "AI_LAB_DISABLED" },
        { status: 503 }
      );
    }

    routeLogger.info("Alerta health check requested.", { userId: user.id });

    const apiKey = await resolveAiLabApiKey({});
    if (!apiKey) {
      return NextResponse.json(
        { error: "Chave de API do AI Lab não configurada.", code: "AI_LAB_NO_API_KEY" },
        { status: 503 }
      );
    }

    const health = await getRadarAlertaHealth();

    return NextResponse.json(health);
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/radar/alerta/health",
      fallbackMessage: "Falha ao verificar saude do conector Alerta Licitacao.",
    });
  }
}
