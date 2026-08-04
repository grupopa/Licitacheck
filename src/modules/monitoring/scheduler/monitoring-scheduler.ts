import { Prisma, type MonitoringEventType, type MonitoringEventSeverity } from "@prisma/client";
import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { resolveProvider } from "../providers/provider-factory";
import type { MonitoringProviderId, ProviderSyncEvent } from "../types/provider";

const schedulerLogger = logger.child({ scope: "monitoring-scheduler" });

const BATCH_SIZE = 20;
const MAX_CONCURRENT = 3;

export async function runMonitoringScheduler(): Promise<{
  processed: number;
  synced: number;
  errors: number;
  events: number;
}> {
  const now = new Date();
  const startTime = Date.now();

  const dueMonitorings = await prisma.monitoring.findMany({
    where: {
      status: { in: ["ACTIVE", "SYNCING"] },
      nextSyncAt: { lte: now }
    },
    orderBy: { nextSyncAt: "asc" },
    take: BATCH_SIZE
  });

  if (dueMonitorings.length === 0) {
    return { processed: 0, synced: 0, errors: 0, events: 0 };
  }

  schedulerLogger.info("scheduler_batch_start", {
    count: dueMonitorings.length
  });

  let synced = 0;
  let errors = 0;
  let totalEvents = 0;

  const batches = chunkArray(dueMonitorings, MAX_CONCURRENT);

  for (const batch of batches) {
    const results = await Promise.allSettled(
      batch.map((monitoring) => syncSingleMonitoring(monitoring))
    );

    for (const result of results) {
      if (result.status === "fulfilled") {
        synced++;
        totalEvents += result.value.events;
      } else {
        errors++;
        schedulerLogger.error("scheduler_sync_error", {
          error: result.reason
        });
      }
    }
  }

  const durationMs = Date.now() - startTime;
  schedulerLogger.info("scheduler_batch_complete", {
    processed: dueMonitorings.length,
    synced,
    errors,
    events: totalEvents,
    durationMs
  });

  return {
    processed: dueMonitorings.length,
    synced,
    errors,
    events: totalEvents
  };
}

async function syncSingleMonitoring(monitoring: {
  id: string;
  userId: string;
  provider: string;
  url: string;
  externalId: string | null;
  processId: string | null;
  portalData: unknown;
  syncIntervalMs: number;
  syncErrorCount: number;
}): Promise<{ events: number }> {
  const startTime = Date.now();

  try {
    await prisma.monitoring.update({
      where: { id: monitoring.id },
      data: { status: "SYNCING" }
    });

    const provider = resolveProvider(
      monitoring.provider as MonitoringProviderId,
      monitoring.url
    );

    const result = await provider.sync({
      url: monitoring.url,
      externalId: monitoring.externalId ?? undefined,
      processId: monitoring.processId ?? undefined,
      portalData: (monitoring.portalData as Record<string, unknown>) ?? {},
      lastSyncAt: undefined
    });

    const durationMs = Date.now() - startTime;

    if (result.error && result.events.length === 0) {
      await prisma.monitoring.update({
        where: { id: monitoring.id },
        data: {
          status: result.sessionExpired ? "ERROR" : "ACTIVE",
          syncErrorCount: { increment: 1 },
          lastError: result.error,
          nextSyncAt: new Date(Date.now() + monitoring.syncIntervalMs)
        }
      });

      await prisma.monitoringLog.create({
        data: {
          monitoringId: monitoring.id,
          userId: monitoring.userId,
          action: "SCHEDULED_SYNC",
          status: "ERROR",
          details: { error: result.error, sessionExpired: result.sessionExpired },
          durationMs,
          error: result.error
        }
      });

      return { events: 0 };
    }

    const createdEvents = await createEventsFromSync(monitoring.id, monitoring.userId, result.events);

    await prisma.monitoring.update({
      where: { id: monitoring.id },
      data: {
        status: "ACTIVE",
        lastSyncAt: new Date(),
        nextSyncAt: new Date(Date.now() + monitoring.syncIntervalMs),
        syncErrorCount: result.sessionExpired ? { increment: 1 } : 0,
        lastError: result.error ?? null,
        externalId: result.externalId ?? monitoring.externalId,
        processId: result.processId ?? monitoring.processId,
        portalData: (result.portalData as Prisma.InputJsonValue) ?? (monitoring.portalData as Prisma.InputJsonValue),
        lastEventAt: createdEvents > 0 ? new Date() : undefined
      }
    });

    await prisma.monitoringLog.create({
      data: {
        monitoringId: monitoring.id,
        userId: monitoring.userId,
        action: "SCHEDULED_SYNC",
        status: createdEvents > 0 ? "CHANGES_DETECTED" : "OK",
        details: { eventsFound: createdEvents } as Prisma.InputJsonValue,
        durationMs
      }
    });

    return { events: createdEvents };
  } catch (error) {
    const durationMs = Date.now() - startTime;
    const errorMessage = error instanceof Error ? error.message : "Erro desconhecido";

    await prisma.monitoring.update({
      where: { id: monitoring.id },
      data: {
        status: "ERROR",
        syncErrorCount: { increment: 1 },
        lastError: errorMessage,
        nextSyncAt: new Date(Date.now() + monitoring.syncIntervalMs * 2)
      }
    });

    await prisma.monitoringLog.create({
      data: {
        monitoringId: monitoring.id,
        userId: monitoring.userId,
        action: "SCHEDULED_SYNC",
        status: "ERROR",
        durationMs,
        error: errorMessage
      }
    });

    throw error;
  }
}

async function createEventsFromSync(
  monitoringId: string,
  userId: string,
  events: ProviderSyncEvent[]
): Promise<number> {
  if (events.length === 0) return 0;

  let created = 0;
  for (const event of events) {
    const existing = await prisma.monitoringEvent.findFirst({
      where: {
        monitoringId,
        externalEventId: event.externalEventId ?? undefined,
        title: event.title,
        message: event.message
      }
    });

    if (existing) continue;

    await prisma.monitoringEvent.create({
      data: {
        monitoringId,
        userId,
        eventType: event.eventType as MonitoringEventType,
        severity: event.severity as MonitoringEventSeverity,
        title: event.title,
        description: event.description,
        message: event.message,
        sourceUrl: event.sourceUrl,
        externalEventId: event.externalEventId,
        rawData: (event.rawData as Prisma.InputJsonValue) ?? undefined
      }
    });

    created++;
  }

  return created;
}

function chunkArray<T>(array: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < array.length; i += size) {
    chunks.push(array.slice(i, i + size));
  }
  return chunks;
}
