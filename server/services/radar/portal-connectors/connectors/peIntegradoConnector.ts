/**
 * PE Integrado Connector — Pernambuco state procurement portal.
 *
 * API: POST to /Portal/Pages/LicitacoesEmAndamento.aspx/PesquisarLicitacoesEmAndamento
 * Requires ASP.NET __type annotation for DTOProcesso deserialization.
 *
 * Fallback: scrape the server-rendered HTML table on the page.
 */

import * as cheerio from "cheerio";
import type {
  TenderSourceConnector,
  TenderSearchParams,
  TenderSearchResult
} from "../types";
import { tenderConfig } from "../config";
import { createConnectorLogger } from "../logger";
import { normalizeDateBR, buildTenderFingerprint } from "../normalizer";
import { classifyTenderRelevance } from "../relevanceClassifier";

const log = createConnectorLogger("pe");

const BASE_URL = "https://www.peintegrado.pe.gov.br";
const API_URL = `${BASE_URL}/Portal/Pages/LicitacoesEmAndamento.aspx/PesquisarLicitacoesEmAndamento`;
const PAGE_URL = `${BASE_URL}/Portal/Pages/LicitacoesEmAndamento.aspx`;
const DTO_TYPE = "Paradigma.Wbc.WebApp.Portal.WebService.Servicos+DTOProcesso";

interface PeProcesso {
  nCdProcesso?: number;
  sNrProcesso?: string;
  sDsObjeto?: string;
  sDsUnidadeGestora?: string;
  sDsModalidade?: string;
  tDtInicial?: string;
  tDtFinal?: string;
  sDsProcesso?: string;
  nCdModulo?: number;
  nCdSituacao?: number;
  [key: string]: unknown;
}

export class PeIntegradoConnector implements TenderSourceConnector {
  id = "pe";
  name = "PE Integrado";
  uf = "PE";
  type = "api" as const;
  baseUrl = BASE_URL;
  enabled = true;

  async search(params: TenderSearchParams): Promise<TenderSearchResult[]> {
    log.info("starting PE Integrado search", { dateFrom: params.dateFrom, dateTo: params.dateTo });

    const results: TenderSearchResult[] = [];
    const maxPages = params.maxPages ?? tenderConfig.maxPagesPerSource;
    const pageSize = 50;

    // Try API approach with session
    for (let page = 0; page < maxPages; page++) {
      try {
        const pageResults = await this.fetchFromApi(page, pageSize);
        if (pageResults === null) {
          // API failed, try HTML fallback
          if (page === 0) {
            log.info("API unavailable, trying HTML fallback");
            const fallback = await this.fetchFromHtml();
            results.push(...fallback);
          }
          break;
        }

        log.info("API page fetched", { page, items: pageResults.length });
        if (pageResults.length === 0) break;
        results.push(...pageResults);

        await this.sleep(tenderConfig.rateLimitMs);
      } catch (err) {
        log.error("error in PE search", { page, error: String(err) });
        break;
      }
    }

    log.info("scrape completed", { totalFound: results.length });
    return results;
  }

  // ---------------------------------------------------------------------------
  // API approach — ASP.NET PageMethods
  // ---------------------------------------------------------------------------

  private async fetchFromApi(page: number, pageSize: number): Promise<TenderSearchResult[] | null> {
    const paginaDe = page * pageSize + 1;
    const paginaAte = (page + 1) * pageSize;

    const body = JSON.stringify({
      dtoProcesso: {
        __type: DTO_TYPE,
        nPaginaDe: paginaDe,
        nPaginaAte: paginaAte,
        sOrdenarPor: "TDTINICIAL",
        sOrdenarPorDirecao: "DESC",
        tmpTipoMuralProcesso: 0,
        nCdIdioma: 1,
        sDsObjeto: "",
        sNrProcesso: "",
        nCdUnidadeGestora: 0,
        nCdModulo: 0
      },
      quantidadePorPagina: pageSize
    });

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    try {
      const response = await fetch(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          Accept: "application/json, text/javascript, */*; q=0.01",
          "X-Requested-With": "XMLHttpRequest",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
          Referer: PAGE_URL
        },
        body,
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (!response.ok) {
        log.warn("PE API HTTP error", { status: response.status });
        return null;
      }

      const data = await response.json();

      // Check for ASP.NET error response
      if (data.Message || data.ExceptionType) {
        log.warn("PE API returned error", { message: data.Message?.slice(0, 100) });
        return null;
      }

      // Successful response has { d: [...] } or { d: { Items: [...] } }
      const items: PeProcesso[] = Array.isArray(data.d)
        ? data.d
        : data.d?.Items || data.d?.items || [];

      return items.map(item => this.mapPeItem(item)).filter(Boolean) as TenderSearchResult[];
    } catch (err: unknown) {
      clearTimeout(timeout);
      if (err instanceof Error && err.name === "AbortError") {
        log.warn("PE API timed out");
        return null;
      }
      log.warn("PE API fetch error", { error: String(err) });
      return null;
    }
  }

