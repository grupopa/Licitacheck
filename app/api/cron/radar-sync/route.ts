import { NextRequest, NextResponse } from "next/server";

import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/infra/logging/logger";
import { assertCronAuthorized } from "@/server/infra/security/cron-auth";
import { syncRadarSources } from "@/server/services/radar/radar-sync-orchestrator";

export const dynamic = "force-dynamic";

const routeLogger = logger.child({
  scope: "api",
  route: "POST /api/cron/radar-sync",
});

export async function POST(request: NextRequest) {
  const startedAt = Date.now();

  try {
    const auth = assertCronAuthorized(request);
    if (!auth.ok) {
      return auth.response;
    }

    const body = (await request.json().catch(() => ({}))) as {
      force?: boolean;
      maxPages?: number;
    };

    routeLogger.info("Cron radar sync triggered", {
      force: body.force,
      maxPages: body.maxPages,
    });

    const result = await syncRadarSources({
      force: body.force === true,
      incremental: body.maxPages ? false : true,
      maxPages: body.maxPages,
      reason: "cron-triggered",
    });

    return NextResponse.json(
      {
        ok: result.ok,
        partial: result.partial,
        steps: result.steps.map((s) => ({
          source: s.source,
          ok: s.ok,
          message: s.message,
        })),
        indexStatus: {
          totalRows: result.status.totalRows,
          isFresh: result.status.isFresh,
          lastSuccessAt: result.status.lastSuccessAt,
        },
        latencyMs: Date.now() - startedAt,
      },
      {
        headers: {
          "Cache-Control": "no-store",
          "X-Cron-Triggered": new Date().toISOString(),
        },
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/cron/radar-sync",
      fallbackMessage: "Falha ao executar sync do radar via cron.",
    });
  }
}
