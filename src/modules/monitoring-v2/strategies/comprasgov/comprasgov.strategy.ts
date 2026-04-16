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
const defaultRequestTimeoutMs = 15_000;
const minRequestTimeoutMs = 3_000;
const maxRequestTimeoutMs = 60_000;
const defaultChatPages = 1;
const defaultChatPageSize = 20;
const defaultParticipationPages = 1;
const defaultParticipationPageSize = 20;

type ComprasGovCursorState = {
  keys: string[];
  updatedAt?: string;
};

type ComprasGovChatRecord = {
  chaveMensagemNaOrigem?: unknown;
  id?: unknown;
  texto?: unknown;
  mensagem?: unknown;
  conteudo?: unknown;
  categoria?: unknown;
  dataHora?: unknown;
  dataMensagem?: unknown;
  dataHoraMensagem?: unknown;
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

type ComprasGovParticipacaoRecord = {
  compra?: {
    numeroUasg?: unknown;
    modalidade?: unknown;
    numero?: unknown;
    ano?: unknown;
    chaveCompraPncp?: unknown;
    nomeUasg?: unknown;
    nomeOrgao?: unknown;
    objetoCompra?: unknown;
    situacaoCompraFaseExterna?: unknown;
    faseCompraFaseExterna?: unknown;
    homologada?: unknown;
    possuiAvisoDeEvento?: unknown;
    possuiInformativo?: unknown;
  };
  possuiDiligenciaEmAndamento?: unknown;
  situacaoUltimaNegociacao?: unknown;
  situacaoUltimaSolicitacaoAnexos?: unknown;
};

type DiscoveredProcess = {
  processId: string;
  title?: string;
  sourceUrl: string;
  source: Record<string, unknown>;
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

export type ComprasGovParticipatingProcessSnapshot = {
  processId: string;
  sourceUrl: string;
  pregao: string;
  orgao: string;
  objeto: string;
  situacao: string;
  possuiAvisoDeEvento: boolean;
  possuiInformativo: boolean;
  possuiDiligenciaEmAndamento: boolean;
  rawData: Record<string, unknown>;
};

function isSessionOrCaptchaFailureStatus(status: number) {
  return status === 400 || status === 401 || status === 403 || status === 412;
}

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

function readCaptchaToken(config: Record<string, unknown>) {
  return readConfigString(config, [
    "captchaToken",
    "comprasGovCaptchaToken",
    "captcha"
  ]);
}

function hasSessionCredential(config: Record<string, unknown>) {
  if (readCaptchaToken(config)) {
    return true;
  }
  if (readConfigString(config, ["cookie", "cookieJar"])) {
    return true;
  }
  if (readConfigString(config, ["bearerToken"])) {
    return true;
  }
  return false;
}

function readRequestTimeoutMs(config: Record<string, unknown>) {
  return readConfigPositiveInt(
    config,
    ["requestTimeoutMs", "comprasGovRequestTimeoutMs"],
    defaultRequestTimeoutMs,
    minRequestTimeoutMs,
    maxRequestTimeoutMs
  );
}

function parsePositiveHeaderValue(value: string | null) {
  if (!value) {
    return 0;
  }
  const parsed = Number.parseInt(value.trim(), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return 0;
  }
  return parsed;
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
      signal: controller.signal
    });
  } finally {
    clearTimeout(timeout);
  }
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
  const captchaToken = readCaptchaToken(input.connectionConfig);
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

function parseParticipationsApiUrl(config: Record<string, unknown>) {
  return readConfigString(config, [
    "participationsUrl",
    "comprasGovParticipationsUrl",
    "comprasGovParticipationApiUrl"
  ]);
}

