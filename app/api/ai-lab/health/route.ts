import { NextResponse } from "next/server";

import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/infra/logging/logger";
import { healthCheck, isEnabled, knowledgeStats, resolveAiLabApiKey } from "@/server/infra/clients/ai-lab";
import { requireCurrentUserForApi } from "@/server/auth/session";

const routeLogger = logger.child({
  scope: "api",
  route: "GET /api/ai-lab/health",
});

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireCurrentUserForApi(request);
  } catch {
    return NextResponse.json({ error: "Autenticação necessária." }, { status: 401 });
  }

  const startedAt = Date.now();
  try {
    const aiLabEnabled = isEnabled();

    if (!aiLabEnabled) {
      return NextResponse.json({
        status: "disabled",
        aiLabEnabled: false,
        latencyMs: Date.now() - startedAt,
      });
    }

    const apiKey = await resolveAiLabApiKey({});
    if (!apiKey) {
      return NextResponse.json({
        status: "unhealthy",
        aiLabEnabled: true,
        error: "Chave de API do AI Lab não configurada.",
        latencyMs: Date.now() - startedAt,
      });
    }

    const [healthy, stats] = await Promise.all([
      healthCheck(apiKey),
      knowledgeStats(apiKey).catch(() => null),
    ]);

    routeLogger.info("Health check completed.", {
      healthy,
      latencyMs: Date.now() - startedAt,
    });

    return NextResponse.json({
      status: healthy ? "healthy" : "unhealthy",
      aiLabEnabled: true,
      knowledgeStats: stats ?? null,
      latencyMs: Date.now() - startedAt,
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/ai-lab/health",
      fallbackMessage: "Falha ao verificar saude do AI Lab.",
    });
  }
}
