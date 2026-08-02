import { Prisma, type MonitoringAlertChannel, type MonitoringItemPriority, type MonitoringItemStatus } from "@prisma/client";

import { getPortalById, portalCatalog } from "@/src/config/portal-catalog";
import { detectPortalFromUrl } from "@/src/modules/monitoring-v2/engine/portal-detection";
import type { MonitoringUserContext } from "@/src/modules/monitoring-v2/models/unified-event.model";
import { decryptMonitoringConfig } from "@/src/modules/monitoring-v2/security/connection-crypto";
import { resolvePortalMonitoringStrategy } from "@/src/modules/monitoring-v2/strategies/registry";
import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";

export async function listPortalCards(userId: string) {
  const connections = await prisma.monitoringConnection.findMany({
    where: { userId },
    select: {
      id: true,
      portal: true,
      provider: true,
      status: true,
      lastSyncAt: true,
      expiresAt: true,
      lastError: true
    }
  });

  const itemsByPortal = await prisma.monitoringItem.groupBy({
    by: ["portal"],
    where: {
      userId,
      status: { in: ["ACTIVE", "PAUSED", "ERROR", "EXPIRED"] }
    },
    _count: { _all: true }
  });

  const itemMap = new Map(itemsByPortal.map((row) => [row.portal, row._count._all]));

  return portalCatalog.map((portal) => {
    const connection = connections.find((entry) => entry.portal === portal.id);

    return {
      portal,
      connection: connection
        ? {
            id: connection.id,
            provider: connection.provider,
            status: connection.status,
            lastSyncAt: connection.lastSyncAt?.toISOString() ?? null,
            expiresAt: connection.expiresAt?.toISOString() ?? null,
            lastError: connection.lastError
          }
        : null,
      monitoredItems: itemMap.get(portal.id) ?? 0
    };
  });
}

export async function listMonitoringItems(input: {
  userId: string;
  status?: MonitoringItemStatus | "ALL";
  portal?: string;
}) {
  const where: Prisma.MonitoringItemWhereInput = {
    userId: input.userId
  };

  if (input.portal) {
    where.portal = input.portal.trim().toLowerCase();
  }

  if (input.status && input.status !== "ALL") {
    where.status = input.status;
  }

  const items = await prisma.monitoringItem.findMany({
    where,
    orderBy: [
      { priority: "desc" },
      { updatedAt: "desc" }
    ],
    take: 200,
    select: {
      id: true,
      portal: true,
      sourceUrl: true,
      normalizedProcessId: true,
      normalizedBatchId: true,
      title: true,
      description: true,
      status: true,
      priority: true,
      severity: true,
      monitoringMode: true,
      alertChannels: true,
      lastEventAt: true,
      lastCheckedAt: true,
      lastSuccessAt: true,
      nextPollAt: true,
      failureCount: true,
      renewalRequired: true,
      metadataJson: true,
      updatedAt: true
    }
  });

  return items.map((item) => ({
    ...item,
    portalMeta: getPortalById(item.portal),
    lastEventAt: item.lastEventAt?.toISOString() ?? null,
    lastCheckedAt: item.lastCheckedAt?.toISOString() ?? null,
    lastSuccessAt: item.lastSuccessAt?.toISOString() ?? null,
    nextPollAt: item.nextPollAt?.toISOString() ?? null,
    matchKeywords: extractMatchKeywords(item.metadataJson),
    updatedAt: item.updatedAt.toISOString()
  }));
}

export async function detectPortalForMonitoringUrl(url: string) {
  const detection = detectPortalFromUrl(url);

  return {
    portal: detection.portal,
    confidence: detection.confidence,
    reason: detection.reason
  };
}

