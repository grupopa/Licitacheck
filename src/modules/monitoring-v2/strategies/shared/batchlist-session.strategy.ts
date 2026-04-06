import { createHash } from "node:crypto";

import {
  buildUnifiedEvent,
  criticalKeywordList,
  normalizeMonitoringText
} from "@/src/modules/monitoring-v2/models/unified-event.model";
import type {
  MonitoringStrategyPollResult,
  PortalMonitoringStrategy
} from "@/src/modules/monitoring-v2/strategies/base.strategy";
import { genericSessionMonitoringStrategy } from "@/src/modules/monitoring-v2/strategies/generic/generic-session.strategy";

type BatchListPollInput = Parameters<PortalMonitoringStrategy["poll"]>[0];

type BatchListPortalOptions = {
  portalId: string;
  defaultOrigin: string;
  diagnosticsSource: string;
};

type BatchListAction =
  | {
      route: "GetProcessMessageView";
      param1: string;
    }
  | {
      route: "GetBatchMessageView";
      param1: string;
      param2: string;
    };

type BatchListSummaryRow = {
  label: string;
  unreadCount: number;
  lastMsgTimeRaw?: string;
  lastMsgEpoch?: number;
  action?: BatchListAction;
};

type BatchListDetailMessage = {
  scope: "batch" | "process";
  timestampRaw: string;
  timestampIso: string;
  timestampEpoch: number;
  author?: string;
  message: string;
};

function readConfigString(config: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = config[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }
  return "";
}

function readCookie(config: Record<string, unknown>) {
  return readConfigString(config, ["cookie", "cookieJar"]);
}

function readCaptchaToken(config: Record<string, unknown>) {
  return readConfigString(config, ["captchaToken", "token", "recaptchaToken"]);
}

function extractProcessTokenFromSourceUrl(sourceUrl: string) {
  try {
    const parsed = new URL(sourceUrl);
    return parsed.searchParams.get("param1")?.trim() || "";
  } catch {
    return "";
  }
}

function resolveBatchListOrigin(input: {
  sourceUrl: string;
  config: Record<string, unknown>;
  defaultOrigin: string;
}) {
  const fromConfig = readConfigString(input.config, ["baseUrl", "portalBaseUrl"]);
  if (fromConfig) {
    try {
      return new URL(fromConfig).origin;
    } catch {
      // fallback to source URL/default
    }
  }

  try {
    return new URL(input.sourceUrl).origin;
  } catch {
    return input.defaultOrigin;
  }
}

function buildHeaders(config: Record<string, unknown>, referer: string) {
  const headers: Record<string, string> = {
    Accept: "*/*",
    "Content-Type": "application/json;charset=utf-8",
    "X-Requested-With": "XMLHttpRequest",
    Origin: (() => {
      try {
        return new URL(referer).origin;
      } catch {
        return "";
      }
    })(),
    Referer: referer
  };

  const cookie = readCookie(config);
  if (cookie) {
    headers.Cookie = cookie;
  }

  const bearer = readConfigString(config, ["bearerToken", "tokenBearer"]);
  if (bearer) {
    headers.Authorization = `Bearer ${bearer}`;
  }

  if (!headers.Origin) {
    delete headers.Origin;
  }

  return headers;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      cache: "no-store"
    });
  } finally {
    clearTimeout(timeout);
  }
}

function decodeHtmlEntities(value: string) {
  const namedEntities: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: "\"",
    apos: "'",
    nbsp: " "
  };

  return value
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      if (!Number.isFinite(code)) {
        return _;
      }
      return String.fromCodePoint(code);
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      if (!Number.isFinite(code)) {
        return _;
      }
      return String.fromCodePoint(code);
    })
    .replace(/&([a-z]+);/gi, (_, name: string) => namedEntities[name.toLowerCase()] ?? _);
}

function stripHtml(value: string) {
  return decodeHtmlEntities(value)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseDateTimePtBrToEpoch(value: string) {
  const normalized = value.trim();
  const match = normalized.match(
    /^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})(?::(\d{2}))?(?:\s*([+-]\d{2}:\d{2}))?$/
  );
  if (!match) {
    return undefined;
  }

  const [, dd, mm, yyyy, hh, min, ssRaw, offsetRaw] = match;
  const seconds = ssRaw ?? "00";
  const offset = offsetRaw ?? "-03:00";
  const iso = `${yyyy}-${mm}-${dd}T${hh}:${min}:${seconds}${offset}`;
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) {
    return undefined;
  }
  return parsed;
}

