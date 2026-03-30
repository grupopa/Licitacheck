import {
  computeEventHash,
  type UnifiedEvent
} from "@/src/modules/monitoring-v2/models/unified-event.model";

const DEDUP_WINDOW_MS = 5_000;

export function deduplicateUnifiedEvents(events: UnifiedEvent[]) {
  const map = new Map<string, UnifiedEvent>();

  for (const event of events) {
    const hash = computeEventHash({
      portal: event.portal,
      eventType: event.eventType,
      normalizedMessage: event.normalizedMessage,
      processId: event.processId
    });

    const timestampMs = Date.parse(event.timestamp);
    const key = `${event.portal}|${event.processId ?? ""}|${hash}`;
    const previous = map.get(key);

    if (!previous) {
      map.set(key, event);
      continue;
    }

    const previousTimestampMs = Date.parse(previous.timestamp);
    const distance = Math.abs(timestampMs - previousTimestampMs);

    if (Number.isNaN(distance) || distance > DEDUP_WINDOW_MS) {
      // preserve both by adding a more granular key
      map.set(`${key}|${event.id}`, event);
      continue;
    }

    // keep most informative message
    if (event.message.length > previous.message.length) {
      map.set(key, event);
    }
  }

  return Array.from(map.values());
}
