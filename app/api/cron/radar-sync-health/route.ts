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

async function getSyncState() {
  return prisma.radarSyncState.findUnique({
    where: { key: SYNC_STATE_KEY },
  });
}

async function getSyncStateJson(syncState: Awaited<ReturnType<typeof getSyncState>>) {
  if (!syncState) return null;
  return {
    status: syncState.status,
    lastSuccessAt: syncState.lastSuccessAt,
    lastAttemptAt: syncState.lastAttemptAt,
    message: syncState.message,
  };
}

// GET /api/cron/radar-sync-health — apenas verificação de saúde
export async function GET(request: NextRequest) {
  const startedAt = Date.now();

  try {
    const auth = assertCronAuthorized(request);
    if (!auth.ok) return auth.response;

    const syncState = await getSyncState();

    if (!syncState) {
      await prisma.radarSyncState.create({
        data: { key: SYNC_STATE_KEY, status: "READY", message: "Initialized by healthcheck" },
      });
      return NextResponse.json(
        { status: "initialized", action: "created_sync_state", cron: getCronHealthSnapshot(), latencyMs: Date.now() - startedAt },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const now = Date.now();
    const elapsedSinceAttempt = now - (syncState.lastAttemptAt?.getTime() ?? 0);
    const isStuck = syncState.status === "RUNNING" && elapsedSinceAttempt > AUTO_UNSTUCK_THRESHOLD_MS;

    if (isStuck) {
      const minutesStuck = Math.floor(elapsedSinceAttempt / 60000);
      routeLogger.warn("Detected stuck sync - auto-unstucking.", { status: syncState.status, lastAttemptAt: syncState.lastAttemptAt, elapsedMinutes: minutesStuck });
      await prisma.radarSyncState.update({
        where: { key: SYNC_STATE_KEY },
        data: { status: "READY", message: `Auto-destravado pelo healthcheck após ${minutesStuck} minutos.`, lastAttemptAt: new Date() },
      });
      return NextResponse.json(
        { status: "unstuck", action: "auto_unstuck_sync", wasStuckFor: `${minutesStuck} minutes`, cron: getCronHealthSnapshot(), latencyMs: Date.now() - startedAt },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const lastSuccessAt = syncState.lastSuccessAt?.getTime() ?? 0;
    const elapsedSinceSuccess = now - lastSuccessAt;
    const isStale = elapsedSinceSuccess > STALE_THRESHOLD_MS;

    const body: { force?: boolean } = await request.json().catch(() => ({}));
    const doSync = request.nextUrl.searchParams.get("sync") === "true" || body.force === true;

    if (isStale && syncState.status !== "RUNNING" && doSync) {
      routeLogger.info("Stale sync detected — triggering incremental sync from healthcheck.");
      const result = await syncRadarSources({ incremental: true, reason: "healthcheck-stale-trigger" });
      return NextResponse.json(
        {
          status: "sync_triggered",
          action: "incremental_sync",
          wasStaleFor: `${Math.floor(elapsedSinceSuccess / (60 * 60 * 1000))} hours`,
          syncResult: { ok: result.ok, durationMs: result.durationMs, steps: result.steps.map((s) => ({ source: s.source, ok: s.ok, message: s.message })) },
          cron: getCronHealthSnapshot(),
          latencyMs: Date.now() - startedAt,
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    if (isStale) {
      const hoursSinceSuccess = Math.floor(elapsedSinceSuccess / (60 * 60 * 1000));
      routeLogger.warn("Sync data is stale.", { lastSuccessAt: syncState.lastSuccessAt, hoursSinceSuccess });
      return NextResponse.json(
        { status: "stale", warning: "Sync data is outdated — call with ?sync=true or {force:true} to trigger recovery", hoursSinceLastSuccess: hoursSinceSuccess, syncState: await getSyncStateJson(syncState), cron: getCronHealthSnapshot(), latencyMs: Date.now() - startedAt },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    routeLogger.info("Radar sync health check — OK.", { status: syncState.status, lastSuccessAt: syncState.lastSuccessAt });
    return NextResponse.json(
      { status: "healthy", syncState: await getSyncStateJson(syncState), cron: getCronHealthSnapshot(), latencyMs: Date.now() - startedAt },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiRouteError({ error, route: "GET /api/cron/radar-sync-health", fallbackMessage: "Falha ao verificar saúde do radar sync." });
  }
}

// POST /api/cron/radar-sync-health — força sync incremental sob demanda
export async function POST(request: NextRequest) {
  const startedAt = Date.now();

  try {
    const auth = assertCronAuthorized(request);
    if (!auth.ok) return auth.response;

    const body = (await request.json().catch(() => {})) as { force?: boolean };
    const syncState = await getSyncState();

    routeLogger.info("POST /cron/radar-sync-health — forced sync requested.", { force: body?.force });

    const result = await syncRadarSources({
      incremental: body?.force !== true,
      force: body?.force === true,
      reason: "healthcheck-post-trigger",
    });

    return NextResponse.json(
      {
        ok: result.ok,
        action: body?.force === true ? "full_sync" : "incremental_sync",
        durationMs: result.durationMs,
        steps: result.steps.map((s) => ({ source: s.source, ok: s.ok, message: s.message })),
        indexStatus: {
          totalRows: result.status.totalRows,
          isFresh: result.status.isFresh,
          lastSuccessAt: result.status.lastSuccessAt,
        },
        syncState: await getSyncStateJson(await getSyncState()),
        cron: getCronHealthSnapshot(),
        latencyMs: Date.now() - startedAt,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiRouteError({ error, route: "POST /api/cron/radar-sync-health", fallbackMessage: "Falha ao executar sync via health endpoint." });
  }
}
