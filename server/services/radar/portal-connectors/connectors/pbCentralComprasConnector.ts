/**
 * PB Central de Compras Connector — Paraíba state procurement portal.
 *
 * Primary: SEGC API at https://segc.sead.pb.gov.br/api/public/v1/licitacoes/
 * Fallback: Lotus Notes SGC at centraldecompras.pb.gov.br
 *
 * The SEGC is a Vue.js SPA backed by a REST API (Spring Boot paginated).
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

const log = createConnectorLogger("pb");

const SEGC_API_BASE = "https://segc.sead.pb.gov.br/api/public/v1/licitacoes";
const PORTAL_URL = "https://centraldecompras.pb.gov.br";
const SEGC_PORTAL = "https://segc.sead.pb.gov.br/licitacao-pub/#/consulta-licitacoes";

interface SegcLicitacao {
  id?: number;
  numero?: string;
  objeto?: string;
  orgao?: string;
  nomeOrgao?: string;
  modalidade?: string;
  nomeModalidade?: string;
  situacao?: string;
  dataAbertura?: string;
  dataPublicacao?: string;
  valorEstimado?: number;
  [key: string]: unknown;
}

interface SegcPageResponse {
  content?: SegcLicitacao[];
  totalElements?: number;
  totalPages?: number;
  number?: number;
  size?: number;
}

export class PbCentralComprasConnector implements TenderSourceConnector {
  id = "pb";
  name = "Central de Compras Paraíba";
  uf = "PB";
  type = "api" as const;
  baseUrl = PORTAL_URL;
  enabled = true;

  async search(params: TenderSearchParams): Promise<TenderSearchResult[]> {
    log.info("starting SEGC API search", { dateFrom: params.dateFrom, dateTo: params.dateTo });

    const results: TenderSearchResult[] = [];
    const maxPages = params.maxPages ?? tenderConfig.maxPagesPerSource;

    // Try SEGC API first
    const apiResults = await this.fetchFromSegcApi(maxPages);
    if (apiResults.length > 0) {
      results.push(...apiResults);
      log.info("SEGC API search completed", { totalFound: results.length });
      return results;
    }

    // Fallback: try the old Lotus Notes SGC
    log.info("SEGC API unavailable, trying fallback SGC");
    const fallbackResults = await this.fetchFromSgcFallback();
    results.push(...fallbackResults);

    log.info("scrape completed", { totalFound: results.length });
    return results;
  }

  // ---------------------------------------------------------------------------
  // SEGC REST API (primary)
  // ---------------------------------------------------------------------------

  private async fetchFromSegcApi(maxPages: number): Promise<TenderSearchResult[]> {
    const results: TenderSearchResult[] = [];
    const pageSize = 20;

    for (let page = 0; page < maxPages; page++) {
      try {
        const url = `${SEGC_API_BASE}?page=${page}&size=${pageSize}&sort=dataAbertura,desc`;

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 15000);

        const response = await fetch(url, {
          headers: {
            Accept: "application/json",
            "User-Agent": "Mozilla/5.0 (compatible; LicitaCheck/1.0)",
            Origin: "https://segc.sead.pb.gov.br",
            Referer: SEGC_PORTAL
          },
          signal: controller.signal
        });
        clearTimeout(timeout);

        if (!response.ok) {
          log.warn("SEGC API returned error", { status: response.status, page });
          break;
        }

        const data: SegcPageResponse = await response.json();
        if (!data.content || data.content.length === 0) break;

        log.info("SEGC API page fetched", { page, items: data.content.length, total: data.totalElements });

        for (const item of data.content) {
          const result = this.mapSegcItem(item);
          if (result) results.push(result);
        }

        // Stop if we've reached the last page
        if (data.totalPages !== undefined && page >= data.totalPages - 1) break;

        await this.sleep(tenderConfig.rateLimitMs);
      } catch (err) {
        log.warn("SEGC API error", { page, error: String(err) });
        break;
      }
    }

    return results;
  }

  private mapSegcItem(item: SegcLicitacao): TenderSearchResult | null {
    const objeto = item.objeto || "";
    if (!objeto || objeto.length < 5) return null;

    const orgao = item.nomeOrgao || item.orgao || "";
    const modalidade = item.nomeModalidade || item.modalidade || "";
    const numero = item.numero || "";
    const dataAbertura = item.dataAbertura
      ? this.normalizeApiDate(item.dataAbertura)
      : undefined;
    const dataPublicacao = item.dataPublicacao
      ? this.normalizeApiDate(item.dataPublicacao)
      : undefined;

    const classification = classifyTenderRelevance(objeto);

    const fingerprint = buildTenderFingerprint({
      sourceId: this.id,
      uf: "PB",
      orgao,
      modalidade,
      numero,
      ano: this.extractAno(numero, dataAbertura),
      objeto,
      dataAbertura
    });

    return {
      sourceId: this.id,
      sourceName: this.name,
      uf: "PB",
      portalUrl: SEGC_PORTAL,
      processUrl: item.id ? `${SEGC_PORTAL}/${item.id}` : undefined,
      orgao: orgao || undefined,
      modalidade: modalidade || undefined,
      numero: numero || undefined,
      objeto,
      dataAbertura,
      dataPublicacao,
      valorEstimado: typeof item.valorEstimado === 'number' ? item.valorEstimado : undefined,
      detectedKeywords: classification.matchedKeywords,
      relevanceScore: classification.score,
      fingerprint
    };
  }

  // ---------------------------------------------------------------------------
  // SGC Fallback (Lotus Notes / Domino)
  // ---------------------------------------------------------------------------

  private async fetchFromSgcFallback(): Promise<TenderSearchResult[]> {
    const results: TenderSearchResult[] = [];
    const url = `${PORTAL_URL}/appls/ccompras/central.nsf/(auxCriarVisualizaoAta)?OpenAgent`;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);

      const response = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; LicitaCheck/1.0)",
          Accept: "text/html"
        },
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (!response.ok) {
        log.warn("SGC fallback returned error", { status: response.status });
        return results;
      }

      const html = await response.text();
      const $ = cheerio.load(html);

      $("table tr").each((_, row) => {
        const cells = $(row).find("td");
        if (cells.length < 3) return;

        const texts: string[] = [];
        cells.each((__, cell) => { texts.push($(cell).text().trim()); });

        let objeto = "";
        let orgao = "";
        let numero = "";
        let dataStr = "";

        for (const text of texts) {
          if (/\d{2}\/\d{2}\/\d{4}/.test(text) && !dataStr) {
            dataStr = text.match(/\d{2}\/\d{2}\/\d{4}/)![0]!;
          } else if (/\d+\/\d{4}/.test(text) && !numero) {
            numero = text;
          } else if (text.length > objeto.length) {
            if (objeto && !orgao) orgao = objeto;
            objeto = text;
          }
        }

        if (!objeto || objeto.length < 10) return;

        const link = $(row).find("a").first().attr("href");
        const processUrl = link
          ? link.startsWith("http") ? link : `${PORTAL_URL}${link.startsWith("/") ? "" : "/"}${link}`
          : undefined;

        const classification = classifyTenderRelevance(objeto);
        const normalizedDate = normalizeDateBR(dataStr) || undefined;

        const fingerprint = buildTenderFingerprint({
          sourceId: this.id,
          uf: "PB",
          orgao,
          modalidade: "",
          numero,
          ano: this.extractAno(numero, normalizedDate),
          objeto,
          dataAbertura: normalizedDate
        });

        results.push({
          sourceId: this.id,
          sourceName: this.name,
          uf: "PB",
          portalUrl: PORTAL_URL,
          processUrl,
          orgao: orgao || undefined,
          numero: numero || undefined,
          objeto,
          dataAbertura: normalizedDate,
          detectedKeywords: classification.matchedKeywords,
          relevanceScore: classification.score,
          fingerprint
        });
      });
    } catch (err) {
      log.warn("SGC fallback error", { error: String(err) });
    }

    return results;
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private normalizeApiDate(dateStr: string): string | undefined {
    // API may return ISO format (2026-05-15T10:00:00) or BR format (15/05/2026)
    if (dateStr.includes("T") || /^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
      return dateStr.slice(0, 10); // YYYY-MM-DD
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

export const pbCentralComprasConnector = new PbCentralComprasConnector();
