import { Prisma } from "@prisma/client";

import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";
import { classifyUnifiedEvent } from "@/src/modules/monitoring-v2/engine/classification-engine";
import { applyMatchEngine } from "@/src/modules/monitoring-v2/engine/match-engine";
import { unifyEvents } from "@/src/modules/monitoring-v2/engine/event-unifier";
import {
  computeEventHash,
  normalizeMonitoringText,
  type MonitoringUserContext,
  type UnifiedEvent,
  type UnifiedSeverity
} from "@/src/modules/monitoring-v2/models/unified-event.model";
import { apiMonitoringProvider } from "@/src/modules/monitoring-v2/providers/api.provider";
import { emailMonitoringProvider } from "@/src/modules/monitoring-v2/providers/email.provider";
import { sessionMonitoringProvider } from "@/src/modules/monitoring-v2/providers/session.provider";
import { decryptMonitoringConfig, encryptMonitoringConfig } from "@/src/modules/monitoring-v2/security/connection-crypto";
import { dispatchMonitoringAlerts } from "@/src/modules/monitoring-v2/services/alert.service";

const orchestratorLogger = logger.child({
  scope: "monitoring-v2-orchestrator"
});

const userQueue = new Map<string, Promise<unknown>>();

function runInUserQueue<T>(userId: string, task: () => Promise<T>) {
  const previous = userQueue.get(userId) ?? Promise.resolve();
  const current = previous
    .catch(() => undefined)
    .then(task)
    .finally(() => {
      if (userQueue.get(userId) === current) {
        userQueue.delete(userId);
      }
    });
  userQueue.set(userId, current);
  return current;
}

function splitKeywords(value: string | null | undefined) {
  if (!value) {
    return [];
  }

  return value
    .split(/[,;\n]+/g)
    .map((item) => item.trim())
    .filter(Boolean);
}