export async function createMonitoringItem(input: {
  userId: string;
  sourceUrl: string;
  portalId?: string;
  priority?: MonitoringItemPriority;
  alertChannels?: MonitoringAlertChannel[];
  matchKeywords?: string[];
  title?: string;
  description?: string;
  userContext: MonitoringUserContext;
}) {
  const sourceUrl = input.sourceUrl.trim();

  if (!sourceUrl) {
    throw new AppError({
      message: "Informe um link valido para monitoramento.",
      code: "MONITORING_URL_REQUIRED",
      statusCode: 400,
      exposeMessage: true
    });
  }

  const detection = detectPortalFromUrl(sourceUrl);
  const selectedPortalId = (input.portalId?.trim().toLowerCase() || detection.portal.id).trim().toLowerCase();
  const portal = getPortalById(selectedPortalId);

  const connection = await prisma.monitoringConnection.findFirst({
    where: {
      userId: input.userId,
      portal: portal.id,
      status: { in: ["ACTIVE", "PAUSED"] }
    },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      portal: true,
      provider: true,
      status: true,
      configEncrypted: true
    }
  });

  if (!connection) {
    throw new AppError({
      message: `Conecte o portal ${portal.name} antes de cadastrar o monitoramento.`,
      code: "MONITORING_CONNECTION_REQUIRED",
      statusCode: 400,
      exposeMessage: true
    });
  }

  const strategy = resolvePortalMonitoringStrategy(portal);
  const extraMatchKeywords = normalizeMatchKeywords(input.matchKeywords);

  const bootstrap = await strategy.bootstrapFromUrl({
    portal,
    sourceUrl,
    connectionConfig: decryptMonitoringConfig(connection.configEncrypted),
    user: input.userContext
  });

  const created = await prisma.monitoringItem.create({
    data: {
      userId: input.userId,
      portal: portal.id,
      portalConnectionId: connection.id,
      sourceUrl,
      normalizedExternalId: bootstrap.normalizedExternalId,
      normalizedProcessId: bootstrap.normalizedProcessId,
      normalizedBatchId: bootstrap.normalizedBatchId,
      title: (input.title?.trim() || bootstrap.title || null) ?? null,
      description: (input.description?.trim() || bootstrap.description || null) ?? null,
      status: "ACTIVE",
      priority: input.priority ?? "MEDIUM",
      monitoringMode: strategy.mode,
      alertChannels:
        input.alertChannels && input.alertChannels.length > 0
          ? input.alertChannels
          : ["INAPP"],
      lastCursor: bootstrap.cursor,
      fingerprint: bootstrap.fingerprint,
      metadataJson: {
        ...(bootstrap.metadata ?? {}),
        ...(extraMatchKeywords.length > 0 ? { matchKeywords: extraMatchKeywords } : {})
      } as Prisma.InputJsonValue,
      nextPollAt: new Date()
    },
    select: {
      id: true
    }
  });

  return created.id;
}

export async function patchMonitoringItem(input: {
  userId: string;
  itemId: string;
  status?: MonitoringItemStatus;
  priority?: MonitoringItemPriority;
  alertChannels?: MonitoringAlertChannel[];
}) {
  const data: Prisma.MonitoringItemUpdateManyMutationInput = {};

  if (input.status) {
    data.status = input.status;

    if (input.status === "ACTIVE") {
      data.nextPollAt = new Date();
    }
  }

  if (input.priority) {
    data.priority = input.priority;
  }

  if (input.alertChannels) {
    data.alertChannels = input.alertChannels;
  }

  await prisma.monitoringItem.updateMany({
    where: {
      id: input.itemId,
      userId: input.userId
    },
    data
  });
}

export async function removeMonitoringItem(input: {
  userId: string;
  itemId: string;
}) {
  await prisma.monitoringItem.deleteMany({
    where: {
      id: input.itemId,
      userId: input.userId
    }
  });
}

function normalizeMatchKeywords(values: string[] | undefined) {
  if (!values || values.length === 0) {
    return [];
  }

  return Array.from(
    new Set(
      values
        .map((value) => value.trim())
        .filter((value) => value.length >= 2)
        .slice(0, 30)
    )
  );
}

function extractMatchKeywords(metadata: unknown) {
  if (!metadata || typeof metadata !== "object") {
    return [] as string[];
  }

  const value = (metadata as { matchKeywords?: unknown }).matchKeywords;
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 30);
}