function parseDateTimePtBrToIso(value: string) {
  const epoch = parseDateTimePtBrToEpoch(value);
  if (typeof epoch !== "number") {
    return undefined;
  }
  return new Date(epoch).toISOString();
}

function parseSummaryAction(onclick: string): BatchListAction | undefined {
  const routeMatch = onclick.match(/'(GetProcessMessageView|GetBatchMessageView)'/i);
  if (!routeMatch) {
    return undefined;
  }

  const route = routeMatch[1] as BatchListAction["route"];
  const tokens = Array.from(onclick.matchAll(/\['([^']+)'\]/g)).map((match) =>
    decodeHtmlEntities(match[1] ?? "").trim()
  );

  if (route === "GetProcessMessageView") {
    if (!tokens[0]) {
      return undefined;
    }
    return {
      route,
      param1: tokens[0]
    };
  }

  if (!tokens[0] || !tokens[1]) {
    return undefined;
  }

  return {
    route,
    param1: tokens[0],
    param2: tokens[1]
  };
}

function parseSummaryRows(html: string) {
  const rows: BatchListSummaryRow[] = [];
  const rowMatches = html.match(/<tr[\s\S]*?<\/tr>/gi) ?? [];

  for (const rawRow of rowMatches) {
    const tdMatches = Array.from(rawRow.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi));
    if (tdMatches.length < 2) {
      continue;
    }

    const label = stripHtml(tdMatches[0]?.[1] ?? "");
    if (!label) {
      continue;
    }

    const buttonText = stripHtml(tdMatches[1]?.[1] ?? "");
    const unreadMatch = buttonText.match(/(\d+)/);
    if (!unreadMatch) {
      continue;
    }
    const unreadCount = Number.parseInt(unreadMatch[1], 10);
    if (!Number.isFinite(unreadCount)) {
      continue;
    }

    const lastMsgTimeRawMatch = rawRow.match(
      /name=["']item\.LastMsgTime["'][^>]*value=["']([^"']+)["']/i
    );
    const lastMsgTimeRaw = lastMsgTimeRawMatch?.[1]?.trim() || undefined;
    const lastMsgEpoch =
      lastMsgTimeRaw && parseDateTimePtBrToEpoch(lastMsgTimeRaw)
        ? parseDateTimePtBrToEpoch(lastMsgTimeRaw)
        : undefined;

    const onClickMatch = rawRow.match(/onclick="([^"]+)"/i);
    const action = onClickMatch ? parseSummaryAction(onClickMatch[1]) : undefined;

    rows.push({
      label,
      unreadCount,
      lastMsgTimeRaw,
      lastMsgEpoch,
      action
    });
  }

  return rows;
}

function parseMessagesFromTbody(input: {
  html: string;
  tbodyId: "MsgBatch" | "MsgProcess";
}) {
  const sectionMatch = input.html.match(
    new RegExp(`<tbody[^>]*id=["']${input.tbodyId}["'][^>]*>([\\s\\S]*?)</tbody>`, "i")
  );
  if (!sectionMatch) {
    return [] as BatchListDetailMessage[];
  }

  const rows = sectionMatch[1]?.match(/<tr[\s\S]*?<\/tr>/gi) ?? [];
  const result: BatchListDetailMessage[] = [];

  for (const row of rows) {
    const columns = Array.from(row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)).map((column) =>
      stripHtml(column[1] ?? "")
    );

    if (input.tbodyId === "MsgBatch") {
      if (columns.length < 3) {
        continue;
      }
      const timestampRaw = columns[0];
      const author = columns[1];
      const message = columns[2];
      const timestampIso = parseDateTimePtBrToIso(timestampRaw);
      const timestampEpoch = parseDateTimePtBrToEpoch(timestampRaw);
      if (!message || !timestampIso || typeof timestampEpoch !== "number") {
        continue;
      }
      result.push({
        scope: "batch",
        timestampRaw,
        timestampIso,
        timestampEpoch,
        author: author || undefined,
        message
      });
      continue;
    }

    if (columns.length < 2) {
      continue;
    }
    const timestampRaw = columns[0];
    const message = columns[1];
    const timestampIso = parseDateTimePtBrToIso(timestampRaw);
    const timestampEpoch = parseDateTimePtBrToEpoch(timestampRaw);
    if (!message || !timestampIso || typeof timestampEpoch !== "number") {
      continue;
    }
    result.push({
      scope: "process",
      timestampRaw,
      timestampIso,
      timestampEpoch,
      message
    });
  }

  return result;
}

