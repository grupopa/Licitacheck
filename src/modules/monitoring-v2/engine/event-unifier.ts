import { deduplicateUnifiedEvents } from "@/src/modules/monitoring-v2/engine/deduplication-engine";
import {
  buildUnifiedEvent,
  normalizeMonitoringText,
  type UnifiedEvent
} from "@/src/modules/monitoring-v2/models/unified-event.model";

export function unifyEvents(input: Array<UnifiedEvent | null | undefined>) {
  const normalizedEvents = input
    .filter((event): event is UnifiedEvent => Boolean(event))
    .map((event) =>
      buildUnifiedEvent({
        ...event,
        message: event.message,
        normalizedMessage: normalizeMonitoringText(event.normalizedMessage || event.message)
      })
    );

  const deduped = deduplicateUnifiedEvents(normalizedEvents);

  return deduped.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
}
