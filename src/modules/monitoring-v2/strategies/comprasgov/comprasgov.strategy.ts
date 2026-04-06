import type { PortalMonitoringStrategy } from "@/src/modules/monitoring-v2/strategies/base.strategy";
import {
  buildUnifiedEvent,
  normalizeMonitoringText,
  parseDateToIso
} from "@/src/modules/monitoring-v2/models/unified-event.model";
import { genericSessionMonitoringStrategy } from "@/src/modules/monitoring-v2/strategies/generic/generic-session.strategy";

const comprasGovDefaultBaseUrl = "https://cnetmobile.estaleiro.serpro.gov.br";
const defaultCursorWindow = 120;
const maxCursorWindow = 300;

type ComprasGovCursorState = {
  keys: string[];
  updatedAt?: string;
};

type ComprasGovChatRecord = {
  chaveMensagemNaOrigem?: unknown;
  texto?: unknown;
  categoria?: unknown;
  dataHora?: unknown;
  identificadorItem?: unknown;
  identificadorRemetente?: unknown;
  identificadorDestinatario?: unknown;
  tipoRemetente?: unknown;
  chaveCompra?: {
    numero?: unknown;
    ano?: unknown;
  };
  processId?: unknown;
  lote?: unknown;
  type?: unknown;
  message?: unknown;
};