  private mapPeItem(item: PeProcesso): TenderSearchResult | null {
    const objeto = item.sDsObjeto || "";
    if (!objeto || objeto.length < 5) return null;

    const orgao = item.sDsUnidadeGestora || "";
    const modalidade = item.sDsModalidade || this.mapModulo(item.nCdModulo);
    const numero = item.sNrProcesso || item.sDsProcesso || "";
    const dataAbertura = item.tDtInicial
      ? this.normalizeApiDate(item.tDtInicial)
      : undefined;

    const classification = classifyTenderRelevance(objeto);

    const fingerprint = buildTenderFingerprint({
      sourceId: this.id,
      uf: "PE",
      orgao,
      modalidade,
      numero,
      ano: this.extractAno(numero, dataAbertura),
      objeto,
      dataAbertura
    });

    const dataEncerramento = item.tDtFinal ? normalizeDateBR(item.tDtFinal) || undefined : undefined;

    return {
      sourceId: this.id,
      sourceName: this.name,
      uf: "PE",
      portalUrl: PAGE_URL,
      processUrl: item.nCdProcesso
        ? `${BASE_URL}/Portal/Pages/LicitacoesEmAndamento.aspx?processo=${item.nCdProcesso}`
        : undefined,
      orgao: orgao || undefined,
      modalidade: modalidade || undefined,
      numero: numero || undefined,
      objeto,
      dataAbertura,
      dataEncerramento,
      detectedKeywords: classification.matchedKeywords,
      relevanceScore: classification.score,
      fingerprint
    };
  }

  private mapModulo(modulo?: number): string {
    switch (modulo) {
      case 18: return "Pregão Eletrônico";
      case 19: return "Compra Direta";
      case 22: return "Pregão Presencial";
      case 23: return "Convite";
      case 8: return "Cotação";
      default: return "";
    }
  }

  // ---------------------------------------------------------------------------
  // HTML fallback — scrape the server-rendered table
  // ---------------------------------------------------------------------------

  private async fetchFromHtml(): Promise<TenderSearchResult[]> {
    const results: TenderSearchResult[] = [];

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);

      const response = await fetch(PAGE_URL, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; LicitaCheck/1.0)",
          Accept: "text/html"
        },
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (!response.ok) return results;

      const html = await response.text();
      const $ = cheerio.load(html);

      // The page has a table.table with procurement data
      $("table.table tbody tr, table.table tr").each((_, row) => {
        const cells = $(row).find("td");
        if (cells.length < 3) return;

        const texts: string[] = [];
        cells.each((__, cell) => { texts.push($(cell).text().trim()); });

        let objeto = "";
        let orgao = "";
        let numero = "";
        let dataStr = "";
        let modalidade = "";

        for (const text of texts) {
          if (/\d{2}\/\d{2}\/\d{4}/.test(text) && !dataStr) {
            dataStr = text.match(/\d{2}\/\d{2}\/\d{4}/)![0]!;
          } else if (/preg[aã]o|concorr|dispensa|compra direta|cotaç/i.test(text) && !modalidade) {
            modalidade = text;
          } else if (/^\d{1,6}\/\d{4}$/.test(text) && !numero) {
            numero = text;
          } else if (text.length > objeto.length && text.length > 10) {
            if (objeto && !orgao) orgao = objeto;
            objeto = text;
          }
        }

        if (!objeto || objeto.length < 10) return;

        const classification = classifyTenderRelevance(objeto);
        const normalizedDate = normalizeDateBR(dataStr) || undefined;

        const fingerprint = buildTenderFingerprint({
          sourceId: this.id,
          uf: "PE",
          orgao,
          modalidade,
          numero,
          ano: this.extractAno(numero, normalizedDate),
          objeto,
          dataAbertura: normalizedDate
        });

        results.push({
          sourceId: this.id,
          sourceName: this.name,
          uf: "PE",
          portalUrl: PAGE_URL,
          orgao: orgao || undefined,
          modalidade: modalidade || undefined,
          numero: numero || undefined,
          objeto,
          dataAbertura: normalizedDate,
          detectedKeywords: classification.matchedKeywords,
          relevanceScore: classification.score,
          fingerprint
        });
      });

      log.info("HTML fallback parsed", { found: results.length });
    } catch (err) {
      log.warn("HTML fallback error", { error: String(err) });
    }

    return results;
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private normalizeApiDate(dateStr: string): string | undefined {
    // ASP.NET may return "/Date(1234567890000)/" or ISO format
    const dotNetMatch = dateStr.match(/\/Date\((\d+)\)\//);
    if (dotNetMatch) {
      const d = new Date(parseInt(dotNetMatch[1]!, 10));
      return d.toISOString().slice(0, 10);
    }
    if (/^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
      return dateStr.slice(0, 10);
    }
    return normalizeDateBR(dateStr) || undefined;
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

export const peIntegradoConnector = new PeIntegradoConnector();
