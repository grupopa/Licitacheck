import { Prisma, type MonitoringEventType, type MonitoringEventSeverity } from "@prisma/client";
import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { resolveProvider } from "../providers/provider-factory";
import type { MonitoringProviderId, ProviderSyncEvent } from "../types/provider";

export type CreateMonitoringInput = {
  userId: string;
  provider: MonitoringProviderId;
  url: string;
  title?: string;
  description?: string;
};

export type MonitoringWithEvents = Awaited<ReturnType<typeof getMonitoringById>>;

export async function createMonitoring(input: CreateMonitoringInput) {
  const provider = resolveProvider(input.provider, input.url);
  const validation = await provider.validateUrl(input.url);

  if (!validation.valid) {
    throw new AppError({
      message: validation.error || "URL invalida para o portal selecionado.",
      code: "MONITORING_INVALID_URL",
      statusCode: 400,
      exposeMessage: true
    });
  }

  const extraction = await provider.extractProcess(validation.normalizedUrl ?? input.url);

  const monitoring = await prisma.monitoring.create({
    data: {
      userId: input.userId,
      provider: input.provider,
      url: validation.normalizedUrl ?? input.url,
      title: input.title || extraction.title,
      description: input.description || extraction.description,
      externalId: extraction.externalId,
      processId: extraction.processId,
      portalData: (extraction.portalData as Prisma.InputJsonValue) ?? Prisma.JsonNull,
      nextSyncAt: new Date()
    }
  });

  return monitoring;
}

export async function listMonitorings(userId: string) {
  return prisma.monitoring.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    include: {
      _count: { select: { events: true } },
      events: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { id: true, title: true, createdAt: true, severity: true }
      }
    }
  });
}

export async function getMonitoringById(id: string, userId: string) {
  const monitoring = await prisma.monitoring.findFirst({
    where: { id, userId },
    include: {
      events: {
        orderBy: { createdAt: "desc" },
        take: 50
      },
      logs: {
        orderBy: { createdAt: "desc" },
        take: 20
      }
    }
  });

  if (!monitoring) {
    throw new AppError({
      message: "Monitoramento nao encontrado.",
      code: "MONITORING_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  return monitoring;
}

export async function updateMonitoring(id: string, userId: string, data: { title?: string; description?: string; status?: "ACTIVE" | "PAUSED" }) {
  const existing = await prisma.monitoring.findFirst({ where: { id, userId } });
  if (!existing) {
    throw new AppError({
      message: "Monitoramento nao encontrado.",
      code: "MONITORING_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  return prisma.monitoring.update({
    where: { id },
    data
  });
}

export async function deleteMonitoring(id: string, userId: string) {
  const existing = await prisma.monitoring.findFirst({ where: { id, userId } });
  if (!existing) {
    throw new AppError({
      message: "Monitoramento nao encontrado.",
      code: "MONITORING_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  await prisma.monitoring.delete({ where: { id } });
  return { deleted: true };
}

export async function syncMonitoring(id: string, userId: string) {
  const monitoring = await prisma.monitoring.findFirst({ where: { id, userId } });
  if (!monitoring) {
    throw new AppError({
      message: "Monitoramento nao encontrado.",
      code: "MONITORING_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  const provider = resolveProvider(monitoring.provider as MonitoringProviderId, monitoring.url);
  const startTime = Date.now();

  await prisma.monitoring.update({
    where: { id },
    data: { status: "SYNCING" }
  });

  try {
    const result = await provider.sync({
      url: monitoring.url,
      externalId: monitoring.externalId ?? undefined,
      processId: monitoring.processId ?? undefined,
      portalData: (monitoring.portalData as Record<string, unknown>) ?? {},
      lastSyncAt: monitoring.lastSyncAt ?? undefined
    });

    const durationMs = Date.now() - startTime;

    if (result.error && result.events.length === 0) {
      await prisma.monitoring.update({
        where: { id },
        data: {
          status: result.sessionExpired ? "ERROR" : "ACTIVE",
          syncErrorCount: { increment: 1 },
          lastError: result.error
        }
      });

      await prisma.monitoringLog.create({
        data: {
          monitoringId: id,
          userId,
          action: "SYNC",
          status: "ERROR",
          details: { error: result.error, sessionExpired: result.sessionExpired },
          durationMs,
          error: result.error
        }
      });

      return { events: 0, error: result.error };
    }

    const createdEvents = await createEvents(id, userId, result.events);

    await prisma.monitoring.update({
      where: { id },
      data: {
        status: "ACTIVE",
        lastSyncAt: new Date(),
        nextSyncAt: new Date(Date.now() + monitoring.syncIntervalMs),
        syncErrorCount: result.sessionExpired ? { increment: 1 } : 0,
        lastError: result.error ?? null,
        externalId: result.externalId ?? monitoring.externalId,
        processId: result.processId ?? monitoring.processId,
        portalData: (result.portalData as Prisma.InputJsonValue) ?? (monitoring.portalData as Prisma.InputJsonValue),
        lastEventAt: createdEvents > 0 ? new Date() : monitoring.lastEventAt
      }
    });

    await prisma.monitoringLog.create({
      data: {
        monitoringId: id,
        userId,
        action: "SYNC",
        status: createdEvents > 0 ? "CHANGES_DETECTED" : "OK",
        details: { eventsFound: createdEvents, diagnostics: result } as Prisma.InputJsonValue,
        durationMs
      }
    });

    return { events: createdEvents };
  } catch (error) {
    const durationMs = Date.now() - startTime;
    const errorMessage = error instanceof Error ? error.message : "Erro desconhecido";

    await prisma.monitoring.update({
      where: { id },
      data: {
        status: "ERROR",
        syncErrorCount: { increment: 1 },
        lastError: errorMessage
      }
    });

    await prisma.monitoringLog.create({
      data: {
        monitoringId: id,
        userId,
        action: "SYNC",
        status: "ERROR",
        durationMs,
        error: errorMessage
      }
    });

    throw error;
  }
}

async function createEvents(monitoringId: string, userId: string, events: ProviderSyncEvent[]): Promise<number> {
  if (events.length === 0) return 0;

  let created = 0;
  for (const event of events) {
    const existingEvent = await prisma.monitoringEvent.findFirst({
      where: {
        monitoringId,
        externalEventId: event.externalEventId ?? undefined,
        title: event.title,
        message: event.message
      }
    });

    if (existingEvent) continue;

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

export async function listMonitoringEvents(monitoringId: string, userId: string, options?: { limit?: number; unreadOnly?: boolean }) {
  const monitoring = await prisma.monitoring.findFirst({ where: { id: monitoringId, userId } });
  if (!monitoring) {
    throw new AppError({
      message: "Monitoramento nao encontrado.",
      code: "MONITORING_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  return prisma.monitoringEvent.findMany({
    where: {
      monitoringId,
      ...(options?.unreadOnly ? { readAt: null } : {})
    },
    orderBy: { createdAt: "desc" },
    take: options?.limit ?? 50
  });
}

export async function markEventsAsRead(monitoringId: string, userId: string, eventIds?: string[]) {
  const where = {
    monitoringId,
    userId,
    readAt: null,
    ...(eventIds && eventIds.length > 0 ? { id: { in: eventIds } } : {})
  };

  return prisma.monitoringEvent.updateMany({
    where,
    data: { readAt: new Date() }
  });
}
