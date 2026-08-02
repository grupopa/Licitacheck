/**
 * Paradigma Connector — generic connector for Paradigma-based procurement portals.
 *
 * Covers: FIEMG, FIRJAN/SECEC, FIERGS, FIEMS, FIEB, FIESC, SFIEMT, SFIEC,
 * SENAI CETIQT, Itaipu Binacional, CODEMGE, and any other portal using the
 * Paradigma WebApp Mural.aspx with AjaxPro endpoints.
 *
 * Strategy: HTTP scraper
 * - GET the Mural page to extract CSRF tokens (__VIEWSTATE, __EVENTVALIDATION)
 * - POST to the AjaxPro .ashx endpoint with the search parameters
 * - Parse the HTML response for process data
 *
 * No login required for all configured portals.
 */

import * as cheerio from "cheerio";

import type {
  TenderSourceConnector,
  TenderSearchParams,
  TenderSearchResult,
  TenderDetails
} from "../types";
import { tenderConfig } from "../config";
import { createConnectorLogger } from "../logger";
import { buildTenderFingerprint, normalizeDateBR, normalizeCurrencyBR } from "../normalizer";
import { classifyTenderRelevance } from "../relevanceClassifier";
import { stripHtmlToText } from "@/lib/text";

interface ParadigmaPortalConfig {
  id: string;
  name: string;
  uf?: string;
  baseUrl: string;
  /** Path to the Mural page (e.g. "/portal/Mural.aspx" or "/sescdn/portal/Mural.aspx") */
  muralPath: string;
  /** AjaxPro .ashx hash — extracted from the page's PTA_AjaxProUrl. If null, will be auto-detected. */
  ajaxProHash?: string;
  /** Path prefix for the portal (e.g. "/sescdn" or "/") */
  pathPrefix?: string;
  enabled?: boolean;
}

/**
 * Processo data extracted from the Paradigma Mural response.
 */
interface ParadigmaProcesso {
  nCdProcesso?: number;
  sDsProcesso?: string;
  sDsObjeto?: string;
  sDsOrgao?: string;
  sDsModalidade?: string;
  sDsSituacao?: string;
  dtPublicacao?: string;
  dtAbertura?: string;
  dtEncerramento?: string;
  nVlEstimado?: number;
  sDsModulo?: string;
  nCdModulo?: number;
  nCdTipoModalidade?: number;
  sNrProcesso?: string;
  sUrlEdital?: string;
}

// Modalidade enum used by Paradigma
const MODALIDADE_MAP: Record<number, string> = {
  18: "Pregão Eletrônico",
  22: "Pregão Presencial",
  1: "Concorrência",
  2: "Tomada de Preço",
  3: "Convite",
  4: "Concurso",
  5: "Leilão",
  6: "Pregão Presencial",
  7: "Dispensa",
  8: "Inexigibilidade",
  9: "Credenciamento",
  10: "Chamamento Público",
  59: "Disputa Aberta"
};

export class ParadigmaConnector implements TenderSourceConnector {
  readonly id: string;
  readonly name: string;
  readonly uf?: string;
  readonly type = "hybrid" as const;
  readonly baseUrl: string;
  readonly enabled: boolean;

  private readonly muralPath: string;
  private readonly pathPrefix: string;
  private readonly log;
  private ajaxProHash: string | null;

  constructor(config: ParadigmaPortalConfig) {
    this.id = config.id;
    this.name = config.name;
    this.uf = config.uf;
    this.baseUrl = config.baseUrl;
    this.muralPath = config.muralPath;
    this.pathPrefix = config.pathPrefix ?? "/";
    this.enabled = config.enabled ?? true;
    this.ajaxProHash = config.ajaxProHash ?? null;
    this.log = createConnectorLogger(config.id);
  }

