import type { PortalMonitoringStrategy } from "@/src/modules/monitoring-v2/strategies/base.strategy";
import { buildUnifiedEvent } from "@/src/modules/monitoring-v2/models/unified-event.model";
import { genericSessionMonitoringStrategy } from "@/src/modules/monitoring-v2/strategies/generic/generic-session.strategy";

function buildHeaders(config: Record<string, unknown>) {
  const headers: Record<string, string> = {
    Accept: "application/json,text/plain,*/*"
  };
  if (typeof config.cookie === "string" && config.cookie.trim()) {
    headers.Cookie = config.cookie.trim();
  }
  return headers;
}

function parseEndpointList(config: Record<string, unknown>) {
  const value = config.monitorEndpoints;
  if (!Array.isArray(value)) {
    return [] as string[];
  }
  return value
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export const bllMonitoringStrategy: PortalMonitoringStrategy = {
  portalId: "bll",
  mode: "session_ajax",
  async bootstrapFromUrl(input) {
    const base = await genericSessionMonitoringStrategy.bootstrapFromUrl(input);
    return {
      ...base,
      title: base.title || "BLL - item monitorado",
      metadata: {
        ...(base.metadata ?? {}),
        portal: "bll"
      }
    };
  },
  async poll(input) {
    const endpoints = parseEndpointList(input.connectionConfig);
    if (endpoints.length === 0) {
      return genericSessionMonitoringStrategy.poll(input);
    }

    const headers = buildHeaders(input.connectionConfig);
    const events = [];

    for (const endpoint of endpoints.slice(0, 3)) {
      try {
        const response = await fetch(endpoint, {
          method: "GET",
          headers,
          cache: "no-store"
        });
        if (response.status === 401 || response.status === 403) {
          return {
            events: [],
            sessionExpired: true,
            diagnostics: {
              source: "bll-endpoint",
              status: response.status
            }
          };
        }
        if (!response.ok) {
          continue;
        }

        const payload = (await response.json().catch(() => null)) as
          | { messages?: Array<{ text?: string; processId?: string; lote?: string }> }
          | null;
        const messages = Array.isArray(payload?.messages) ? payload.messages : [];
        for (const message of messages.slice(0, input.maxEvents)) {
          const text = (message.text ?? "").trim();
          if (!text) {
            continue;
          }
          events.push(
            buildUnifiedEvent({
              source: "session",
              portal: "bll",
              eventType: "chat",
              message: text,
              processId: message.processId || input.item.normalizedProcessId || undefined,
              item: message.lote || input.item.normalizedBatchId || undefined,
              rawData: {
                endpoint
              }
            })
          );
        }
      } catch {
        // ignore endpoint errors and continue
      }
    }

    if (events.length > 0) {
      return {
        events: events.slice(0, input.maxEvents),
        diagnostics: {
          source: "bll-endpoints",
          endpoints: endpoints.length
        }
      };
    }

    return genericSessionMonitoringStrategy.poll(input);
  }
};