function buildComprasGovParticipationsUrl(input: {
  page: number;
  size: number;
  filter: string;
  connectionConfig: Record<string, unknown>;
  baseUrl: string;
}) {
  const template = parseParticipationsApiUrl(input.connectionConfig);
  const captchaToken = readCaptchaToken(input.connectionConfig);

  if (template) {
    const urlValue = template
      .replaceAll("{page}", String(input.page))
      .replaceAll("{{page}}", String(input.page))
      .replaceAll("{size}", String(input.size))
      .replaceAll("{{size}}", String(input.size))
      .replaceAll("{filter}", encodeURIComponent(input.filter))
      .replaceAll("{{filter}}", encodeURIComponent(input.filter))
      .replaceAll("{captcha}", encodeURIComponent(captchaToken))
      .replaceAll("{{captcha}}", encodeURIComponent(captchaToken));
    let parsed: URL;
    try {
      parsed = new URL(urlValue);
    } catch {
      parsed = new URL(urlValue, input.baseUrl);
    }
    if (!parsed.searchParams.has("pagina")) {
      parsed.searchParams.set("pagina", String(input.page));
    }
    if (!parsed.searchParams.has("tamanhoPagina")) {
      parsed.searchParams.set("tamanhoPagina", String(input.size));
    }
    if (!parsed.searchParams.has("filtro")) {
      parsed.searchParams.set("filtro", input.filter);
    }
    if (captchaToken && !parsed.searchParams.has("captcha")) {
      parsed.searchParams.set("captcha", captchaToken);
    }
    return parsed.toString();
  }

  const url = new URL("/comprasnet-fase-externa/v1/compras/participacoes", input.baseUrl);
  appendSearchParam(url, "tamanhoPagina", String(input.size));
  appendSearchParam(url, "pagina", String(input.page));
  appendSearchParam(url, "filtro", input.filter);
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
  const filterRecords = (candidate: unknown) => {
    if (!Array.isArray(candidate)) {
      return [] as ComprasGovChatRecord[];
    }
    return candidate.filter(
      (record): record is ComprasGovChatRecord => Boolean(record && typeof record === "object")
    );
  };

  if (Array.isArray(payload)) {
    return filterRecords(payload);
  }

  if (payload && typeof payload === "object") {
    const container = payload as {
      events?: unknown;
      resultado?: unknown;
      items?: unknown;
      data?: unknown;
      content?: unknown;
      mensagens?: unknown;
    };
    const candidates = [
      container.events,
      container.resultado,
      container.items,
      container.data,
      container.content,
      container.mensagens
    ];
    for (const candidate of candidates) {
      const records = filterRecords(candidate);
      if (records.length > 0) {
        return records;
      }
    }
  }

  return [];
}