  async search(params: TenderSearchParams): Promise<TenderSearchResult[]> {
    this.log.info("starting Paradigma search", {
      sourceId: this.id,
      dateFrom: params.dateFrom,
      dateTo: params.dateTo
    });

    const results: TenderSearchResult[] = [];

    // Step 1: GET the mural page to extract CSRF tokens and AjaxPro hash
    const pageHtml = await this.fetchMuralPage();
    if (!pageHtml) {
      this.log.warn("failed to fetch mural page, aborting", { sourceId: this.id });
      return [];
    }

    const { ajaxProHash, viewState, eventValidation } = this.extractTokens(pageHtml);
    if (ajaxProHash) this.ajaxProHash = ajaxProHash;

    // Step 2: Call the search method via AjaxPro
    const maxPages = params.maxPages ?? tenderConfig.maxPagesPerSource;
    const pageSize = 50;

    for (let page = 1; page <= maxPages; page++) {
      const processData = await this.fetchProcessos({
        viewState,
        eventValidation,
        page,
        pageSize
      });

      if (!processData || processData.length === 0) break;

      for (const processo of processData) {
        const result = this.mapProcesso(processo);
        if (result) results.push(result);
      }

      if (processData.length < pageSize) break;
      await this.sleep(tenderConfig.rateLimitMs);
    }

    const seen = new Set<string>();
    const deduped = results.filter((item) => {
      if (seen.has(item.fingerprint)) return false;
      seen.add(item.fingerprint);
      return true;
    });

    this.log.info("Paradigma search completed", {
      sourceId: this.id,
      totalFound: deduped.length
    });

    return deduped;
  }

