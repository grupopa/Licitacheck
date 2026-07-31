import { setTimeout as wait } from "node:timers/promises";

import type {
  MonitoringConnectionInput,
  MonitoringProvider
} from "@/src/modules/monitoring-v2/providers/base.provider";
import {
  buildUnifiedEvent,
  parseDateToIso,
  type MonitoringUserContext,
  type UnifiedEvent
} from "@/src/modules/monitoring-v2/models/unified-event.model";
import { logger } from "@/server/infra/logging/logger";

type WebhookEventInput = {
  message: string;
  eventType?: "chat" | "status" | "notification";
  processId?: string;
  item?: string;
  timestamp?: string;
  rawData?: unknown;
};

const apiLogger = logger.child({
  scope: "monitoring-v2-api-provider"
});

const webhookQueue = new Map<string, UnifiedEvent[]>();

export function pushApiWebhookEvents(input: {
  userId: string;
  portal: string;
  events: WebhookEventInput[];
}) {
  const events = input.events.map((item) =>
    buildUnifiedEvent({
      source: "api",
      portal: input.portal,
      eventType: item.eventType ?? "notification",
      message: item.message,
      processId: item.processId,
      item: item.item,
      timestamp: item.timestamp,
      rawData: item.rawData
    })
  );

  const current = webhookQueue.get(input.userId) ?? [];
  current.push(...events);
  webhookQueue.set(input.userId, current);
}

export function consumeApiWebhookEvents(userId: string, maxEvents: number) {
  const current = webhookQueue.get(userId) ?? [];
  if (current.length === 0) {
    return [];
  }

  const drained = current.splice(0, maxEvents);
  webhookQueue.set(userId, current);
  return drained;
}

export function buildWebhookEvents(input: {
  portal: string;
  events: Array<{
    message: string;
    eventType?: "chat" | "status" | "notification";
    processId?: string;
    item?: string;
    timestamp?: string;
    rawData?: unknown;
  }>;
}) {
  return input.events.map((item) =>
    buildUnifiedEvent({
      source: "api",
      portal: input.portal,
      eventType: item.eventType ?? "notification",
      message: item.message,
      processId: item.processId,
      item: item.item,
      timestamp: item.timestamp,
      rawData: item.rawData
    })
  );
}

function parsePolledPayload(input: {
  payload: unknown;
  portal: string;
}) {
  if (!input.payload || typeof input.payload !== "object") {
    return [];
  }

  const records = Array.isArray((input.payload as { events?: unknown }).events)
    ? ((input.payload as { events: unknown[] }).events as unknown[])
    : Array.isArray(input.payload)
      ? (input.payload as unknown[])
      : [];

  return records
    .filter((record): record is Record<string, unknown> => Boolean(record && typeof record === "object"))
    .map((record) =>
      buildUnifiedEvent({
        source: "api",
        portal: input.portal,
        eventType: toEventType(record.eventType),
        message: String(record.message ?? record.text ?? record.title ?? "Atualizacao de portal"),
        processId: typeof record.processId === "string" ? record.processId : undefined,
        item: typeof record.item === "string" ? record.item : undefined,
        timestamp: parseDateToIso(record.timestamp),
        rawData: record
      })
    );
}

function toEventType(value: unknown): "chat" | "status" | "notification" {
  if (value === "chat" || value === "status" || value === "notification") {
    return value;
  }

  return "notification";
}

async function pollApi(input: {
  connection: MonitoringConnectionInput;
  config: Record<string, unknown>;
  timeoutMs: number;
  maxEvents: number;
}) {
  const pollUrl = typeof input.config.pollUrl === "string" ? input.config.pollUrl.trim() : "";
  if (!pollUrl) {
    return [];
  }

  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), input.timeoutMs);

  try {
    const headers: Record<string, string> = {};
    if (typeof input.config.bearerToken === "string" && input.config.bearerToken.trim()) {
      headers.Authorization = `Bearer ${input.config.bearerToken.trim()}`;
    }
    if (typeof input.config.apiKey === "string" && input.config.apiKey.trim()) {
      headers["X-API-Key"] = input.config.apiKey.trim();
    }

    const response = await fetch(pollUrl, {
      method: "GET",
      headers,
      signal: controller.signal,
      cache: "no-store"
    });

    if (!response.ok) {
      apiLogger.warn("API provider polling returned non-success status.", {
        portal: input.connection.portal,
        status: response.status
      });
      return [];
    }

    const payload = (await response.json().catch(() => null)) as unknown;
    const parsed = parsePolledPayload({
      payload,
      portal: input.connection.portal
    });

    return parsed.slice(0, input.maxEvents);
  } catch (error) {
    apiLogger.warn("API provider polling failed.", {
      portal: input.connection.portal,
      error
    });
    return [];
  } finally {
    clearTimeout(timeoutHandle);
    await wait(1);
  }
}

export const apiMonitoringProvider: MonitoringProvider = {
  source: "api",
  async collect(input) {
    const queueEvents = consumeApiWebhookEvents(input.user.userId, input.options.maxEvents);
    if (queueEvents.length > 0) {
      return queueEvents;
    }

    return pollApi({
      connection: input.connection,
      config: input.config,
      timeoutMs: input.options.timeoutMs,
      maxEvents: input.options.maxEvents
    });
  }
};