function parseUnreadCount(text: string) {
  const match = text.trim().match(/^-?\d+$/);
  if (!match) {
    return undefined;
  }
  const value = Number.parseInt(match[0], 10);
  if (!Number.isFinite(value)) {
    return undefined;
  }
  return Math.max(0, value);
}

function looksLikeSessionExpired(response: Response, text: string) {
  if (response.status === 401 || response.status === 403) {
    return true;
  }

  const responseUrl = response.url.toLowerCase();
  const body = text.toLowerCase();

  return (
    responseUrl.includes("/home/login") ||
    responseUrl.includes("acesso-nao-autorizado") ||
    body.includes("acesso nao autorizado") ||
    body.includes("acesso não autorizado") ||
    body.includes("efetuar login")
  );
}

function computeSeverityFromMessage(message: string) {
  const normalized = normalizeMonitoringText(message);
  const isCritical = criticalKeywordList.some((keyword) =>
    normalized.includes(normalizeMonitoringText(keyword))
  );
  return isCritical ? "high" : "medium";
}

function eventExternalId(input: {
  portalId: string;
  processToken: string;
  label: string;
  message: string;
  timestamp: string;
}) {
  return createHash("sha256")
    .update(
      `${input.portalId}|${input.processToken}|${input.label}|${normalizeMonitoringText(input.message)}|${input.timestamp}`
    )
    .digest("hex");
}

async function readSummary(input: {
  origin: string;
  processToken: string;
  headers: Record<string, string>;
  timeoutMs: number;
  lastCursor?: string | null;
}) {
  const unreadResponse = await fetchWithTimeout(
    `${input.origin}/BatchList/GetAllUnreadMessages?param1=${encodeURIComponent(input.processToken)}`,
    {
      method: "POST",
      headers: input.headers
    },
    input.timeoutMs
  );

  const unreadText = await unreadResponse.text();
  if (looksLikeSessionExpired(unreadResponse, unreadText)) {
    return {
      sessionExpired: true,
      unreadCount: 0,
      rows: [] as BatchListSummaryRow[],
      nextCursor: input.lastCursor ?? undefined,
      diagnostics: {
        step: "GetAllUnreadMessages",
        status: unreadResponse.status
      }
    };
  }

  const unreadCount = parseUnreadCount(unreadText) ?? 0;

  const cursorParam = input.lastCursor?.trim() ?? "";
  const summaryResponse = await fetchWithTimeout(
    `${input.origin}/BatchList/GetMsgCountDetailedView?param1=${encodeURIComponent(input.processToken)}&param2=${encodeURIComponent(cursorParam)}`,
    {
      method: "POST",
      headers: input.headers
    },
    input.timeoutMs
  );

  const summaryText = await summaryResponse.text();
  if (looksLikeSessionExpired(summaryResponse, summaryText)) {
    return {
      sessionExpired: true,
      unreadCount,
      rows: [] as BatchListSummaryRow[],
      nextCursor: input.lastCursor ?? undefined,
      diagnostics: {
        step: "GetMsgCountDetailedView",
        status: summaryResponse.status
      }
    };
  }

  type MsgCountPayload = {
    html?: string;
  };

  let parsed: MsgCountPayload | null = null;
  try {
    parsed = JSON.parse(summaryText) as MsgCountPayload;
  } catch {
    parsed = null;
  }

  const html = typeof parsed?.html === "string" ? parsed.html : "";
  const rows = html ? parseSummaryRows(html) : [];
  const mostRecent = rows
    .filter((row) => typeof row.lastMsgEpoch === "number" && row.lastMsgTimeRaw)
    .sort((a, b) => (b.lastMsgEpoch ?? 0) - (a.lastMsgEpoch ?? 0))[0];
  const nextCursor = mostRecent?.lastMsgTimeRaw || input.lastCursor || undefined;

  return {
    sessionExpired: false,
    unreadCount,
    rows,
    nextCursor,
    diagnostics: {
      step: "summary",
      rows: rows.length,
      unreadCount
    }
  };
}