  private async fetchMuralPage(): Promise<string | null> {
    const url = `${this.baseUrl}${this.muralPath}`;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), tenderConfig.browserTimeoutMs);

      const response = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; LicitaCheck/1.0)",
          Accept: "text/html,application/xhtml+xml",
          "Accept-Language": "pt-BR,pt;q=0.9"
        },
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (!response.ok) {
        this.log.warn("mural page returned error", { status: response.status, url });
        return null;
      }

      const buffer = await response.arrayBuffer();
      const decoder = new TextDecoder("utf-8");
      return decoder.decode(buffer);
    } catch (err) {
      this.log.warn("mural page fetch failed", { url, error: String(err) });
      return null;
    }
  }

  private extractTokens(html: string): {
    ajaxProHash: string | null;
    viewState: string;
    eventValidation: string;
  } {
    // Extract AjaxPro URL hash
    const ajaxMatch = html.match(/PTA_AjaxProUrl\s*=\s*'([^']+)'/);
    const ajaxProHash = ajaxMatch ? ajaxMatch[1] : null;

    // Extract CSRF tokens
    const $ = cheerio.load(html);
    const viewState = String($('input[name="__VIEWSTATE"]').val() ?? "");
    const eventValidation = String($('input[name="__EVENTVALIDATION"]').val() ?? "");

    return { ajaxProHash, viewState, eventValidation };
  }

  private async fetchProcessos(options: {
    viewState: string;
    eventValidation: string;
    page: number;
    pageSize: number;
  }): Promise<ParadigmaProcesso[] | null> {
    if (!this.ajaxProHash) {
      this.log.warn("no AjaxPro hash available", { sourceId: this.id });
      return null;
    }

    const nPaginaDe = (options.page - 1) * options.pageSize + 1;
    const nPaginaAte = options.page * options.pageSize;

    // Build the multipart form data that AjaxPro expects
    const formData = new FormData();
    formData.append("__VIEWSTATE", options.viewState);
    formData.append("__EVENTVALIDATION", options.eventValidation);

    // The AjaxPro method call body
    const ajaxBody = JSON.stringify({
      objParametroMural: {
        tmpTipoMuralProcesso: 2, // MURAL (public)
        nCdModulo: 0,
        nCdTipoModalidade: 0,
        sOrdenarPor: "NCDPROCESSO",
        sOrdenarPorDirecao: "DESC",
        nPaginaDe,
        nPaginaAte,
        sDsObjeto: "",
        sNrProcesso: "",
        sDsSituacao: "",
        nCdEmpresa: 0,
        nCdUnidadeGestora: 0,
        nCdMunicipio: 0,
        sDsSituacaoFiltro: "",
        nCdSituacao: 0,
        nCdAgrupamento: 0,
        dtPublicacaoInicial: null,
        dtPublicacaoFinal: null,
        bExibirEncerrados: false
      }
    });

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), tenderConfig.browserTimeoutMs);

      const response = await fetch(`${this.baseUrl}${this.ajaxProHash}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          Accept: "application/json, text/javascript, */*",
          "X-Requested-With": "XMLHttpRequest",
          Referer: `${this.baseUrl}${this.muralPath}`,
          "User-Agent": "Mozilla/5.0 (compatible; LicitaCheck/1.0)"
        },
        body: ajaxBody,
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (!response.ok) {
        this.log.warn("AjaxPro search failed", { status: response.status, sourceId: this.id });
        return null;
      }

      const text = await response.text();

      // AjaxPro returns JSON wrapped in a specific format
      // Try to parse the response
      try {
        const parsed = JSON.parse(text);
        // Paradigma returns data in various formats
        if (Array.isArray(parsed)) return parsed;
        if (parsed.d && Array.isArray(parsed.d)) return parsed.d;
        if (parsed.value && Array.isArray(parsed.value)) return parsed.value;
        // If it's an object with process data
        if (parsed.nCdProcesso) return [parsed];
        return null;
      } catch {
        // If JSON parse fails, try to extract JSON from the response
        // AjaxPro sometimes wraps JSON in text
        const jsonMatch = text.match(/\[.*\]/s) || text.match(/\{.*\}/s);
        if (jsonMatch) {
          try {
            const inner = JSON.parse(jsonMatch[0]);
            return Array.isArray(inner) ? inner : [inner];
          } catch {
            return null;
          }
        }
        return null;
      }
    } catch (err) {
      this.log.warn("AjaxPro search request failed", { sourceId: this.id, error: String(err) });
      return null;
    }
  }

  private mapProcesso(processo: ParadigmaProcesso): TenderSearchResult | null {
    const objeto = stripHtmlToText(processo.sDsObjeto ?? processo.sDsProcesso ?? "").trim();
    if (!objeto || objeto.length < 8) return null;

    const orgao = stripHtmlToText(processo.sDsOrgao ?? "").trim() || undefined;
    const modalidade = processo.sDsModalidade
      ? stripHtmlToText(processo.sDsModalidade).trim()
      : this.resolveModality(processo.nCdTipoModalidade);
    const numero = processo.sNrProcesso || (processo.nCdProcesso ? String(processo.nCdProcesso) : "");
    const dataPublicacao = this.normalizeDate(processo.dtPublicacao);
    const dataAbertura = this.normalizeDate(processo.dtAbertura);
    const dataEncerramento = this.normalizeDate(processo.dtEncerramento);
    const valorEstimado = typeof processo.nVlEstimado === "number" && Number.isFinite(processo.nVlEstimado)
      ? processo.nVlEstimado
      : undefined;
    const status = processo.sDsSituacao ? stripHtmlToText(processo.sDsSituacao).trim() : undefined;

    const processUrl = processo.nCdProcesso
      ? `${this.baseUrl}${this.pathPrefix}Portal/Mural.aspx?nCdModulo=${processo.nCdModulo ?? 0}&sDsProcesso=${encodeURIComponent(processo.sNrProcesso ?? processo.sDsProcesso ?? "")}`
      : undefined;

    const editalUrl = processo.sUrlEdital || processUrl;

    const classification = classifyTenderRelevance(objeto);
    const fingerprint = buildTenderFingerprint({
      sourceId: this.id,
      uf: this.uf,
      orgao,
      modalidade,
      numero,
      ano: this.extractAno(numero, dataAbertura || dataPublicacao),
      objeto,
      dataAbertura
    });

    return {
      sourceId: this.id,
      sourceName: this.name,
      uf: this.uf,
      portalUrl: this.baseUrl,
      processUrl,
      editalUrl,
      orgao,
      modalidade,
      numero: numero || undefined,
      objeto,
      dataPublicacao,
      dataAbertura,
      dataEncerramento,
      valorEstimado,
      status,
      detectedKeywords: classification.matchedKeywords,
      relevanceScore: classification.score,
      fingerprint
    };
  }

  private resolveModality(nCdTipoModalidade?: number): string {
    if (nCdTipoModalidade && MODALIDADE_MAP[nCdTipoModalidade]) {
      return MODALIDADE_MAP[nCdTipoModalidade];
    }
    return "";
  }

  private normalizeDate(dateStr?: string | null): string | undefined {
    if (!dateStr) return undefined;
    const trimmed = dateStr.trim();
    if (!trimmed) return undefined;

    // Try ISO format first
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
      return trimmed.slice(0, 10);
    }

    // Try BR format (dd/mm/yyyy)
    return normalizeDateBR(trimmed) ?? undefined;
  }

  private extractAno(numero: string, date?: string): string {
    const yearMatch = numero.match(/\/(\d{4})/);
    if (yearMatch) return yearMatch[1]!;
    if (date) {
      const m = date.match(/^(\d{4})/);
      if (m) return m[1]!;
    }
    return new Date().getFullYear().toString();
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

// ---------------------------------------------------------------------------
// Pre-configured Paradigma portal instances
// ---------------------------------------------------------------------------

export const fiemgConnector = new ParadigmaConnector({
  id: "fiemg",
  name: "FIEMG Compras",
  uf: "MG",
  baseUrl: "https://compras.fiemg.com.br",
  muralPath: "/portal/Mural.aspx?nNmTela=E"
});

export const firjanConnector = new ParadigmaConnector({
  id: "firjan",
  name: "FIRJAN Compras",
  baseUrl: "https://compras.firjan.com.br",
  muralPath: "/portal/Mural.aspx?nNmTela=E"
});

export const fiergsConnector = new ParadigmaConnector({
  id: "fiergs",
  name: "FIERGS Compras",
  baseUrl: "https://compras.sistemafiergs.org.br",
  muralPath: "/portal/Mural.aspx?nNmTela=E"
});

export const fiemsConnector = new ParadigmaConnector({
  id: "fiems",
  name: "FIEMS Compras",
  uf: "MS",
  baseUrl: "https://compras.sfiems.com.br",
  muralPath: "/portal/Mural.aspx?nNmTela=E"
});

export const fiebConnector = new ParadigmaConnector({
  id: "fieb",
  name: "FIEB Compras",
  baseUrl: "https://compras.fieb.org.br",
  muralPath: "/portal/Mural.aspx?nNmTela=E"
});

export const fiescConnector = new ParadigmaConnector({
  id: "fiesc",
  name: "FIESC Compras",
  baseUrl: "https://compras.fiesc.com.br",
  muralPath: "/portal/Mural.aspx?nNmTela=E"
});

export const sfiemtConnector = new ParadigmaConnector({
  id: "sfiemt",
  name: "SFIEMT Compras",
  uf: "MT",
  baseUrl: "https://compras.sfiemt.ind.br",
  muralPath: "/portal/Mural.aspx?nNmTela=E"
});

export const sfiecConnector = new ParadigmaConnector({
  id: "sfiec",
  name: "SFIEC Compras",
  baseUrl: "https://compras.sfiec.org.br",
  muralPath: "/portal/Mural.aspx?nNmTela=E"
});

export const senaiCetiqtConnector = new ParadigmaConnector({
  id: "senai_cetiqt",
  name: "SENAI CETIQT Compras",
  baseUrl: "https://compras.cetiqt.senai.br",
  muralPath: "/portal/Mural.aspx?nNmTela=E"
});

export const itaipuConnector = new ParadigmaConnector({
  id: "itaipu",
  name: "Itaipu Binacional",
  baseUrl: "https://compras.itaipu.gov.br",
  muralPath: "/Portal/Mural.aspx?nCdModulo=59",
  pathPrefix: "/"
});

export const sececConnector = new ParadigmaConnector({
  id: "secec",
  name: "SECEC/FIRJAN Compras",
  baseUrl: "https://egov-br.paradigmabs.com.br",
  muralPath: "/sescdn/portal/Mural.aspx?nNmTela=E",
  pathPrefix: "/sescdn/"
});

export const allParadigmaConnectors: ParadigmaConnector[] = [
  fiemgConnector,
  firjanConnector,
  fiergsConnector,
  fiemsConnector,
  fiebConnector,
  fiescConnector,
  sfiemtConnector,
  sfiecConnector,
  senaiCetiqtConnector,
  itaipuConnector,
  sececConnector
];
