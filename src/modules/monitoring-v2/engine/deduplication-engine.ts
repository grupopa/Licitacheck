import {
  computeEventHash,
  type UnifiedEvent
} from "@/src/modules/monitoring-v2/models/unified-event.model";

const DEFAULT_DEDUP_WINDOW_MS = 30_000;
const DEDUP_WINDOW_BY_TYPE: Record<UnifiedEvent["eventType"], number> = {
  chat: 10 * 60 * 1000,
  status: 2 * 60 * 1000,
  notification: 2 * 60 * 1000,
  email: 10 * 60 * 1000
};

const severityWeight: Record<UnifiedEvent["severity"], number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4
};

function eventScore(event: UnifiedEvent) {
  return (
    event.message.length +
    (event.detectedCompany ? 400 : 0) +
    severityWeight[event.severity] * 100 +
    (event.sourceUrl ? 40 : 0)
  );
}

function dedupWindowForType(eventType: UnifiedEvent["eventType"]) {
  return DEDUP_WINDOW_BY_TYPE[eventType] ?? DEFAULT_DEDUP_WINDOW_MS;
}

export function deduplicateUnifiedEvents(events: UnifiedEvent[]) {
  const map = new Map<string, UnifiedEvent>();
  const externalIdMap = new Map<string, UnifiedEvent>();

  for (const event of events) {
    const externalIdKey =
      event.externalEventId && event.externalEventId.trim().length > 0
        ? `${event.portal}|${event.eventType}|${event.externalEventId.trim().toLowerCase()}`
        : null;

    if (externalIdKey) {
      const previousByExternalId = externalIdMap.get(externalIdKey);

      if (!previousByExternalId || eventScore(event) >= eventScore(previousByExternalId)) {
        externalIdMap.set(externalIdKey, event);
      }

      continue;
    }

    const hash = computeEventHash({
      portal: event.portal,
      eventType: event.eventType,
      normalizedMessage: event.normalizedMessage,
      processId: event.processId,
      item: event.item,
      sourceUrl: event.sourceUrl,
      externalEventId: event.externalEventId
    });

    const timestampMs = Date.parse(event.timestamp);
    const key = `${event.portal}|${event.eventType}|${event.processId ?? ""}|${event.item ?? ""}|${hash}`;
    const previous = map.get(key);

    if (!previous) {
      map.set(key, event);
      continue;
    }

    const previousTimestampMs = Date.parse(previous.timestamp);
    const distance = Math.abs(timestampMs - previousTimestampMs);
    const dedupWindowMs = dedupWindowForType(event.eventType);

    if (Number.isNaN(distance) || distance > dedupWindowMs) {
      // preserve both by adding a more granular key
      map.set(`${key}|${event.timestamp}|${event.id}`, event);
      continue;
    }

    // keep most informative message/event variant
    if (eventScore(event) >= eventScore(previous)) {
      map.set(key, event);
    }
  }

  return [...externalIdMap.values(), ...map.values()];
}
