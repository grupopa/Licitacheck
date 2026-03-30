import { z } from "zod";

import { buildUnifiedEvent, type UnifiedEvent } from "@/src/modules/monitoring-v2/models/unified-event.model";

const networkPayloadSchema = z.object({
  portal: z.string().trim().min(1),
  eventType: z.enum(["chat", "status", "notification"]).default("notification"),
  message: z.string().trim().min(1),
  processId: z.string().trim().optional(),
  item: z.string().trim().optional(),
  timestamp: z.string().trim().optional(),
  rawData: z.unknown().optional()
});

export type SessionNetworkPayload = z.infer<typeof networkPayloadSchema>;

export function parseNetworkPayloadToEvent(payload: unknown): UnifiedEvent {
  const parsed = networkPayloadSchema.parse(payload);

  return buildUnifiedEvent({
    source: "session",
    portal: parsed.portal,
    eventType: parsed.eventType,
    message: parsed.message,
    processId: parsed.processId,
    item: parsed.item,
    timestamp: parsed.timestamp,
    rawData: parsed.rawData
  });
}
