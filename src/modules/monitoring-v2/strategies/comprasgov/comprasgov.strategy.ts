import type { PortalMonitoringStrategy } from "@/src/modules/monitoring-v2/strategies/base.strategy";
import { buildUnifiedEvent } from "@/src/modules/monitoring-v2/models/unified-event.model";
import { genericSessionMonitoringStrategy } from "@/src/modules/monitoring-v2/strategies/generic/generic-session.strategy";

function parseApiUrl(config: Record<string, unknown>) {
  if (typeof config.pollUrl === "string" && config.pollUrl.trim()) {
    return config.pollUrl.trim();
  }
  if (typeof config.comprasGovApiUrl === "string" && config.comprasGovApiUrl.trim()) {
    return config.comprasGovApiUrl.trim();
  }
  return "";
}

function buildHeaders(config: Record<string, unknown>) {
  const headers: Record<string, string> = {
    Accept: "application/json,text/plain,*/*"
  };
  if (typeof config.bearerToken === "string" && config.bearerToken.trim()) {
    headers.Authorization = `Bearer ${config.bearerToken.trim()}`;
  }
  if (typeof config.apiKey === "string" && config.apiKey.trim()) {
    headers["X-API-Key"] = config.apiKey.trim();
  }
  if (typeof config.cookie === "string" && config.cookie.trim()) {
    headers.Cookie = config.cookie.trim();
  }
  return headers;
}

export const comprasGovMonitoringStrategy: PortalMonitoringStrategy = {
  portalId: "comprasgov",
  mode: "hybrid",
  async bootstrapFromUrl(input) {
    const base = await genericSessionMonitoringStrategy.bootstrapFromUrl(input);
    return {
      ...base,
      title: base.title || "Compras.gov - item monitorado",
      metadata: {
        ...(base.metadata ?? {}),
        portal: "comprasgov"
      }
    };
  },
  async poll(input) {
    const apiUrl = parseApiUrl(input.connectionConfig);
    if (!apiUrl) {
      return genericSessionMonitoringStrategy.poll(input);
    }

    try {
      const response = await fetch(apiUrl, {
        method: "GET",
        headers: buildHeaders(input.connectionConfig),
        cache: "no-store"
      });

      if (response.status === 401 || response.status === 403) {
        return {
          events: [],
          sessionExpired: true,
          diagnostics: {
            source: "comprasgov-api",
            status: response.status
          }
        };
      }

      if (!response.ok) {
        return genericSessionMonitoringStrategy.poll(input);
      }

      const payload = (await response.json().catch(() => null)) as
        | { events?: Array<{ message?: string; processId?: string; lote?: string; type?: string }> }
        | null;

      const items = Array.isArray(payload?.events) ? payload.events : [];
      const events = items
        .slice(0, input.maxEvents)
        .map((record) => {
          const message = (record.message ?? "").trim();
          if (!message) {
            return null;
          }

          const eventType =
            record.type === "chat" || record.type === "status" || record.type === "notification"
              ? record.type
              : "notification";

          return buildUnifiedEvent({
            source: "api",
            portal: "comprasgov",
            eventType,
            message,
            processId: record.processId || input.item.normalizedProcessId || undefined,
            item: record.lote || input.item.normalizedBatchId || undefined,
            rawData: {
              source: "comprasgov-api"
            }
          });
        })
        .filter((event): event is ReturnType<typeof buildUnifiedEvent> => Boolean(event));

      if (events.length > 0) {
        return {
          events,
          diagnostics: {
            source: "comprasgov-api",
            count: events.length
          }
        };
      }
    } catch {
      // ignore and fallback
    }

    return genericSessionMonitoringStrategy.poll(input);
  }
};

