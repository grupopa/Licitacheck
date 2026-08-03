/**
 * SC Portal de Compras Connector — API-based connector for Santa Catarina.
 *
 * New API: https://compras.sc.gov.br/api/editais
 * Old portal: https://sistemas.sc.gov.br/sea/portaldecompras/processos_publicados_portal.asp
 *
 * Uses the new REST API for structured JSON data.
 * Falls back to old HTML scraping if API fails.
 */

import * as cheerio from "cheerio";
import type { Element } from "domhandler";
import type {
  TenderSourceConnector,
  TenderSearchParams,
  TenderSearchResult
} from "../types";
import { tenderConfig } from "../config";
import { createConnectorLogger } from "../logger";
import {
  normalizeText,
  normalizeDateBR,
  buildTenderFingerprint
} from "../normalizer";
import { classifyTenderRelevance } from "../relevanceClassifier";

const log = createConnectorLogger("sc");

const API_BASE_URL = "https://compras.sc.gov.br/api";
const PORTAL_URL = "https://compras.sc.gov.br";
const OLD_PORTAL_URL = "https://sistemas.sc.gov.br/sea/portaldecompras/processos_publicados_portal.asp";

// API response types
interface ScEditalResponse {
  id: number;
  processo: string;
  tipo: string;
  orgaoSigla: string;
  orgaoNome: string;
  objeto: string;
  entregaProposta: string;
  abertura: string;
  situacao: string;
}

interface ScEditalListResponse {
  conteudo: ScEditalResponse[];
  numeroPaginas: number;
  numeroElementos: number;
  paginaAtual: number;
}

// Modalidade mapping from API type to standard modalidade
const MODALIDADE_MAP: Record<string, string> = {
  "Pregão Eletrônico (Serviços)": "Pregão Eletrônico",
  "Pregão Eletrônico (Materiais)": "Pregão Eletrônico",
  "Concorrência Eletrônica (Serviços)": "Concorrência Eletrônica",
  "Concorrência Eletrônica (Materiais)": "Concorrência Eletrônica",
  "Concorrência (Serviços)": "Concorrência",
  "Concorrência (Materiais)": "Concorrência",
  "Dispensa com Cotação Eletrônica (Serviços)": "Dispensa de Licitação",
  "Dispensa com Cotação Eletrônica (Materiais)": "Dispensa de Licitação",
  "Dispensa de Licitação": "Dispensa de Licitação",
  "Inexigibilidade de Licitação": "Inexigibilidade",
  "Credenciamento": "Credenciamento",
  "Procedimento de Licitação (Serviços)": "Procedimento de Licitação",
  "Procedimento de Licitação (Materiais)": "Procedimento de Licitação",
  "Chamamento Público": "Chamamento Público"
};

export class ScPortalComprasConnector implements TenderSourceConnector {
  id = "sc";
  name = "Portal de Compras Santa Catarina";
  uf = "SC";
  type = "api" as const;
  baseUrl = PORTAL_URL;
  enabled = true;

  async search(params: TenderSearchParams): Promise<TenderSearchResult[]> {
    const results: TenderSearchResult[] = [];
    const maxPages = params.maxPages ?? tenderConfig.maxPagesPerSource;

    log.info("starting API search", { maxPages });

    try {
      // Try new API first
      const apiResults = await this.searchViaApi(params, maxPages);
      results.push(...apiResults);
      log.info("API search completed", { totalFound: results.length });
    } catch (err) {
      log.warn("API search failed, falling back to HTML scraping", { error: String(err) });
      // Fallback to old HTML scraping
      const htmlResults = await this.searchViaHtml(params, maxPages);
      results.push(...htmlResults);
    }

    return results;
  }

  // ---------------------------------------------------------------------------
  // API-based search (new portal)
  // ---------------------------------------------------------------------------

