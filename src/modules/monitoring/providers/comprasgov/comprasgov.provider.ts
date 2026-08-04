import type {
  IMonitorProvider,
  ProviderValidateUrlResult,
  ProviderExtractResult,
  ProviderSyncResult
} from "../../types/provider";

const COMPRASGOV_DOMAINS = [
  "compras.gov.br",
  "comprasnet.gov.br",
  "www.comprasnet.gov.br",
  "www3.comprasnet.gov.br",
  "cnetmobile.estaleiro.serpro.gov.br"
];

const COMPRASGOV_DEFAULT_BASE_URL = "https://cnetmobile.estaleiro.serpro.gov.br";

function normalizeUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}${parsed.pathname}${parsed.search}`;
  } catch {
    return url;
  }
}

function extractIdFromUrl(url: string): { externalId?: string; processId?: string } {
  try {
    const parsed = new URL(url);
    const compra = parsed.searchParams.get("compra")?.trim();
    if (compra) return { externalId: compra, processId: compra };

    const processo = parsed.searchParams.get("processo")?.trim();
    if (processo) return { externalId: processo, processId: processo };

    const identificador = parsed.searchParams.get("identificador")?.trim();
    if (identificador) return { externalId: identificador, processId: identificador };

    const chatMatch = parsed.pathname.match(/\/comprasnet-mensagem\/v2\/chat\/([a-z0-9_.-]+)/i);
    if (chatMatch?.[1]) return { externalId: chatMatch[1], processId: chatMatch[1] };

    const compraMatch = parsed.pathname.match(/\/compras\/([a-z0-9_.-]+)\//i);
    if (compraMatch?.[1]) return { externalId: compraMatch[1], processId: compraMatch[1] };
  } catch {
    // ignore
  }
  return {};
}

function buildChatUrl(input: {
  baseUrl: string;
  processId: string;
  page?: number;
  size?: number;
  captcha?: string;
}): string {
  const url = new URL(
    `/comprasnet-mensagem/v2/chat/${encodeURIComponent(input.processId)}`,
    input.baseUrl
  );
  url.searchParams.set("size", String(input.size ?? 20));
  url.searchParams.set("page", String(input.page ?? 0));
  if (input.captcha) {
    url.searchParams.set("captcha", input.captcha);
  }
  return url.toString();
}

function buildParticipationsUrl(input: {
  baseUrl: string;
  page?: number;
  size?: number;
  filter?: string;
  captcha?: string;
}): string {
  const url = new URL("/comprasnet-fase-externa/v1/compras/participacoes", input.baseUrl);
  url.searchParams.set("tamanhoPagina", String(input.size ?? 20));
  url.searchParams.set("pagina", String(input.page ?? 0));
  url.searchParams.set("filtro", input.filter ?? "2");
  if (input.captcha) {
    url.searchParams.set("captcha", input.captcha);
  }
  return url.toString();
}

function buildHeaders(config: Record<string, unknown>): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json,text/plain,*/*",
    "x-device-platform": "web",
    "x-version-number": "6.0.1",
    "bloqueio-desabilitado": "true"
  };

  const referer = config.referer;
  if (typeof referer === "string" && referer.trim()) {
    headers.Referer = referer.trim();
  }

  const bearerToken = config.bearerToken;
  if (typeof bearerToken === "string" && bearerToken.trim()) {
    headers.Authorization = `Bearer ${bearerToken.trim()}`;
  }

  const cookie = config.cookie ?? config.cookieJar;
  if (typeof cookie === "string" && cookie.trim()) {
    headers.Cookie = cookie.trim();
  }

  return headers;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

function toText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function toBoolean(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const n = value.trim().toLowerCase();
    if (n === "true") return true;
    if (n === "false") return false;
  }
  return false;
}

type ChatRecord = {
  chaveMensagemNaOrigem?: unknown;
  id?: unknown;
  texto?: unknown;
  mensagem?: unknown;
  message?: unknown;
  conteudo?: unknown;
  categoria?: unknown;
  dataHora?: unknown;
  dataMensagem?: unknown;
  dataHoraMensagem?: unknown;
  identificadorItem?: unknown;
  processId?: unknown;
  lote?: unknown;
  chaveCompra?: { numero?: unknown; ano?: unknown };
};

type ParticipacaoRecord = {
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

function parsePayloadRecords(payload: unknown): ChatRecord[] {
  if (Array.isArray(payload)) {
    return payload.filter((r): r is ChatRecord => Boolean(r && typeof r === "object"));
  }
  if (payload && typeof payload === "object") {
    const c = payload as Record<string, unknown>;
    for (const key of ["events", "resultado", "items", "data", "content", "mensagens"]) {
      const candidate = c[key];
      if (Array.isArray(candidate)) {
        return candidate.filter((r): r is ChatRecord => Boolean(r && typeof r === "object"));
      }
    }
  }
  return [];
}

function parseParticipationsPayload(payload: unknown): ParticipacaoRecord[] {
  if (Array.isArray(payload)) {
    return payload.filter((r): r is ParticipacaoRecord => Boolean(r && typeof r === "object"));
  }
  if (payload && typeof payload === "object") {
    const c = payload as Record<string, unknown>;
    const container = c.resultado ?? c.items ?? c.data;
    if (Array.isArray(container)) {
      return container.filter((r): r is ParticipacaoRecord => Boolean(r && typeof r === "object"));
    }
  }
  return [];
}

function isSessionFailure(status: number): boolean {
  return status === 400 || status === 401 || status === 403 || status === 412;
}

function inferEventType(record: ChatRecord): "NEW_DOCUMENT" | "STATUS_CHANGED" | "NOTICE_UPDATED" {
  const category = toText(record.categoria).toUpperCase();
  if (["D", "JH", "R"].includes(category)) return "STATUS_CHANGED";

  const text = (toText(record.texto) || toText(record.message)).toLowerCase();
  if (text.includes("suspensa") || text.includes("retomada") || text.includes("julgamento") || text.includes("habilitacao")) {
    return "STATUS_CHANGED";
  }
  if (text.includes("mensagem")) return "NOTICE_UPDATED";
  return "NEW_DOCUMENT";
}

export class ComprasGovProvider implements IMonitorProvider {
  readonly id = "COMPRASGOV" as const;
  readonly name = "Compras.gov.br";
  readonly domain = "compras.gov.br";
  readonly logoUrl = "/portals/comprasgov.svg";
  readonly brandColor = "#0F766E";

  supports(url: string): boolean {
    try {
      const parsed = new URL(url);
      return COMPRASGOV_DOMAINS.some((d) => parsed.hostname.includes(d));
    } catch {
      return false;
    }
  }

  async validateUrl(url: string): Promise<ProviderValidateUrlResult> {
    if (!this.supports(url)) {
      return { valid: false, error: "URL nao pertence ao portal Compras.gov.br" };
    }

    const ids = extractIdFromUrl(url);
    return {
      valid: true,
      normalizedUrl: normalizeUrl(url),
      externalId: ids.externalId,
      processId: ids.processId
    };
  }

  async extractProcess(url: string): Promise<ProviderExtractResult> {
    const ids = extractIdFromUrl(url);
    return {
      title: ids.processId ? `Compras.gov - compra ${ids.processId}` : "Compras.gov - item monitorado",
      externalId: ids.externalId,
      processId: ids.processId,
      portalData: { baseUrl: COMPRASGOV_DEFAULT_BASE_URL }
    };
  }

  async sync(input: {
    url: string;
    externalId?: string;
    processId?: string;
    portalData?: Record<string, unknown>;
    lastSyncAt?: Date;
  }): Promise<ProviderSyncResult> {
    const config = (input.portalData ?? {}) as Record<string, unknown>;
    const captchaToken = toText(config.captchaToken ?? config.comprasGovCaptchaToken ?? config.captcha);
    const baseUrl = toText(config.comprasGovBaseUrl ?? config.baseUrl) || COMPRASGOV_DEFAULT_BASE_URL;
    const processId = input.processId ?? input.externalId ?? extractIdFromUrl(input.url).processId;

    if (!captchaToken) {
      return {
        events: [],
        sessionExpired: true,
        error: "Credenciais de sessao nao configuradas. Configure o captcha token."
      };
    }

    const headers = buildHeaders(config);
    const timeoutMs = 15_000;

    if (processId) {
      return this.syncSingleProcess({ processId, baseUrl, headers, timeoutMs, captchaToken, config });
    }

    return this.syncAllProcesses({ baseUrl, headers, timeoutMs, captchaToken, config });
  }

  private async syncSingleProcess(input: {
    processId: string;
    baseUrl: string;
    headers: Record<string, string>;
    timeoutMs: number;
    captchaToken: string;
    config: Record<string, unknown>;
  }): Promise<ProviderSyncResult> {
    const chatUrl = buildChatUrl({
      baseUrl: input.baseUrl,
      processId: input.processId,
      captcha: input.captchaToken
    });

    try {
      const response = await fetchWithTimeout(chatUrl, { method: "GET", headers: input.headers, cache: "no-store" }, input.timeoutMs);

      if (isSessionFailure(response.status)) {
        return { events: [], sessionExpired: true, error: `Sessao expirada (HTTP ${response.status})` };
      }

      if (!response.ok) {
        return { events: [], error: `Erro HTTP ${response.status}` };
      }

      const payload = (await response.json().catch(() => null)) as unknown;
      const records = parsePayloadRecords(payload);
      const events = records.map((record) => this.chatRecordToEvent(record, input.processId));

      return { events, processId: input.processId };
    } catch (error) {
      return { events: [], error: error instanceof Error ? error.message : "Erro de rede" };
    }
  }

  private async syncAllProcesses(input: {
    baseUrl: string;
    headers: Record<string, string>;
    timeoutMs: number;
    captchaToken: string;
    config: Record<string, unknown>;
  }): Promise<ProviderSyncResult> {
    const participationsUrl = buildParticipationsUrl({
      baseUrl: input.baseUrl,
      captcha: input.captchaToken
    });

    try {
      const response = await fetchWithTimeout(participationsUrl, { method: "GET", headers: input.headers, cache: "no-store" }, input.timeoutMs);

      if (isSessionFailure(response.status)) {
        return { events: [], sessionExpired: true, error: `Sessao expirada (HTTP ${response.status})` };
      }

      if (!response.ok) {
        return { events: [], error: `Erro HTTP ${response.status}` };
      }

      const payload = (await response.json().catch(() => null)) as unknown;
      const records = parseParticipationsPayload(payload);
      const allEvents = [];

      for (const record of records.slice(0, 10)) {
        const compra = record.compra;
        if (!compra || typeof compra !== "object") continue;
        if (toBoolean(compra.homologada)) continue;

        const numero = toText(compra.numero);
        const ano = toText(compra.ano);
        const processId = numero && ano ? `${numero}/${ano}` : "";
        if (!processId) continue;

        const title = `Pregao ${numero}/${ano} - ${toText(compra.nomeOrgao) || toText(compra.nomeUasg) || "Orgao"}`;
        allEvents.push({
          eventType: "STATUS_CHANGED" as const,
          severity: "INFO" as const,
          title,
          message: toText(compra.situacaoCompraFaseExterna) || toText(compra.faseCompraFaseExterna) || "Processo identificado",
          rawData: { compra: record.compra }
        });
      }

      return { events: allEvents };
    } catch (error) {
      return { events: [], error: error instanceof Error ? error.message : "Erro de rede" };
    }
  }

  private chatRecordToEvent(record: ChatRecord, processId: string) {
    const message = toText(record.texto) || toText(record.message) || toText(record.mensagem) || toText(record.conteudo);
    const eventType = inferEventType(record);
    const rawTimestamp = toText(record.dataHora) || toText(record.dataHoraMensagem) || toText(record.dataMensagem);
    const item = toText(record.identificadorItem) || toText(record.lote);

    return {
      eventType,
      severity: eventType === "STATUS_CHANGED" ? "HIGH" as const : "MEDIUM" as const,
      title: `${eventType === "STATUS_CHANGED" ? "Mudanca de status" : "Novo documento"} - ${processId}`,
      message: message || "Mensagem sem texto",
      sourceUrl: `${COMPRASGOV_DEFAULT_BASE_URL}/comprasnet-web/seguro/fornecedor/acompanhamento-compra?compra=${encodeURIComponent(processId)}`,
      externalEventId: toText(record.chaveMensagemNaOrigem) || toText(record.id) || undefined,
      rawData: {
        processId,
        item: item || undefined,
        timestamp: rawTimestamp || undefined,
        record
      }
    };
  }

  normalize(url: string): string {
    return normalizeUrl(url);
  }
}