function parseParticipationsPayload(payload: unknown): ComprasGovParticipacaoRecord[] {
  if (Array.isArray(payload)) {
    return payload.filter(
      (record): record is ComprasGovParticipacaoRecord =>
        Boolean(record && typeof record === "object")
    );
  }

  if (payload && typeof payload === "object") {
    const container =
      (payload as { resultado?: unknown }).resultado ??
      (payload as { items?: unknown }).items ??
      (payload as { data?: unknown }).data;
    if (Array.isArray(container)) {
      return container.filter(
        (record): record is ComprasGovParticipacaoRecord =>
          Boolean(record && typeof record === "object")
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

function toBoolean(value: unknown) {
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
  return false;
}

function normalizeNumericChunk(value: unknown, size: number) {
  const digits = toText(value).replace(/\D+/g, "");
  if (!digits) {
    return "";
  }
  return digits.padStart(size, "0");
}

function buildProcessIdFromParticipation(record: ComprasGovParticipacaoRecord) {
  const compra = record.compra;
  if (!compra || typeof compra !== "object") {
    return "";
  }

  const uasg = normalizeNumericChunk(compra.numeroUasg, 6);
  const modalidade = normalizeNumericChunk(compra.modalidade, 2);
  const numero = normalizeNumericChunk(compra.numero, 5);
  const ano = normalizeNumericChunk(compra.ano, 4);
  if (!uasg || !modalidade || !numero || !ano) {
    return "";
  }

  return `${uasg}${modalidade}${numero}${ano}`;
}

function readParticipationTitle(record: ComprasGovParticipacaoRecord) {
  const compra = record.compra;
  if (!compra || typeof compra !== "object") {
    return "";
  }

  const numero = toText(compra.numero);
  const ano = toText(compra.ano);
  const uasg = toText(compra.nomeUasg) || toText(compra.nomeOrgao);
  const objeto = toText(compra.objetoCompra);

  const parts = [
    numero && ano ? `Pregão ${numero}/${ano}` : "",
    uasg ? `- ${uasg}` : "",
    objeto ? `- ${objeto}` : ""
  ].filter(Boolean);

  return parts.join(" ").trim();
}

function readParticipationSourceUrl(input: {
  baseUrl: string;
  processId: string;
}) {
  const url = new URL("/comprasnet-web/seguro/fornecedor/acompanhamento-compra", input.baseUrl);
  appendSearchParam(url, "compra", input.processId);
  return url.toString();
}

function shouldIncludeParticipation(
  record: ComprasGovParticipacaoRecord,
  includeHomologada: boolean
) {
  const compra = record.compra;
  if (!compra || typeof compra !== "object") {
    return false;
  }

  if (!includeHomologada && toBoolean(compra.homologada)) {
    return false;
  }

  return true;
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

function buildRecordKey(record: ComprasGovChatRecord, message: string, processId: string) {
  const externalId = toText(record.chaveMensagemNaOrigem) || toText(record.id);
  if (externalId) {
    return externalId;
  }

  const timestamp =
    toText(record.dataHora) || toText(record.dataHoraMensagem) || toText(record.dataMensagem);
  return `${processId}|${timestamp}|${normalizeMonitoringText(message).slice(0, 220)}`;
}

function parseChatMessage(input: {
  record: ComprasGovChatRecord;
  defaultProcessId: string;
  monitoredCnpjDigits: string;
}): ParsedChatMessage | null {
  const message =
    toText(input.record.texto) ||
    toText(input.record.message) ||
    toText(input.record.mensagem) ||
    toText(input.record.conteudo);
  if (!message) {
    return null;
  }

  const processId =
    toText(input.record.processId) || input.defaultProcessId || buildFallbackProcessId(input.record);
  const item = toText(input.record.identificadorItem) || toText(input.record.lote);
  const rawTimestamp =
    toText(input.record.dataHora) ||
    toText(input.record.dataHoraMensagem) ||
    toText(input.record.dataMensagem);
  const timestamp = parseDateToIso(rawTimestamp || undefined);
  const remetente = onlyDigits(toText(input.record.identificadorRemetente));
  const destinatario = onlyDigits(toText(input.record.identificadorDestinatario));
  const key = buildRecordKey(input.record, message, processId || "unknown");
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

async function collectChatMessagesForProcess(input: {
  processId: string;
  baseUrl: string;
  pages: number;
  pageSize: number;
  connectionConfig: Record<string, unknown>;
  monitoredCnpjDigits: string;
  headers: Record<string, string>;
  requestTimeoutMs: number;
}) {
  const parsedMessages: ParsedChatMessage[] = [];
  const diagnostics: Record<string, unknown> = {
    processId: input.processId,
    pages: input.pages,
    pageSize: input.pageSize
  };

  for (let page = 0; page < input.pages; page += 1) {
    const pageUrl = buildComprasGovChatUrl({
      processId: input.processId,
      page,
      size: input.pageSize,
      baseUrl: input.baseUrl,
      connectionConfig: input.connectionConfig
    });

    try {
      const response = await fetchWithTimeout(pageUrl, {
        method: "GET",
        headers: input.headers,
        cache: "no-store"
      }, input.requestTimeoutMs);

      if (isSessionOrCaptchaFailureStatus(response.status)) {
        // Captcha token from Compras.gov may expire after first page.
        // Keep data already collected and only mark sessão expirada if page 0 also failed.
        if (page > 0 && parsedMessages.length > 0) {
          diagnostics[`captcha_or_session_failure_page_${page}`] = response.status;
          break;
        }

        return {
          messages: [],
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
        if (page > 0 && parsedMessages.length > 0) {
          break;
        }
        continue;
      }

      const payload = (await response.json().catch(() => null)) as unknown;
      const records = parsePayloadRecords(payload);
      diagnostics[`records_page_${page}`] = records.length;

      for (const record of records) {
        const parsed = parseChatMessage({
          record,
          defaultProcessId: input.processId,
          monitoredCnpjDigits: input.monitoredCnpjDigits
        });
        if (!parsed) {
          continue;
        }

        parsedMessages.push(parsed);
      }

      const pagesCount = parsePositiveHeaderValue(response.headers.get("pages-count"));
      if ((pagesCount > 0 && page + 1 >= pagesCount) || records.length < input.pageSize) {
        break;
      }
    } catch (error) {
      diagnostics[`error_page_${page}`] =
        error instanceof Error ? error.message : "network_error";
    }
  }

  return {
    messages: parsedMessages,
    sessionExpired: false,
    diagnostics
  };
}

async function discoverParticipatingProcesses(input: {
  baseUrl: string;
  connectionConfig: Record<string, unknown>;
  headers: Record<string, string>;
  requestTimeoutMs: number;
}) {
  const pages = readConfigPositiveInt(
    input.connectionConfig,
    ["participationPages", "comprasGovParticipationPages"],
    defaultParticipationPages,
    1,
    20
  );
  const pageSize = readConfigPositiveInt(
    input.connectionConfig,
    ["participationPageSize", "comprasGovParticipationPageSize"],
    defaultParticipationPageSize,
    1,
    100
  );
  const filter = readConfigString(input.connectionConfig, [
    "participationFilter",
    "comprasGovParticipationFilter"
  ]) || "2";
  const includeHomologada = readConfigBoolean(
    input.connectionConfig,
    ["includeHomologada", "comprasGovIncludeHomologada"],
    false
  );

  const discovered = new Map<string, DiscoveredProcess>();
  const diagnostics: Record<string, unknown> = {
    source: "comprasgov-participacoes",
    pages,
    pageSize,
    filter
  };

  for (let page = 0; page < pages; page += 1) {
    const pageUrl = buildComprasGovParticipationsUrl({
      page,
      size: pageSize,
      filter,
      baseUrl: input.baseUrl,
      connectionConfig: input.connectionConfig
    });

    try {
      const response = await fetchWithTimeout(pageUrl, {
        method: "GET",
        headers: input.headers,
        cache: "no-store"
      }, input.requestTimeoutMs);

      if (isSessionOrCaptchaFailureStatus(response.status)) {
        // Keep discovered process list when failure happens only after page 0.
        if (page > 0 && discovered.size > 0) {
          diagnostics[`captcha_or_session_failure_page_${page}`] = response.status;
          break;
        }

        return {
          processes: [] as DiscoveredProcess[],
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
        if (page > 0 && discovered.size > 0) {
          break;
        }
        continue;
      }

      const payload = (await response.json().catch(() => null)) as unknown;
      const records = parseParticipationsPayload(payload);
      diagnostics[`records_page_${page}`] = records.length;

      for (const record of records) {
        if (!shouldIncludeParticipation(record, includeHomologada)) {
          continue;
        }

        const processId = buildProcessIdFromParticipation(record);
        if (!processId || discovered.has(processId)) {
          continue;
        }

        discovered.set(processId, {
          processId,
          title: readParticipationTitle(record) || undefined,
          sourceUrl: readParticipationSourceUrl({
            baseUrl: input.baseUrl,
            processId
          }),
          source: {
            processId,
            compra: record.compra ?? null,
            possuiDiligenciaEmAndamento: toBoolean(record.possuiDiligenciaEmAndamento),
            situacaoUltimaNegociacao: toText(record.situacaoUltimaNegociacao) || undefined,
            situacaoUltimaSolicitacaoAnexos:
              toText(record.situacaoUltimaSolicitacaoAnexos) || undefined
          }
        });
      }

      const pagesCount = parsePositiveHeaderValue(response.headers.get("pages-count"));
      if ((pagesCount > 0 && page + 1 >= pagesCount) || records.length < pageSize) {
        break;
      }
    } catch (error) {
      diagnostics[`error_page_${page}`] =
        error instanceof Error ? error.message : "network_error";
    }
  }

  return {
    processes: Array.from(discovered.values()),
    sessionExpired: false,
    diagnostics
  };
}

export async function listComprasGovParticipatingProcessesSnapshot(input: {
  connectionConfig: Record<string, unknown>;
  sourceUrl?: string;
}) {
  if (!hasSessionCredential(input.connectionConfig)) {
    return {
      sessionExpired: true,
      diagnostics: {
        source: "comprasgov-participacoes",
        reason: "missing_session_credentials"
      },
      items: [] as ComprasGovParticipatingProcessSnapshot[]
    };
  }

  const baseUrl = resolveBaseUrl({
    sourceUrl:
      input.sourceUrl ||
      `${comprasGovDefaultBaseUrl}/comprasnet-web/seguro/fornecedor/compras`,
    connectionConfig: input.connectionConfig
  });
  const headers = buildHeaders(input.connectionConfig);
  const requestTimeoutMs = readRequestTimeoutMs(input.connectionConfig);
  const referer = readConfigString(input.connectionConfig, ["referer"]);

  if (!referer) {
    headers.Referer = `${baseUrl}/comprasnet-web/seguro/fornecedor/compras`;
  }

  const discovered = await discoverParticipatingProcesses({
    baseUrl,
    connectionConfig: input.connectionConfig,
    headers,
    requestTimeoutMs
  });

  return {
    sessionExpired: discovered.sessionExpired,
    diagnostics: discovered.diagnostics,
    items: discovered.processes.map((process) => {
      const compra =
        process.source.compra &&
        typeof process.source.compra === "object" &&
        !Array.isArray(process.source.compra)
          ? (process.source.compra as Record<string, unknown>)
          : {};

      const numero = toText(compra.numero);
      const ano = toText(compra.ano);
      const pregao = numero && ano ? `${numero}/${ano}` : process.processId;

      return {
        processId: process.processId,
        sourceUrl: process.sourceUrl,
        pregao,
        orgao: toText(compra.nomeOrgao) || toText(compra.nomeUasg) || "Não informado",
        objeto: toText(compra.objetoCompra) || process.title || "Objeto não informado",
        situacao:
          toText(compra.situacaoCompraFaseExterna) ||
          toText(compra.faseCompraFaseExterna) ||
          toText(process.source.situacaoUltimaNegociacao) ||
          "Ativa",
        possuiAvisoDeEvento: toBoolean(compra.possuiAvisoDeEvento),
        possuiInformativo: toBoolean(compra.possuiInformativo),
        possuiDiligenciaEmAndamento: toBoolean(
          process.source.possuiDiligenciaEmAndamento
        ),
        rawData: process.source
      } satisfies ComprasGovParticipatingProcessSnapshot;
    })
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
    if (!hasSessionCredential(input.connectionConfig)) {
      return {
        events: [],
        sessionExpired: true,
        diagnostics: {
          source: "comprasgov-chat",
          reason: "missing_session_credentials"
        }
      };
    }

    const processId = resolveProcessId({
      sourceUrl: input.item.sourceUrl,
      normalizedProcessId: input.item.normalizedProcessId,
      connectionConfig: input.connectionConfig
    });
    const baseUrl = resolveBaseUrl({
      sourceUrl: input.item.sourceUrl,
      connectionConfig: input.connectionConfig
    });
    const pages = readConfigPositiveInt(
      input.connectionConfig,
      ["pageCount", "pollPages", "comprasGovPages"],
      defaultChatPages,
      1,
      20
    );
    const pageSize = readConfigPositiveInt(
      input.connectionConfig,
      ["pageSize", "pollPageSize", "comprasGovPageSize"],
      defaultChatPageSize,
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
    const requestTimeoutMs = readRequestTimeoutMs(input.connectionConfig);
    const referer = readConfigString(input.connectionConfig, ["referer"]);
    if (!referer) {
      headers.Referer = processId
        ? `${baseUrl}/comprasnet-web/seguro/fornecedor/acompanhamento-compra?compra=${encodeURIComponent(processId)}`
        : `${baseUrl}/comprasnet-web/seguro/fornecedor/compras`;
    }

    const parsedMessages: ParsedChatMessage[] = [];
    const diagnostics: Record<string, unknown> = {
      source: "comprasgov-chat",
      mode: processId ? "single-process" : "auto-participations",
      processId: processId || undefined,
      pages,
      pageSize
    };

    if (processId) {
      const result = await collectChatMessagesForProcess({
        processId,
        baseUrl,
        pages,
        pageSize,
        connectionConfig: input.connectionConfig,
        monitoredCnpjDigits,
        headers,
        requestTimeoutMs
      });

      if (result.sessionExpired) {
        return {
          events: [],
          sessionExpired: true,
          diagnostics: {
            ...diagnostics,
            ...result.diagnostics
          }
        };
      }

      parsedMessages.push(...result.messages);
      diagnostics.chat = result.diagnostics;
    } else {
      const processLimit = readConfigPositiveInt(
        input.connectionConfig,
        ["processLimit", "comprasGovProcessLimit"],
        20,
        1,
        120
      );

      const discovered = await discoverParticipatingProcesses({
        baseUrl,
        connectionConfig: input.connectionConfig,
        headers,
        requestTimeoutMs
      });

      if (discovered.sessionExpired) {
        return {
          events: [],
          sessionExpired: true,
          diagnostics: {
            ...diagnostics,
            ...discovered.diagnostics
          }
        };
      }

      const selectedProcesses = discovered.processes.slice(0, processLimit);
      diagnostics.participacoes = discovered.diagnostics;
      diagnostics.discoveredProcesses = discovered.processes.length;
      diagnostics.monitoredProcesses = selectedProcesses.length;

      let processesWithMessages = 0;
      for (const process of selectedProcesses) {
        const result = await collectChatMessagesForProcess({
          processId: process.processId,
          baseUrl,
          pages,
          pageSize,
          connectionConfig: input.connectionConfig,
          monitoredCnpjDigits,
          headers,
          requestTimeoutMs
        });

        if (result.sessionExpired) {
          return {
            events: [],
            sessionExpired: true,
            diagnostics: {
              ...diagnostics,
              processId: process.processId,
              ...result.diagnostics
            }
          };
        }

        if (result.messages.length > 0) {
          processesWithMessages += 1;
        }

        for (const message of result.messages) {
          parsedMessages.push({
            ...message,
            processId: message.processId || process.processId,
            rawData: {
              ...process.source,
              sourceUrl: process.sourceUrl,
              ...message.rawData
            }
          });
        }
      }

      diagnostics.processesWithMessages = processesWithMessages;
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
        processId: record.processId || processId || undefined,
        item: record.item || input.item.normalizedBatchId || undefined,
        timestamp: record.timestamp,
        detectedCompany: record.detectedCompany,
        detectedBy: record.detectedBy,
        externalEventId: record.key,
        rawData: {
          source: "comprasgov-chat",
          processId: record.processId || processId || undefined,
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
