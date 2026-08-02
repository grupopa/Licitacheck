import { NextRequest, NextResponse } from "next/server";

import {
  healthCheck,
  isEnabled,
  knowledgeStats,
  resolveAiLabApiKey,
} from "@/server/infra/clients/ai-lab";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/infra/logging/logger";
import {
  assertCronAuthorized,
  getCronHealthSnapshot,
} from "@/server/infra/security/cron-auth";

export const dynamic = "force-dynamic";

const routeLogger = logger.child({
  scope: "api",
  route: "GET /api/cron/ai-lab-health",
});

export async function GET(request: NextRequest) {
  const startedAt = Date.now();

  try {
    const auth = assertCronAuthorized(request);
    if (!auth.ok) {
      return auth.response;
    }

    if (!isEnabled()) {
      return NextResponse.json(
        {
          status: "disabled",
          aiLabEnabled: false,
          cron: getCronHealthSnapshot(),
          endpoint: "/api/cron/ai-lab-health",
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const apiKey = await resolveAiLabApiKey({});
    if (!apiKey) {
      return NextResponse.json(
        {
          status: "unhealthy",
          aiLabEnabled: true,
          cron: getCronHealthSnapshot(),
          error: "Chave de API do AI Lab não configurada.",
        },
        { status: 500, headers: { "Cache-Control": "no-store" } },
      );
    }

    const [healthy, stats] = await Promise.all([
      healthCheck(apiKey),
      knowledgeStats(apiKey).catch(() => null),
    ]);

    routeLogger.info("Cron AI Lab health check completed.", {
      healthy,
      latencyMs: Date.now() - startedAt,
    });

    return NextResponse.json(
      {
        status: healthy ? "healthy" : "unhealthy",
        aiLabEnabled: true,
        cron: getCronHealthSnapshot(),
        knowledgeStats: stats ?? null,
        latencyMs: Date.now() - startedAt,
        endpoint: "/api/cron/ai-lab-health",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/cron/ai-lab-health",
      fallbackMessage: "Falha ao verificar saúde periódica do AI Lab.",
    });
  }
}