  private async searchViaApi(
    params: TenderSearchParams,
    maxPages: number
  ): Promise<TenderSearchResult[]> {
    const results: TenderSearchResult[] = [];
    const year = new Date().getFullYear();
    const pageSize = 50; // API default

    for (let page = 0; page < maxPages; page++) {
      try {
        const url = this.buildApiUrl(params, page, pageSize, year);
        const data = await this.fetchApi<ScEditalListResponse>(url);

        if (!data?.conteudo || data.conteudo.length === 0) {
          break;
        }

        const pageResults = data.conteudo
          .map((item) => this.mapApiItemToResult(item))
          .filter((r): r is TenderSearchResult => r !== null);

        results.push(...pageResults);
        log.info("API page processed", { page, rows: pageResults.length });

        // Check if there are more pages
        if (page >= data.numeroPaginas - 1) {
          break;
        }

        // Rate limit
        await this.sleep(tenderConfig.rateLimitMs);
      } catch (err) {
        log.error("error fetching API page", { page, error: String(err) });
        break;
      }
    }

    return results;
  }

  private buildApiUrl(
    params: TenderSearchParams,
    page: number,
    pageSize: number,
    year: number
  ): string {
    const url = new URL(`${API_BASE_URL}/editais`);

    // Always filter by current year and published status
    url.searchParams.set("ano", String(year));
    url.searchParams.set("situacao", "PUBLICADO");
    url.searchParams.set("pagina", String(page));
    url.searchParams.set("porPagina", String(pageSize));

    // Filter by UF if specified (SC only)
    if (params.uf && params.uf !== "SC") {
      // Return empty results if UF is not SC
      url.searchParams.set("uf", "NONE");
    }

    return url.toString();
  }