async function loadUserContext(userId: string): Promise<MonitoringUserContext> {
  const user = await prisma.user.findUnique({
    where: {
      id: userId
    },
    select: {
      id: true,
      name: true,
      companyName: true,
      radarPreference: {
        select: {
          keywords: true
        }
      },
      businessProfile: {
        select: {
          cnpj: true,
          companyName: true,
          keywordHints: true
        }
      }
    }
  });

  if (!user) {
    throw new AppError({
      message: "Usuario nao encontrado para monitoramento.",
      code: "MONITORING_USER_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  const keywordHints = user.businessProfile?.keywordHints ?? [];
  const preferenceKeywords = splitKeywords(user.radarPreference?.keywords);
  const matchKeywords = Array.from(
    new Set(
      [...keywordHints, ...preferenceKeywords]
        .map((value) => value.trim())
        .filter(Boolean)
        .slice(0, 80)
    )
  );

  return {
    userId: user.id,
    userName: user.name,
    companyName: user.businessProfile?.companyName || user.companyName || undefined,
    cnpj: user.businessProfile?.cnpj || undefined,
    matchKeywords
  };
}

function severityToPrisma(value: UnifiedSeverity) {
  if (value === "critical") {
    return "CRITICAL";
  }
  if (value === "high") {
    return "HIGH";
  }
  if (value === "low") {
    return "LOW";
  }
  return "MEDIUM";
}

function sourceToPrisma(value: UnifiedEvent["source"]) {
  if (value === "api") {
    return "API";
  }
  if (value === "email") {
    return "EMAIL";
  }
  return "SESSION";
}

function typeToPrisma(value: UnifiedEvent["eventType"]) {
  if (value === "chat") {
    return "CHAT";
  }
  if (value === "status") {
    return "STATUS";
  }
  if (value === "email") {
    return "EMAIL";
  }
  return "NOTIFICATION";
}

function detectedByToPrisma(value: UnifiedEvent["detectedBy"]) {
  if (value === "cnpj") {
    return "CNPJ";
  }
  if (value === "name") {
    return "NAME";
  }
  if (value === "keyword") {
    return "KEYWORD";
  }
  return "UNKNOWN";
}

function mapPrismaSeverityToUnified(value: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW"): UnifiedSeverity {
  if (value === "CRITICAL") {
    return "critical";
  }
  if (value === "HIGH") {
    return "high";
  }
  if (value === "LOW") {
    return "low";
  }
  return "medium";
}

function mapPrismaDetectionToUnified(
  value: "CNPJ" | "NAME" | "KEYWORD" | "UNKNOWN"
): UnifiedEvent["detectedBy"] {
  if (value === "CNPJ") {
    return "cnpj";
  }
  if (value === "NAME") {
    return "name";
  }
  if (value === "KEYWORD") {
    return "keyword";
  }
  return "unknown";
}

function mapPrismaSourceToUnified(value: "API" | "EMAIL" | "SESSION"): UnifiedEvent["source"] {
  if (value === "API") {
    return "api";
  }
  if (value === "EMAIL") {
    return "email";
  }
  return "session";
}

function mapPrismaEventTypeToUnified(
  value: "CHAT" | "STATUS" | "NOTIFICATION" | "EMAIL"
): UnifiedEvent["eventType"] {
  if (value === "CHAT") {
    return "chat";
  }
  if (value === "STATUS") {
    return "status";
  }
  if (value === "EMAIL") {
    return "email";
  }
  return "notification";
}

export async function listMonitoringConnections(userId: string) {
  const connections = await prisma.monitoringConnection.findMany({
    where: {
      userId
    },
    orderBy: {
      updatedAt: "desc"
    },
    select: {
      id: true,
      portal: true,
      provider: true,
      status: true,
      lastSyncAt: true,
      lastError: true,
      configEncrypted: true
    }
  });

  return connections.map((connection) => ({
    id: connection.id,
    portal: connection.portal,
    provider: connection.provider,
    status: connection.status,
    lastSyncAt: connection.lastSyncAt ? connection.lastSyncAt.toISOString() : null,
    lastError: connection.lastError,
    hasConfig: Boolean(connection.configEncrypted)
  }));
}

export async function upsertMonitoringConnection(input: {
  userId: string;
  portal: string;
  provider: "API" | "EMAIL" | "SESSION";
  status: "ACTIVE" | "PAUSED" | "ERROR";
  config?: Record<string, unknown>;
}) {
  const portal = input.portal.trim().toLowerCase();
  if (!portal) {
    throw new AppError({
      message: "Portal invalido para conexao de monitoramento.",
      code: "MONITORING_INVALID_PORTAL",
      statusCode: 400,
      exposeMessage: true
    });
  }

  const config = input.config ?? {};
  const encryptedConfig =
    Object.keys(config).length > 0 ? encryptMonitoringConfig(config) : null;

  const connection = await prisma.monitoringConnection.upsert({
    where: {
      userId_portal_provider: {
        userId: input.userId,
        portal,
        provider: input.provider
      }
    },
    update: {
      status: input.status,
      configEncrypted: encryptedConfig,
      lastError: null
    },
    create: {
      userId: input.userId,
      portal,
      provider: input.provider,
      status: input.status,
      configEncrypted: encryptedConfig
    },
    select: {
      id: true,
      portal: true,
      provider: true,
      status: true,
      lastSyncAt: true,
      lastError: true,
      configEncrypted: true
    }
  });

  return {
    id: connection.id,
    portal: connection.portal,
    provider: connection.provider,
    status: connection.status,
    lastSyncAt: connection.lastSyncAt ? connection.lastSyncAt.toISOString() : null,
    lastError: connection.lastError,
    hasConfig: Boolean(connection.configEncrypted)
  };
}

export async function removeMonitoringConnection(input: {
  userId: string;
  id: string;
}) {
  await prisma.monitoringConnection.deleteMany({
    where: {
      id: input.id,
      userId: input.userId
    }
  });
}

export async function listMonitoringEvents(input: {
  userId: string;
  page: number;
  pageSize: number;
  severity?: UnifiedSeverity;
  portal?: string;
}) {
  const where: Prisma.MonitoringEventWhereInput = {
    userId: input.userId
  };

  if (input.portal) {
    where.portal = input.portal.trim().toLowerCase();
  }

  if (input.severity) {
    where.severity = severityToPrisma(input.severity);
  }

  const [total, rows] = await Promise.all([
    prisma.monitoringEvent.count({ where }),
    prisma.monitoringEvent.findMany({
      where,
      orderBy: {
        eventTimestamp: "desc"
      },
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
      select: {
        id: true,
        source: true,
        portal: true,
        eventType: true,
        message: true,
        detectedCompany: true,
        detectedBy: true,
        severity: true,
        processId: true,
        item: true,
        eventTimestamp: true
      }
    })
  ]);

  return {
    page: input.page,
    pageSize: input.pageSize,
    total,
    items: rows.map((row) => ({
      id: row.id,
      source: mapPrismaSourceToUnified(row.source),
      portal: row.portal,
      eventType: mapPrismaEventTypeToUnified(row.eventType),
      message: row.message,
      severity: mapPrismaSeverityToUnified(row.severity),
      detectedCompany: row.detectedCompany,
      detectedBy: mapPrismaDetectionToUnified(row.detectedBy),
      processId: row.processId ?? undefined,
      item: row.item ?? undefined,
      timestamp: row.eventTimestamp.toISOString()
    }))
  };
}

async function existsAsDuplicate(input: {
  userId: string;
  portal: string;
  processId?: string;
  messageHash: string;
  timestamp: Date;
}) {
  const windowStart = new Date(input.timestamp.getTime() - 5_000);
  const windowEnd = new Date(input.timestamp.getTime() + 5_000);

  const duplicate = await prisma.monitoringEvent.findFirst({
    where: {
      userId: input.userId,
      portal: input.portal,
      processId: input.processId ?? null,
      messageHash: input.messageHash,
      eventTimestamp: {
        gte: windowStart,
        lte: windowEnd
      }
    },
    select: {
      id: true
    }
  });

  return Boolean(duplicate);
}

export async function ingestMonitoringEvents(input: {
  userId: string;
  events: UnifiedEvent[];
  includeNonMatched?: boolean;
}) {
  if (!serverEnv.MONITORING_V2_ENABLED) {
    return {
      ingested: 0,
      created: 0,
      duplicates: 0,
      matched: 0
    };
  }

  return runInUserQueue(input.userId, async () => {
    const userContext = await loadUserContext(input.userId);
    const unified = unifyEvents(input.events).slice(0, serverEnv.MONITORING_ORCHESTRATOR_MAX_EVENTS);
    const matched = applyMatchEngine({
      events: unified,
      user: userContext,
      includeNonMatched: input.includeNonMatched ?? false
    });
    const classified = matched.map((event) => classifyUnifiedEvent(event));

    let duplicates = 0;
    const persisted: Array<UnifiedEvent & { persistedId: string }> = [];

    for (const event of classified) {
      const timestamp = new Date(event.timestamp);
      const normalizedMessage = normalizeMonitoringText(event.normalizedMessage || event.message);
      const messageHash = computeEventHash({
        portal: event.portal,
        eventType: event.eventType,
        normalizedMessage,
        processId: event.processId
      });

      const duplicate = await existsAsDuplicate({
        userId: input.userId,
        portal: event.portal,
        processId: event.processId,
        messageHash,
        timestamp
      });

      if (duplicate) {
        duplicates += 1;
        continue;
      }

      const created = await prisma.monitoringEvent.create({
        data: {
          userId: input.userId,
          source: sourceToPrisma(event.source),
          portal: event.portal,
          eventType: typeToPrisma(event.eventType),
          message: event.message,
          normalizedMessage,
          messageHash,
          detectedCompany: event.detectedCompany,
          detectedBy: detectedByToPrisma(event.detectedBy),
          severity: severityToPrisma(event.severity),
          processId: event.processId,
          item: event.item,
          eventTimestamp: timestamp,
          rawData: event.rawData as Prisma.InputJsonValue
        },
        select: {
          id: true
        }
      });

      persisted.push({
        ...event,
        normalizedMessage,
        persistedId: created.id
      });
    }

    if (persisted.length > 0) {
      await dispatchMonitoringAlerts({
        userId: input.userId,
        events: persisted
      });
    }

    return {
      ingested: unified.length,
      created: persisted.length,
      duplicates,
      matched: classified.filter((event) => event.detectedCompany).length
    };
  });
}

async function collectByProvider(input: {
  provider: "API" | "EMAIL" | "SESSION";
  user: MonitoringUserContext;
  connections: Array<{
    id: string;
    userId: string;
    portal: string;
    provider: "API" | "EMAIL" | "SESSION";
    status: "ACTIVE" | "PAUSED" | "ERROR";
    configEncrypted: string | null;
  }>;
  maxEvents: number;
}) {
  const provider =
    input.provider === "API"
      ? apiMonitoringProvider
      : input.provider === "EMAIL"
        ? emailMonitoringProvider
        : sessionMonitoringProvider;

  const events: UnifiedEvent[] = [];

  for (const connection of input.connections) {
    const config = decryptMonitoringConfig(connection.configEncrypted);

    try {
      const collected = await provider.collect({
        user: input.user,
        connection,
        config,
        options: {
          maxEvents: input.maxEvents,
          timeoutMs: serverEnv.MONITORING_ALERT_TIMEOUT_MS
        }
      });

      events.push(...collected);

      await prisma.monitoringConnection.update({
        where: {
          id: connection.id
        },
        data: {
          lastSyncAt: new Date(),
          lastError: null
        }
      });
    } catch (error) {
      orchestratorLogger.warn("Monitoring provider collection failed.", {
        provider: input.provider,
        portal: connection.portal,
        error
      });

      await prisma.monitoringConnection.update({
        where: {
          id: connection.id
        },
        data: {
          lastError: error instanceof Error ? error.message.slice(0, 400) : "Falha desconhecida"
        }
      });
    }
  }

  return events;
}

async function cleanupOldMonitoringEvents(userId: string) {
  if (serverEnv.MONITORING_EVENT_RETENTION_DAYS <= 0) {
    return;
  }

  const threshold = new Date(
    Date.now() - serverEnv.MONITORING_EVENT_RETENTION_DAYS * 24 * 60 * 60 * 1000
  );

  await prisma.monitoringEvent.deleteMany({
    where: {
      userId,
      eventTimestamp: {
        lt: threshold
      }
    }
  });
}

export async function runMonitoringOrchestrator(input: {
  userId: string;
  portal?: string;
  maxEvents?: number;
}) {
  if (!serverEnv.MONITORING_V2_ENABLED) {
    throw new AppError({
      message: "Monitoramento v2 desabilitado.",
      code: "MONITORING_V2_DISABLED",
      statusCode: 400,
      exposeMessage: true
    });
  }

  return runInUserQueue(input.userId, async () => {
    const maxEvents = Math.min(
      Math.max(input.maxEvents ?? 200, 1),
      serverEnv.MONITORING_ORCHESTRATOR_MAX_EVENTS
    );
    const userContext = await loadUserContext(input.userId);

    const connections = await prisma.monitoringConnection.findMany({
      where: {
        userId: input.userId,
        status: "ACTIVE",
        ...(input.portal ? { portal: input.portal.trim().toLowerCase() } : {})
      },
      select: {
        id: true,
        userId: true,
        portal: true,
        provider: true,
        status: true,
        configEncrypted: true
      }
    });

    const apiConnections = connections.filter((connection) => connection.provider === "API");
    const emailConnections = connections.filter((connection) => connection.provider === "EMAIL");
    const sessionConnections = connections.filter((connection) => connection.provider === "SESSION");

    const [apiEvents, emailEvents, sessionEvents] = await Promise.all([
      collectByProvider({
        provider: "API",
        user: userContext,
        connections: apiConnections,
        maxEvents
      }),
      collectByProvider({
        provider: "EMAIL",
        user: userContext,
        connections: emailConnections,
        maxEvents
      }),
      collectByProvider({
        provider: "SESSION",
        user: userContext,
        connections: sessionConnections,
        maxEvents
      })
    ]);

    const merged = unifyEvents([...apiEvents, ...emailEvents, ...sessionEvents]).slice(0, maxEvents);
    const ingestResult = await ingestMonitoringEvents({
      userId: input.userId,
      events: merged
    });

    await cleanupOldMonitoringEvents(input.userId);

    orchestratorLogger.info("Monitoring orchestrator run completed.", {
      userId: input.userId,
      providerStats: {
        api: apiEvents.length,
        email: emailEvents.length,
        session: sessionEvents.length
      },
      ingestResult
    });

    return {
      ok: true,
      scanned: merged.length,
      providerStats: {
        api: apiEvents.length,
        email: emailEvents.length,
        session: sessionEvents.length
      },
      ingestResult
    };
  });
}