async function fetchDetailMessages(input: {
  origin: string;
  action: BatchListAction;
  captchaToken: string;
  headers: Record<string, string>;
  timeoutMs: number;
}) {
  const detailUrl =
    input.action.route === "GetBatchMessageView"
      ? `${input.origin}/BatchList/GetBatchMessageView?param1=${encodeURIComponent(input.action.param1)}&param2=${encodeURIComponent(input.action.param2)}&token=${encodeURIComponent(input.captchaToken)}`
      : `${input.origin}/BatchList/GetProcessMessageView?param1=${encodeURIComponent(input.action.param1)}&token=${encodeURIComponent(input.captchaToken)}`;

  const detailResponse = await fetchWithTimeout(
    detailUrl,
    {
      method: "GET",
      headers: {
        ...input.headers,
        "Content-Type": "text/plain;charset=UTF-8"
      }
    },
    input.timeoutMs
  );
  const detailText = await detailResponse.text();
  if (looksLikeSessionExpired(detailResponse, detailText)) {
    return {
      sessionExpired: true,
      messages: [] as BatchListDetailMessage[],
      diagnostics: {
        step: input.action.route,
        status: detailResponse.status
      }
    };
  }

  type DetailPayload = {
    html?: string;
  };
  let payload: DetailPayload | null = null;
  try {
    payload = JSON.parse(detailText) as DetailPayload;
  } catch {
    payload = null;
  }
  const html = typeof payload?.html === "string" ? payload.html : "";
  if (!html) {
    return {
      sessionExpired: false,
      messages: [] as BatchListDetailMessage[],
      diagnostics: {
        step: input.action.route,
        parsed: false
      }
    };
  }

  const batchMessages = parseMessagesFromTbody({
    html,
    tbodyId: "MsgBatch"
  });
  const processMessages = parseMessagesFromTbody({
    html,
    tbodyId: "MsgProcess"
  });

  const messages = [...batchMessages, ...processMessages].sort(
    (a, b) => b.timestampEpoch - a.timestampEpoch
  );

  return {
    sessionExpired: false,
    messages,
    diagnostics: {
      step: input.action.route,
      parsed: true,
      messages: messages.length
    }
  };
}