  private async fetchApi<T>(url: string): Promise<T | null> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), tenderConfig.browserTimeoutMs);

    try {
      const response = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; LicitaCheck/1.0)",
          Accept: "application/json",
          "Accept-Language": "pt-BR,pt;q=0.9"
        },
        signal: controller.signal
      });

      if (!response.ok) {
        log.error("API http error", { status: response.status, url });
        return null;
      }

      return await response.json();
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") {
        log.error("API request timed out", { url });
        return null;
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  private mapApiItemToResult(item: ScEditalResponse): TenderSearchResult | null {
    const objeto = item.objeto?.trim();
    if (!objeto || objeto.length < 10) return null;

    // Build process URL
    const processUrl = `${PORTAL_URL}/processo/${item.id}`;

    // Normalize modalidade
    const modalidade = MODALIDADE_MAP[item.tipo] || item.tipo;

    // Normalize dates
    const dataAbertura = item.abertura
      ? this.normalizeIsoDate(item.abertura)
      : undefined;

    // Build numero from processo
    const numero = item.processo || "";
    const ano = this.extractAno(numero, dataAbertura);

    // Classify relevance
    const classification = classifyTenderRelevance(objeto);

    // Build fingerprint
    const fingerprint = buildTenderFingerprint({
      sourceId: this.id,
      uf: "SC",
      orgao: item.orgaoSigla || item.orgaoNome,
      modalidade,
      numero: this.extractNumero(numero),
      ano,
      objeto,
      dataAbertura
    });

    return {
      sourceId: this.id,
      sourceName: this.name,
      uf: "SC",
      portalUrl: PORTAL_URL,
      processUrl,
      orgao: item.orgaoNome || item.orgaoSigla || undefined,
      modalidade: modalidade || undefined,
      numero: numero || undefined,
      ano,
      objeto,
      dataAbertura,
      detectedKeywords: classification.matchedKeywords,
      relevanceScore: classification.score,
      fingerprint
    };
  }

  // ---------------------------------------------------------------------------
  // HTML scraping fallback (old portal)
  // ---------------------------------------------------------------------------

  private async searchViaHtml(
    params: TenderSearchParams,
    maxPages: number
  ): Promise<TenderSearchResult[]> {
    const results: TenderSearchResult[] = [];
    let page = 1;
    let hasMore = true;

    while (page <= maxPages && hasMore) {
      try {
        const html = await this.fetchHtmlPage(page);
        if (!html) {
          log.warn("empty HTML response", { page });
          break;
        }

        const pageResults = this.parseHtmlPage(html, page);
        log.info("HTML page processed", { page, rows: pageResults.length });

        if (pageResults.length === 0) {
          hasMore = false;
          break;
        }

        results.push(...pageResults);
        page++;

        // Rate limit
        await this.sleep(tenderConfig.rateLimitMs);
      } catch (err) {
        log.error("error fetching HTML page", { page, error: String(err) });
        break;
      }
    }

    return results;
  }

  private async fetchHtmlPage(page: number): Promise<string | null> {
    const url = page === 1 ? OLD_PORTAL_URL : `${OLD_PORTAL_URL}?pagina=${page}`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), tenderConfig.browserTimeoutMs);

    try {
      const response = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; LicitaCheck/1.0)",
          Accept: "text/html,application/xhtml+xml",
          "Accept-Language": "pt-BR,pt;q=0.9"
        },
        signal: controller.signal
      });

      if (!response.ok) {
        log.error("HTML http error", { status: response.status, page });
        return null;
      }

      // SC portal uses iso-8859-1 encoding
      const buffer = await response.arrayBuffer();
      const decoder = new TextDecoder("iso-8859-1");
      return decoder.decode(buffer);
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") {
        log.error("HTML request timed out", { page });
        return null;
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  private parseHtmlPage(html: string, pageNum: number): TenderSearchResult[] {
    const $ = cheerio.load(html);
    const results: TenderSearchResult[] = [];

    // SC portal uses rows with class 'linealterna' or 'linenormal' for data
    const dataRows = $("tr.linealterna, tr.linenormal").toArray();

    for (const row of dataRows) {
      const cells = $(row).find("td");
      if (cells.length < 4) continue;

      const result = this.parseHtmlDataRow($, cells);
      if (result) results.push(result);
    }

    // Fallback: try all table rows with enough cells
    if (results.length === 0) {
      $("table tr").each((_: number, row: Element) => {
        const cells = $(row).find("td");
        if (cells.length >= 4) {
          const result = this.parseHtmlGenericRow($, cells);
          if (result) results.push(result);
        }
      });
    }

    return results;
  }

  private parseHtmlDataRow(
    $: cheerio.CheerioAPI,
    cells: cheerio.Cheerio<Element>
  ): TenderSearchResult | null {
    const cell0 = $(cells[0]);
    const cell1 = $(cells[1]);
    const cell2 = $(cells[2]);
    const cell3 = $(cells[3]);
    const cell4 = cells.length > 4 ? $(cells[4]) : null;

    // Extract número and link from first cell
    const link = cell0.find("a").first();
    const numero = link.text().trim() || cell0.text().trim();
    const rawHref = link.attr("href") || undefined;
    const processUrl = rawHref
      ? rawHref.replace(/editais\.sc\.gov\.br\/governo\/ge\/usu_edital\.asp\?nuedital=([^&]+)&cdorgao=(.+)/,
          `${PORTAL_URL}/processo?edital=$1&orgao=$2`)
        .replace(/http:\/\//, "https://")
      : undefined;

    // Modalidade
    const modalidade = cell1.text().replace(/<br\s*\/?>/gi, " ").trim()
      .replace(/\(.*?\)/g, "").trim();

    // Órgão
    const orgaoTitle = cell2.find("[title]").attr("title");
    const orgaoShort = cell2.find("b").text().trim();
    const orgao = orgaoTitle || orgaoShort;

    // Objeto
    const objetoTitle = cell3.find("[title]").attr("title");
    const objetoText = cell3.text().trim();
    const objeto = (objetoTitle || objetoText).replace(/\s+/g, " ").trim();

    // Data abertura
    const dataText = cell4 ? cell4.text().trim() : "";
    const dataMatch = dataText.match(/(\d{2}\/\d{2}\/\d{4})/);
    const dataAbertura = dataMatch ? dataMatch[1] : undefined;

    if (!objeto || objeto.length < 10) return null;

    const classification = classifyTenderRelevance(objeto);
    const normalizedDate = normalizeDateBR(dataAbertura || "") || undefined;

    const fingerprint = buildTenderFingerprint({
      sourceId: this.id,
      uf: "SC",
      orgao: orgao || orgaoShort,
      modalidade,
      numero: this.extractNumero(numero),
      ano: this.extractAno(numero, normalizedDate),
      objeto,
      dataAbertura: normalizedDate
    });

    return {
      sourceId: this.id,
      sourceName: this.name,
      uf: "SC",
      portalUrl: PORTAL_URL,
      processUrl,
      orgao: orgao || orgaoShort || undefined,
      modalidade: modalidade || undefined,
      numero: numero || undefined,
      ano: this.extractAno(numero, normalizedDate),
      objeto,
      dataAbertura: normalizedDate,
      detectedKeywords: classification.matchedKeywords,
      relevanceScore: classification.score,
      fingerprint
    };
  }

  private parseHtmlGenericRow(
    $: cheerio.CheerioAPI,
    cells: cheerio.Cheerio<Element>
  ): TenderSearchResult | null {
    const textsRaw: string[] = [];
    cells.each((_: number, cell: Element) => {
      textsRaw.push($(cell).text().trim());
    });

    let numero = "";
    let orgao = "";
    let modalidade = "";
    let objeto = "";
    let dataAbertura = "";
    let processUrl: string | undefined;

    // Look for links in the row
    const links = cells.find("a");
    if (links.length > 0) {
      const href = $(links[0]).attr("href");
      if (href) {
        const mappedHref = href.replace(/editais\.sc\.gov\.br\/governo\/ge\/usu_edital\.asp\?nuedital=([^&]+)&cdorgao=(.+)/,
          `${PORTAL_URL}/processo?edital=$1&orgao=$2`);
        processUrl = mappedHref.startsWith("http") ? mappedHref : `${PORTAL_URL}/processo?q=${encodeURIComponent(mappedHref)}`;
      }
    }

    // Heuristic field assignment based on cell count
    if (textsRaw.length >= 6) {
      numero = textsRaw[0] || "";
      orgao = textsRaw[1] || "";
      modalidade = textsRaw[2] || "";
      objeto = textsRaw[3] || "";
      dataAbertura = textsRaw[4] || "";
    } else if (textsRaw.length >= 4) {
      numero = textsRaw[0] || "";
      objeto = textsRaw[1] || "";
      orgao = textsRaw[2] || "";
      dataAbertura = textsRaw[3] || "";
    } else if (textsRaw.length >= 3) {
      numero = textsRaw[0] || "";
      objeto = textsRaw[1] || "";
      dataAbertura = textsRaw[2] || "";
    }

    if (!objeto) return null;

    const classification = classifyTenderRelevance(objeto);
    const normalizedDate = normalizeDateBR(dataAbertura) || undefined;

    const fingerprint = buildTenderFingerprint({
      sourceId: this.id,
      uf: "SC",
      orgao,
      modalidade,
      numero: this.extractNumero(numero),
      ano: this.extractAno(numero, normalizedDate),
      objeto,
      dataAbertura: normalizedDate
    });

    return {
      sourceId: this.id,
      sourceName: this.name,
      uf: "SC",
      portalUrl: PORTAL_URL,
      processUrl,
      orgao: orgao || undefined,
      modalidade: modalidade || undefined,
      numero: numero || undefined,
      ano: this.extractAno(numero, normalizedDate),
      objeto,
      dataAbertura: normalizedDate,
      detectedKeywords: classification.matchedKeywords,
      relevanceScore: classification.score,
      fingerprint,
      rawHtml: cells.toString()
    };
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private normalizeIsoDate(isoDate: string): string | undefined {
    // Convert ISO date (2026-08-03T09:00:00) to BR format (03/08/2026)
    try {
      const date = new Date(isoDate);
      if (isNaN(date.getTime())) return undefined;
      const day = String(date.getDate()).padStart(2, "0");
      const month = String(date.getMonth() + 1).padStart(2, "0");
      const year = date.getFullYear();
      return `${day}/${month}/${year}`;
    } catch {
      return undefined;
    }
  }

  private extractNumero(value: string): string {
    const match = value.match(/(\d+)/);
    return match ? match[1]! : "";
  }

  private extractAno(numero: string, date?: string): string {
    // Try to extract year from numero (e.g., "001/2026")
    const yearMatch = numero.match(/\/(\d{4})/);
    if (yearMatch) return yearMatch[1]!;

    // Fall back to date
    if (date) {
      const dateYear = date.match(/^(\d{4})/);
      if (dateYear) return dateYear[1]!;
    }

    return new Date().getFullYear().toString();
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

export const scPortalComprasConnector = new ScPortalComprasConnector();
