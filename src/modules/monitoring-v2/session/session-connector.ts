import { z } from "zod";

import { parseDomMutationToEvent, type DomMutationPayload } from "@/src/modules/monitoring-v2/session/dom-watcher";
import {
  parseNetworkPayloadToEvent,
  type SessionNetworkPayload
} from "@/src/modules/monitoring-v2/session/network-listener";
import type { UnifiedEvent } from "@/src/modules/monitoring-v2/models/unified-event.model";

const connectorPayloadSchema = z.object({
  type: z.enum(["dom", "network"]),
  payload: z.unknown()
});

export type SessionConnectorPayload = z.infer<typeof connectorPayloadSchema>;

export function parseSessionConnectorPayload(input: unknown): UnifiedEvent {
  const parsed = connectorPayloadSchema.parse(input);

  if (parsed.type === "dom") {
    return parseDomMutationToEvent(parsed.payload as DomMutationPayload);
  }

  return parseNetworkPayloadToEvent(parsed.payload as SessionNetworkPayload);
}
