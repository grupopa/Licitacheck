import { z } from "zod";

import { buildUnifiedEvent, type UnifiedEvent } from "@/src/modules/monitoring-v2/models/unified-event.model";

const domMutationSchema = z.object({
  portal: z.string().trim().min(1),
  message: z.string().trim().min(1),
  processId: z.string().trim().optional(),
  item: z.string().trim().optional(),
  timestamp: z.string().trim().optional(),
  rawData: z.unknown().optional()
});

export type DomMutationPayload = z.infer<typeof domMutationSchema>;

export function parseDomMutationToEvent(payload: unknown): UnifiedEvent {
  const parsed = domMutationSchema.parse(payload);

  return buildUnifiedEvent({
    source: "session",
    portal: parsed.portal,
    eventType: "chat",
    message: parsed.message,
    processId: parsed.processId,
    item: parsed.item,
    timestamp: parsed.timestamp,
    rawData: parsed.rawData
  });
}
