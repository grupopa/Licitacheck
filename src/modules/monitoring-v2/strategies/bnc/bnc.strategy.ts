import type { PortalMonitoringStrategy } from "@/src/modules/monitoring-v2/strategies/base.strategy";
import { buildUnifiedEvent } from "@/src/modules/monitoring-v2/models/unified-event.model";
import { genericSessionMonitoringStrategy } from "@/src/modules/monitoring-v2/strategies/generic/generic-session.strategy";

function parseBncApiUrl(config: Record<string, unknown>) {
  if (typeof config.bncApiUrl === "string" && config.bncApiUrl.trim()) {
    return config.bncApiUrl.trim();
  }
  return "";
}

function buildHeaders(config: Record<string, unknown>) {
  const headers: Record<string, string> = {
    Accept: "application/json,text/plain,*/*"
  };
  if (typeof config.cookie === "string" && config.cookie.trim()) {
    headers.Cookie = config.cookie.trim();
  }
  if (typeof config.bearerToken === "string" && config.bearerToken.trim()) {
    headers.Authorization = `Bearer ${config.bearerToken.trim()}`;
  }
  return headers;
}

export const bncMonitoringStrategy: PortalMonitoringStrategy = {
  portalId: "bnc",
  mode: "session_ajax",
  async bootstrapFromUrl(input) {
    const base = await genericSessionMonitoringStrategy.bootstrapFromUrl(input);
    return {
      ...base,
      title: base.title || "BNC - item monitorado",
      metadata: {
        ...(base.metadata ?? {}),
        portal: "bnc"
      }
    };
  },
  async poll(input) {
    const apiUrl = parseBncApiUrl(input.connectionConfig);
    if (!apiUrl) {
      return genericSessionMonitoringStrategy.poll(input);
    }

    const headers = buildHeaders(input.connectionConfig);

    try {
      const response = await fetch(apiUrl, {
        method: "GET",
        headers,
        cache: "no-store"
      });

      if (response.status === 401 || response.status === 403) {
        return {
          events: [],
          sessionExpired: true,
          diagnostics: {
            source: "bnc-api",
            status: response.status
          }
        };
      }

      if (!response.ok) {
        return genericSessionMonitoringStrategy.poll(input);
      }

      const payload = (await response.json().catch(() => null)) as
        | { updates?: Array<{ title?: string; description?: string; processId?: string; lote?: string }> }
        | null;
      const updates = Array.isArray(payload?.updates) ? payload.updates : [];

      const events = updates
        .slice(0, input.maxEvents)
        .map((update) => {
          const text = [update.title, update.description].filter(Boolean).join(" - ").trim();
          if (!text) {
            return null;
          }
          return buildUnifiedEvent({
            source: "session",
            portal: "bnc",
            eventType: "status",
            message: text,
            processId: update.processId || input.item.normalizedProcessId || undefined,
            item: update.lote || input.item.normalizedBatchId || undefined,
            rawData: {
              source: "bnc-api"
            }
          });
        })
        .filter((event): event is ReturnType<typeof buildUnifiedEvent> => Boolean(event));

      if (events.length > 0) {
        return {
          events,
          diagnostics: {
            source: "bnc-api",
            updates: updates.length
          }
        };
      }
    } catch {
      // ignore and fallback
    }

    return genericSessionMonitoringStrategy.poll(input);
  }
};

