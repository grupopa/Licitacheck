import { createHash } from "node:crypto";

import type {
  MonitoringStrategyBootstrapResult,
  MonitoringStrategyPollResult,
  PortalMonitoringStrategy
} from "@/src/modules/monitoring-v2/strategies/base.strategy";
import { buildUnifiedEvent } from "@/src/modules/monitoring-v2/models/unified-event.model";

function firstMatch(value: string, pattern: RegExp) {
  const match = value.match(pattern);
  if (!match) {
    return undefined;
  }
  return (match[1] ?? "").trim() || undefined;
}

function extractIdsFromUrl(sourceUrl: string) {
  const lower = sourceUrl.toLowerCase();
  return {
    processId:
      firstMatch(lower, /processo(?:=|\/)([a-z0-9\-_.]+)/i) ||
      firstMatch(lower, /pregao(?:=|\/)([a-z0-9\-_.]+)/i),
    batchId:
      firstMatch(lower, /lote(?:=|\/)([a-z0-9\-_.]+)/i) ||
      firstMatch(lower, /item(?:=|\/)([a-z0-9\-_.]+)/i)
  };
}

function buildAuthHeaders(config: Record<string, unknown>) {
  const headers: Record<string, string> = {
    Accept: "text/html,application/json;q=0.9,*/*;q=0.8"
  };

  const cookieJar =
    typeof config.cookie === "string"
      ? config.cookie
      : typeof config.cookieJar === "string"
        ? config.cookieJar
        : "";
  if (cookieJar.trim()) {
    headers.Cookie = cookieJar.trim();
  }

  const bearer =
    typeof config.bearerToken === "string"
      ? config.bearerToken
      : typeof config.token === "string"
        ? config.token
        : "";
  if (bearer.trim()) {
    headers.Authorization = `Bearer ${bearer.trim()}`;
  }

  return headers;
}

function textFingerprint(text: string) {
  return createHash("sha256").update(text).digest("hex");
}

export const genericSessionMonitoringStrategy: PortalMonitoringStrategy = {
  portalId: "generic",
  mode: "hybrid",
  async bootstrapFromUrl(input) {
    const extracted = extractIdsFromUrl(input.sourceUrl);

    const result: MonitoringStrategyBootstrapResult = {
      normalizedExternalId: extracted.processId || extracted.batchId,
      normalizedProcessId: extracted.processId,
      normalizedBatchId: extracted.batchId,
      title: input.portal.name,
      description: `Monitoramento iniciado via link em ${input.portal.name}.`,
      metadata: {
        bootstrapAt: new Date().toISOString(),
        sourceHost: (() => {
          try {
            return new URL(input.sourceUrl).hostname;
          } catch {
            return "unknown";
          }
        })()
      }
    };

    return result;
  },
  async poll(input) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), input.timeoutMs);
    const headers = buildAuthHeaders(input.connectionConfig);

    try {
      const response = await fetch(input.item.sourceUrl, {
        method: "GET",
        headers,
        cache: "no-store",
        signal: controller.signal
      });

      if (response.status === 401 || response.status === 403) {
        return {
          events: [],
          diagnostics: {
            status: response.status,
            source: "http-auth"
          },
          sessionExpired: true
        };
      }

      if (!response.ok) {
        return {
          events: [],
          diagnostics: {
            status: response.status,
            source: "http-non-success"
          }
        };
      }

      const body = await response.text();
      const normalized = body.replace(/\s+/g, " ").trim();
      const nextFingerprint = textFingerprint(normalized);

      if (input.item.fingerprint && nextFingerprint === input.item.fingerprint) {
        return {
          events: [],
          nextFingerprint,
          diagnostics: {
            unchanged: true
          }
        };
      }

      const message = "Mudanca detectada na pagina monitorada do portal.";
      const event = buildUnifiedEvent({
        source: "session",
        portal: input.portal.id,
        eventType: "status",
        message,
        processId: input.item.normalizedProcessId ?? undefined,
        item: input.item.normalizedBatchId ?? undefined,
        rawData: {
          sourceUrl: input.item.sourceUrl,
          fingerprint: nextFingerprint
        }
      });

      return {
        events: [event],
        nextFingerprint,
        diagnostics: {
          unchanged: false,
          bytes: body.length
        }
      };
    } catch (error) {
      return {
        events: [],
        diagnostics: {
          source: "network-error",
          error: error instanceof Error ? error.message : "unknown"
        }
      };
    } finally {
      clearTimeout(timeout);
    }
  }
};

