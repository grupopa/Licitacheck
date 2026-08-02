import type { MonitoringProvider } from "@/src/modules/monitoring-v2/providers/base.provider";
import type { UnifiedEvent } from "@/src/modules/monitoring-v2/models/unified-event.model";
import { logger } from "@/server/infra/logging/logger";

const sessionProviderLogger = logger.child({
  scope: "monitoring-v2-session-provider"
});

const sessionQueue = new Map<string, UnifiedEvent[]>();

export function pushSessionEvents(input: {
  userId: string;
  events: UnifiedEvent[];
}) {
  const current = sessionQueue.get(input.userId) ?? [];
  current.push(...input.events);
  sessionQueue.set(input.userId, current);
}

export function consumeSessionEvents(input: {
  userId: string;
  maxEvents: number;
}) {
  const current = sessionQueue.get(input.userId) ?? [];
  if (current.length === 0) {
    return [];
  }

  const drained = current.splice(0, input.maxEvents);
  sessionQueue.set(input.userId, current);
  return drained;
}

export const sessionMonitoringProvider: MonitoringProvider = {
  source: "session",
  async collect(input) {
    const events = consumeSessionEvents({
      userId: input.user.userId,
      maxEvents: input.options.maxEvents
    });

    if (events.length > 0) {
      sessionProviderLogger.info("Session provider drained queued events.", {
        userId: input.user.userId,
        portal: input.connection.portal,
        count: events.length
      });
    }

    return events;
  }
};