export async function pollBatchListSessionPortal(
  input: BatchListPollInput,
  options: BatchListPortalOptions
): Promise<MonitoringStrategyPollResult> {
  const processToken =
    readConfigString(input.connectionConfig, ["processId", "param1"]) ||
    extractProcessTokenFromSourceUrl(input.item.sourceUrl);
  if (!processToken) {
    return genericSessionMonitoringStrategy.poll(input);
  }

  const origin = resolveBatchListOrigin({
    sourceUrl: input.item.sourceUrl,
    config: input.connectionConfig,
    defaultOrigin: options.defaultOrigin
  });

  const referer = `${origin}/BatchList?param1=${encodeURIComponent(processToken)}&param2=7`;
  const headers = buildHeaders(input.connectionConfig, referer);
  const timeoutMs = Math.max(8_000, Math.min(input.timeoutMs, 25_000));
  const diagnostics: Record<string, unknown> = {
    source: options.diagnosticsSource,
    origin
  };

  try {
    // Keeps the portal session warm before polling.
    const keepAliveResponse = await fetchWithTimeout(
      `${origin}/Home/ProcessUserSession`,
      {
        method: "POST",
        headers
      },
      timeoutMs
    );
    const keepAliveText = await keepAliveResponse.text();
    if (looksLikeSessionExpired(keepAliveResponse, keepAliveText)) {
      return {
        events: [],
        sessionExpired: true,
        diagnostics: {
          ...diagnostics,
          step: "ProcessUserSession",
          status: keepAliveResponse.status
        }
      };
    }

    const summary = await readSummary({
      origin,
      processToken,
      headers,
      timeoutMs,
      lastCursor: input.item.lastCursor
    });
    if (summary.sessionExpired) {
      return {
        events: [],
        sessionExpired: true,
        diagnostics: {
          ...diagnostics,
          ...(summary.diagnostics ?? {})
        }
      };
    }

    diagnostics.unreadCount = summary.unreadCount;
    diagnostics.rows = summary.rows.length;

    const cursorEpoch =
      input.item.lastCursor && parseDateTimePtBrToEpoch(input.item.lastCursor)
        ? parseDateTimePtBrToEpoch(input.item.lastCursor)
        : undefined;

    const captchaToken = readCaptchaToken(input.connectionConfig);
    const events: ReturnType<typeof buildUnifiedEvent>[] = [];

    if (captchaToken) {
      const rowsWithUnread = summary.rows.filter(
        (row) => row.unreadCount > 0 && row.action
      );
      for (const row of rowsWithUnread) {
        if (!row.action || events.length >= input.maxEvents) {
          break;
        }

        const detail = await fetchDetailMessages({
          origin,
          action: row.action,
          captchaToken,
          headers,
          timeoutMs
        });
        if (detail.sessionExpired) {
          return {
            events: [],
            sessionExpired: true,
            diagnostics: {
              ...diagnostics,
              ...(detail.diagnostics ?? {})
            }
          };
        }

        const freshMessages = detail.messages.filter((message) => {
          if (typeof cursorEpoch !== "number") {
            return true;
          }
          return message.timestampEpoch > cursorEpoch;
        });

        for (const message of freshMessages) {
          if (events.length >= input.maxEvents) {
            break;
          }

          const composedMessage = message.author
            ? `${message.author}: ${message.message}`
            : message.message;
          const scopeLabel = message.scope === "batch" ? "Lote" : "Processo";
          const itemLabel =
            message.scope === "batch" ? row.label.replace(/\s+/g, " ").trim() : undefined;

          events.push(
            buildUnifiedEvent({
              source: "session",
              portal: options.portalId,
              eventType: "chat",
              title: `${scopeLabel} ${row.label}`,
              message: composedMessage,
              severity: computeSeverityFromMessage(composedMessage),
              processId: input.item.normalizedProcessId ?? undefined,
              item: itemLabel || input.item.normalizedBatchId || undefined,
              externalEventId: eventExternalId({
                portalId: options.portalId,
                processToken,
                label: row.label,
                message: composedMessage,
                timestamp: message.timestampRaw
              }),
              timestamp: message.timestampIso,
              rawData: {
                source: options.diagnosticsSource,
                rowLabel: row.label,
                scope: message.scope,
                unreadCount: row.unreadCount
              }
            })
          );
        }
      }
    }

    if (events.length === 0) {
      const summaries = summary.rows
        .filter((row) => row.unreadCount > 0)
        .sort((a, b) => (b.lastMsgEpoch ?? 0) - (a.lastMsgEpoch ?? 0));

      for (const row of summaries) {
        if (events.length >= input.maxEvents) {
          break;
        }
        const timestamp =
          (row.lastMsgTimeRaw && parseDateTimePtBrToIso(row.lastMsgTimeRaw)) ||
          new Date().toISOString();
        const message = `${row.label}: ${row.unreadCount} mensagem(ns) não lida(s).`;
        events.push(
          buildUnifiedEvent({
            source: "session",
            portal: options.portalId,
            eventType: "status",
            title: "Mensagens pendentes no portal",
            message,
            severity: row.unreadCount >= 5 ? "high" : "medium",
            processId: input.item.normalizedProcessId ?? undefined,
            item: row.label || input.item.normalizedBatchId || undefined,
            externalEventId: eventExternalId({
              portalId: options.portalId,
              processToken,
              label: row.label,
              message,
              timestamp: row.lastMsgTimeRaw ?? timestamp
            }),
            timestamp,
            rawData: {
              source: options.diagnosticsSource,
              rowLabel: row.label,
              unreadCount: row.unreadCount
            }
          })
        );
      }
    }

    return {
      events,
      nextCursor: summary.nextCursor ?? input.item.lastCursor ?? undefined,
      diagnostics
    };
  } catch (error) {
    return {
      events: [],
      diagnostics: {
        ...diagnostics,
        source: options.diagnosticsSource,
        error: error instanceof Error ? error.message : "unknown"
      }
    };
  }
}
