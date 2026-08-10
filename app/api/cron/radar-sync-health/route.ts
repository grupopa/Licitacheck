import { NextRequest, NextResponse } from "next/server";

import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/infra/logging/logger";
import {
  assertCronAuthorized,
  getCronHealthSnapshot,
} from "@/server/infra/security/cron-auth";
import { prisma } from "@/server/infra/database/db";
import { syncRadarSources } from "@/server/services/radar/radar-sync-orchestrator";

export const dynamic = "force-dynamic";

const routeLogger = logger.child({
  scope: "api",
  route: "GET|POST /api/cron/radar-sync-health",
});

const SYNC_STATE_KEY = "radar-sync";
const STALE_THRESHOLD_MS = 2 * 60 * 60 * 1000; // 2 horas → dados desatualizados
const AUTO_UNSTUCK_THRESHOLD_MS = 60 * 60 * 1000; // 1 hora (mais conservador)

export async function GET(request: NextRequest) {
  const startedAt = Date.now();

  try {
    const auth = assertCronAuthorized(request);
    if (!auth.ok) {
      return auth.response;
    }

    // Buscar estado atual do sync
    const syncState = await prisma.radarSyncState.findUnique({
      where: { key: SYNC_STATE_KEY },
    });

    if (!syncState) {
      routeLogger.warn("Sync state not found - initializing.");
      await prisma.radarSyncState.create({
        data: {
          key: SYNC_STATE_KEY,
          status: "READY",
          message: "Initialized by healthcheck",
        },
      });

      return NextResponse.json(
        {
          status: "initialized",
          action: "created_sync_state",
          cron: getCronHealthSnapshot(),
          latencyMs: Date.now() - startedAt,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const now = Date.now();
    const lastAttemptAt = syncState.lastAttemptAt?.getTime() ?? 0;
    const elapsedSinceAttempt = now - lastAttemptAt;
    const isStuck = syncState.status === "RUNNING" && elapsedSinceAttempt > AUTO_UNSTUCK_THRESHOLD_MS;

    // Auto-unstuck se necessário
    if (isStuck) {
      const minutesStuck = Math.floor(elapsedSinceAttempt / 60000);
      
      routeLogger.warn("Detected stuck sync - auto-unstucking.", {
        status: syncState.status,
        lastAttemptAt: syncState.lastAttemptAt,
        elapsedMinutes: minutesStuck,
      });

      await prisma.radarSyncState.update({
        where: { key: SYNC_STATE_KEY },
        data: {
          status: "READY",
          message: `Auto-destravado pelo healthcheck após ${minutesStuck} minutos travado.`,
          lastAttemptAt: new Date(),
        },
      });

      return NextResponse.json(
        {
          status: "unstuck",
          action: "auto_unstuck_sync",
          wasStuckFor: `${minutesStuck} minutes`,
          cron: getCronHealthSnapshot(),
          latencyMs: Date.now() - startedAt,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    // Verificar se sync está muito desatualizado
    const lastSuccessAt = syncState.lastSuccessAt?.getTime() ?? 0;
    const elapsedSinceSuccess = now - lastSuccessAt;
    const isStale = elapsedSinceSuccess > 2 * 60 * 60 * 1000; // 2 horas

    if (isStale && syncState.status !== "RUNNING") {
      const hoursSinceSuccess = Math.floor(elapsedSinceSuccess / (60 * 60 * 1000));
      
      routeLogger.warn("Sync data is stale.", {
        lastSuccessAt: syncState.lastSuccessAt,
        hoursSinceSuccess,
      });

      return NextResponse.json(
        {
          status: "stale",
          warning: "Sync data is outdated",
          hoursSinceLastSuccess: hoursSinceSuccess,
          syncState: {
            status: syncState.status,
            lastSuccessAt: syncState.lastSuccessAt,
            lastAttemptAt: syncState.lastAttemptAt,
            message: syncState.message,
          },
          cron: getCronHealthSnapshot(),
          latencyMs: Date.now() - startedAt,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    // Tudo OK
    routeLogger.info("Radar sync health check - OK.", {
      status: syncState.status,
      lastSuccessAt: syncState.lastSuccessAt,
    });

    return NextResponse.json(
      {
        status: "healthy",
        syncState: {
          status: syncState.status,
          lastSuccessAt: syncState.lastSuccessAt,
          lastAttemptAt: syncState.lastAttemptAt,
          message: syncState.message,
        },
        cron: getCronHealthSnapshot(),
        latencyMs: Date.now() - startedAt,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/cron/radar-sync-health",
      fallbackMessage: "Falha ao verificar saúde do radar sync.",
    });
  }
}