type ParsedChatMessage = {
  key: string;
  message: string;
  eventType: "chat" | "status" | "notification";
  timestamp: string;
  processId?: string;
  item?: string;
  detectedCompany: boolean;
  detectedBy: "cnpj" | "unknown";
  rawData: Record<string, unknown>;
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

function readConfigBoolean(
  config: Record<string, unknown>,
  keys: string[],
  defaultValue: boolean
) {
  for (const key of keys) {
    const value = config[key];
    if (typeof value === "boolean") {
      return value;
    }
    if (typeof value === "string") {
      const normalized = value.trim().toLowerCase();
      if (normalized === "true") {
        return true;
      }
      if (normalized === "false") {
        return false;
      }
    }
  }

  return defaultValue;
}

function readConfigPositiveInt(
  config: Record<string, unknown>,
  keys: string[],
  fallback: number,
  min: number,
  max: number
) {
  for (const key of keys) {
    const value = config[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      const rounded = Math.trunc(value);
      return Math.min(Math.max(rounded, min), max);
    }
    if (typeof value === "string" && value.trim()) {
      const parsed = Number.parseInt(value, 10);
      if (Number.isFinite(parsed)) {
        return Math.min(Math.max(parsed, min), max);
      }
    }
  }

  return fallback;
}

function parseProcessIdFromUrl(sourceUrl: string) {
  try {
    const parsed = new URL(sourceUrl);
    const compra = parsed.searchParams.get("compra")?.trim();
    if (compra) {
      return compra;
    }

    const processo = parsed.searchParams.get("processo")?.trim();
    if (processo) {
      return processo;
    }

    const identificador = parsed.searchParams.get("identificador")?.trim();
    if (identificador) {
      return identificador;
    }

    const pathname = parsed.pathname;
    const matchFromChat = pathname.match(/\/comprasnet-mensagem\/v2\/chat\/([a-z0-9_.-]+)/i);
    if (matchFromChat?.[1]) {
      return matchFromChat[1];
    }

    const matchFromCompras = pathname.match(/\/compras\/([a-z0-9_.-]+)\//i);
    if (matchFromCompras?.[1]) {
      return matchFromCompras[1];
    }
  } catch {
    // ignore parse errors
  }

  return "";
}

function resolveProcessId(input: {
  sourceUrl: string;
  normalizedProcessId?: string | null;
  connectionConfig: Record<string, unknown>;
}) {
  const fromConfig = readConfigString(input.connectionConfig, [
    "processId",
    "compraId",
    "compra",
    "comprasGovProcessId"
  ]);
  if (fromConfig) {
    return fromConfig;
  }

  if (input.normalizedProcessId?.trim()) {
    return input.normalizedProcessId.trim();
  }

  return parseProcessIdFromUrl(input.sourceUrl);
}

function resolveBaseUrl(input: {
  sourceUrl: string;
  connectionConfig: Record<string, unknown>;
}) {
  const fromConfig = readConfigString(input.connectionConfig, [
    "comprasGovBaseUrl",
    "baseUrl",
    "apiBaseUrl"
  ]);
  if (fromConfig) {
    try {
      const parsed = new URL(fromConfig);
      return `${parsed.protocol}//${parsed.host}`;
    } catch {
      return comprasGovDefaultBaseUrl;
    }
  }

  try {
    const parsed = new URL(input.sourceUrl);
    if (parsed.hostname.includes("cnetmobile")) {
      return `${parsed.protocol}//${parsed.host}`;
    }
  } catch {
    // ignore parse errors
  }

  return comprasGovDefaultBaseUrl;
}

function parseCursor(value: string | null | undefined) {
  if (!value?.trim()) {
    return [] as string[];
  }

  try {
    const parsed = JSON.parse(value) as ComprasGovCursorState;
    if (!Array.isArray(parsed.keys)) {
      return [] as string[];
    }

    return parsed.keys
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, maxCursorWindow);
  } catch {
    return [];
  }
}

function serializeCursor(keys: string[]) {
  return JSON.stringify({
    keys: keys.slice(0, maxCursorWindow),
    updatedAt: new Date().toISOString()
  } satisfies ComprasGovCursorState);
}

function parseApiUrl(config: Record<string, unknown>) {
  return readConfigString(config, ["pollUrl", "comprasGovApiUrl"]);
}

function appendSearchParam(url: URL, name: string, value: string) {
  if (value.trim()) {
    url.searchParams.set(name, value.trim());
  }
}

function buildComprasGovChatUrl(input: {
  processId: string;
  page: number;
  size: number;
  connectionConfig: Record<string, unknown>;
  baseUrl: string;
}) {
  const template = parseApiUrl(input.connectionConfig);
  const captchaToken = readConfigString(input.connectionConfig, [
    "captchaToken",
    "comprasGovCaptchaToken",
    "captcha"
  ]);
  const legadoAsp = readConfigString(input.connectionConfig, ["legadoAsp"]) || "false";

  if (template) {
    const urlValue = template
      .replaceAll("{processId}", encodeURIComponent(input.processId))
      .replaceAll("{{processId}}", encodeURIComponent(input.processId))
      .replaceAll("{page}", String(input.page))
      .replaceAll("{{page}}", String(input.page))
      .replaceAll("{size}", String(input.size))
      .replaceAll("{{size}}", String(input.size))
      .replaceAll("{captcha}", encodeURIComponent(captchaToken))
      .replaceAll("{{captcha}}", encodeURIComponent(captchaToken));
    let parsed: URL;
    try {
      parsed = new URL(urlValue);
    } catch {
      parsed = new URL(urlValue, input.baseUrl);
    }
    if (!parsed.searchParams.has("page")) {
      parsed.searchParams.set("page", String(input.page));
    }
    if (!parsed.searchParams.has("size")) {
      parsed.searchParams.set("size", String(input.size));
    }
    if (!parsed.searchParams.has("legadoAsp")) {
      parsed.searchParams.set("legadoAsp", legadoAsp);
    }
    if (captchaToken && !parsed.searchParams.has("captcha")) {
      parsed.searchParams.set("captcha", captchaToken);
    }
    return parsed.toString();
  }

  const url = new URL(
    `/comprasnet-mensagem/v2/chat/${encodeURIComponent(input.processId)}`,
    input.baseUrl
  );
  appendSearchParam(url, "size", String(input.size));
  appendSearchParam(url, "page", String(input.page));
  appendSearchParam(url, "legadoAsp", legadoAsp);
  appendSearchParam(url, "captcha", captchaToken);
  return url.toString();
}

function buildHeaders(config: Record<string, unknown>) {
  const headers: Record<string, string> = {
    Accept: "application/json,text/plain,*/*",
    "x-device-platform":
      readConfigString(config, ["xDevicePlatform", "devicePlatform"]) || "web",
    "x-version-number":
      readConfigString(config, ["xVersionNumber", "versionNumber"]) || "6.0.1"
  };

  const blockedDisabled = readConfigBoolean(config, ["bloqueioDesabilitado"], true);
  if (blockedDisabled) {
    headers["bloqueio-desabilitado"] = "true";
  }

  const referer = readConfigString(config, ["referer"]);
  if (referer) {
    headers.Referer = referer;
  }

  if (typeof config.bearerToken === "string" && config.bearerToken.trim()) {
    headers.Authorization = `Bearer ${config.bearerToken.trim()}`;
  }
  if (typeof config.apiKey === "string" && config.apiKey.trim()) {
    headers["X-API-Key"] = config.apiKey.trim();
  }
  const cookie = readConfigString(config, ["cookie", "cookieJar"]);
  if (cookie) {
    headers.Cookie = cookie;
  }
  return headers;
}

function parsePayloadRecords(payload: unknown): ComprasGovChatRecord[] {
  if (Array.isArray(payload)) {
    return payload.filter(
      (record): record is ComprasGovChatRecord => Boolean(record && typeof record === "object")
    );
  }

  if (payload && typeof payload === "object") {
    const directEvents = (payload as { events?: unknown }).events;
    if (Array.isArray(directEvents)) {
      return directEvents.filter(
        (record): record is ComprasGovChatRecord => Boolean(record && typeof record === "object")
      );
    }
  }

  return [];
}

function onlyDigits(value: string) {
  return value.replace(/\D+/g, "");
}

function toText(value: unknown) {
  if (typeof value === "string") {
    return value.trim();
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return "";
}

function inferEventType(record: ComprasGovChatRecord): "chat" | "status" | "notification" {
  const category = toText(record.categoria).toUpperCase();
  if (["D", "JH", "R"].includes(category)) {
    return "status";
  }

  const text = normalizeMonitoringText(toText(record.texto) || toText(record.message));
  if (
    text.includes("suspensa") ||
    text.includes("retomada") ||
    text.includes("julgamento") ||
    text.includes("habilitacao") ||
    text.includes("fase recursal")
  ) {
    return "status";
  }

  if (text.includes("mensagem")) {
    return "notification";
  }

  return "chat";
}

function buildFallbackProcessId(record: ComprasGovChatRecord) {
  const value = record.chaveCompra;
  if (!value || typeof value !== "object") {
    return "";
  }

  const numero = toText(value.numero);
  const ano = toText(value.ano);
  if (!numero || !ano) {
    return "";
  }

  return `${numero}/${ano}`;
}

function buildRecordKey(record: ComprasGovChatRecord, message: string) {
  const externalId = toText(record.chaveMensagemNaOrigem);
  if (externalId) {
    return externalId;
  }

  const timestamp = toText(record.dataHora);
  return `${timestamp}|${normalizeMonitoringText(message).slice(0, 220)}`;
}

function parseChatMessage(input: {
  record: ComprasGovChatRecord;
  defaultProcessId: string;
  monitoredCnpjDigits: string;
}): ParsedChatMessage | null {
  const message = toText(input.record.texto) || toText(input.record.message);
  if (!message) {
    return null;
  }

  const processId =
    toText(input.record.processId) || input.defaultProcessId || buildFallbackProcessId(input.record);
  const item = toText(input.record.identificadorItem) || toText(input.record.lote);
  const timestamp = parseDateToIso(toText(input.record.dataHora) || undefined);
  const remetente = onlyDigits(toText(input.record.identificadorRemetente));
  const destinatario = onlyDigits(toText(input.record.identificadorDestinatario));
  const key = buildRecordKey(input.record, message);
  const detectedByCnpj = Boolean(
    input.monitoredCnpjDigits &&
      (remetente === input.monitoredCnpjDigits || destinatario === input.monitoredCnpjDigits)
  );

  return {
    key,
    message,
    eventType: inferEventType(input.record),
    timestamp,
    processId: processId || undefined,
    item: item || undefined,
    detectedCompany: detectedByCnpj,
    detectedBy: detectedByCnpj ? "cnpj" : "unknown",
    rawData: input.record as Record<string, unknown>
  };
}

export const comprasGovMonitoringStrategy: PortalMonitoringStrategy = {
  portalId: "comprasgov",
  mode: "hybrid",
  async bootstrapFromUrl(input) {
    const base = await genericSessionMonitoringStrategy.bootstrapFromUrl(input);
    const processId =
      parseProcessIdFromUrl(input.sourceUrl) ||
      readConfigString(input.connectionConfig, [
        "processId",
        "compraId",
        "compra",
        "comprasGovProcessId"
      ]);

    const title =
      processId && processId.length > 0
        ? `Compras.gov - compra ${processId}`
        : base.title || "Compras.gov - item monitorado";

    return {
      ...base,
      normalizedExternalId: processId || base.normalizedExternalId,
      normalizedProcessId: processId || base.normalizedProcessId,
      title,
      metadata: {
        ...(base.metadata ?? {}),
        portal: "comprasgov",
        comprasGovProcessId: processId || undefined
      }
    };
  },
  async poll(input) {
    const processId = resolveProcessId({
      sourceUrl: input.item.sourceUrl,
      normalizedProcessId: input.item.normalizedProcessId,
      connectionConfig: input.connectionConfig
    });
    if (!processId) {
      return genericSessionMonitoringStrategy.poll(input);
    }

    const baseUrl = resolveBaseUrl({
      sourceUrl: input.item.sourceUrl,
      connectionConfig: input.connectionConfig
    });
    const pages = readConfigPositiveInt(
      input.connectionConfig,
      ["pageCount", "pollPages", "comprasGovPages"],
      2,
      1,
      5
    );
    const pageSize = readConfigPositiveInt(
      input.connectionConfig,
      ["pageSize", "pollPageSize", "comprasGovPageSize"],
      20,
      1,
      100
    );
    const cursorWindow = readConfigPositiveInt(
      input.connectionConfig,
      ["cursorWindow", "comprasGovCursorWindow"],
      defaultCursorWindow,
      20,
      maxCursorWindow
    );

    const knownKeys = parseCursor(input.item.lastCursor);
    const knownKeySet = new Set(knownKeys);
    const monitoredCnpjDigits = onlyDigits(input.user.cnpj ?? "");
    const headers = buildHeaders(input.connectionConfig);
    const referer = readConfigString(input.connectionConfig, ["referer"]);
    if (!referer) {
      headers.Referer = `${baseUrl}/comprasnet-web/seguro/fornecedor/acompanhamento-compra?compra=${encodeURIComponent(processId)}`;
    }

    const parsedMessages: ParsedChatMessage[] = [];
    const diagnostics: Record<string, unknown> = {
      source: "comprasgov-chat",
      processId,
      pages,
      pageSize
    };

    for (let page = 0; page < pages; page += 1) {
      const pageUrl = buildComprasGovChatUrl({
        processId,
        page,
        size: pageSize,
        baseUrl,
        connectionConfig: input.connectionConfig
      });

      try {
        const response = await fetch(pageUrl, {
          method: "GET",
          headers,
          cache: "no-store"
        });

        if (response.status === 401 || response.status === 403) {
          return {
            events: [],
            sessionExpired: true,
            diagnostics: {
              ...diagnostics,
              status: response.status,
              page,
              url: pageUrl
            }
          };
        }

        if (response.status === 204) {
          continue;
        }

        if (!response.ok) {
          diagnostics[`status_page_${page}`] = response.status;
          continue;
        }

        const payload = (await response.json().catch(() => null)) as unknown;
        const records = parsePayloadRecords(payload);
        diagnostics[`records_page_${page}`] = records.length;

        for (const record of records) {
          const parsed = parseChatMessage({
            record,
            defaultProcessId: processId,
            monitoredCnpjDigits
          });
          if (!parsed) {
            continue;
          }

          parsedMessages.push(parsed);
        }
      } catch (error) {
        diagnostics[`error_page_${page}`] = error instanceof Error ? error.message : "network_error";
      }
    }

    if (parsedMessages.length === 0) {
      return {
        events: [],
        diagnostics
      };
    }

    const dedupByKey = new Map<string, ParsedChatMessage>();
    for (const message of parsedMessages) {
      if (!dedupByKey.has(message.key)) {
        dedupByKey.set(message.key, message);
      }
    }

    const uniqueMessages = Array.from(dedupByKey.values());
    uniqueMessages.sort((a, b) => {
      const aTime = new Date(a.timestamp).getTime();
      const bTime = new Date(b.timestamp).getTime();
      return bTime - aTime;
    });

    const cursorKeys = uniqueMessages.map((message) => message.key).slice(0, cursorWindow);
    const nextCursor = serializeCursor(cursorKeys);

    const freshMessages = uniqueMessages
      .filter((message) => !knownKeySet.has(message.key))
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
      .slice(0, input.maxEvents);

    if (freshMessages.length === 0) {
      return {
        events: [],
        nextCursor,
        diagnostics: {
          ...diagnostics,
          duplicateWindow: knownKeys.length,
          fetched: uniqueMessages.length
        }
      };
    }

    const events = freshMessages.map((record) =>
      buildUnifiedEvent({
        source: "session",
        portal: "comprasgov",
        eventType: record.eventType,
        message: record.message,
        processId: record.processId || processId,
        item: record.item || input.item.normalizedBatchId || undefined,
        timestamp: record.timestamp,
        detectedCompany: record.detectedCompany,
        detectedBy: record.detectedBy,
        externalEventId: record.key,
        rawData: {
          source: "comprasgov-chat",
          processId: record.processId || processId,
          ...record.rawData
        }
      })
    );

    return {
      events,
      nextCursor,
      diagnostics: {
        ...diagnostics,
        emitted: events.length,
        duplicateWindow: knownKeys.length
      }
    };
  }
};
