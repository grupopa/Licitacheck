/**
 * RJ SIGA Connector — Rio de Janeiro state procurement portal.
 *
 * Strategy: HTTP scraper
 * - GET the search form page
 * - POST to /EditaisLicitacoes/listar.action with form parameters
 * - Parse the HTML table response
 *
 * No login required.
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
import { buildTenderFingerprint, normalizeDateBR } from "../normalizer";
import { classifyTenderRelevance } from "../relevanceClassifier";
import { stripHtmlToText } from "@/lib/text";

const log = createConnectorLogger("rj");

const BASE_URL = "https://www.compras.rj.gov.br";
const SEARCH_URL = `${BASE_URL}/EditaisLicitacoes/listar.action`;

export class RjSigaConnector implements TenderSourceConnector {
  id = "rj";
  name = "SIGA RJ";
  uf = "RJ";
  type = "html" as const;
  baseUrl = BASE_URL;
  enabled = true;

  async search(params: TenderSearchParams): Promise<TenderSearchResult[]> {
    log.info("starting RJ SIGA search", { dateFrom: params.dateFrom, dateTo: params.dateTo });

    const results: TenderSearchResult[] = [];
    const maxPages = params.maxPages ?? tenderConfig.maxPagesPerSource;

    for (let page = 1; page <= maxPages; page++) {
      const pageResults = await this.fetchPage(page, params);
      if (pageResults.length === 0) break;
      results.push(...pageResults);
      if (pageResults.length < 10) break;
      await this.sleep(tenderConfig.rateLimitMs);
    }

    const seen = new Set<string>();
    const deduped = results.filter((item) => {
      if (seen.has(item.fingerprint)) return false;
      seen.add(item.fingerprint);
      return true;
    });

    log.info("RJ SIGA search completed", { totalFound: deduped.length });
    return deduped;
  }

  private async fetchPage(page: number, params: TenderSearchParams): Promise<TenderSearchResult[]> {
    const formData = new URLSearchParams();
    formData.set("filtro.statusEdital", "1"); // Em andamento
    formData.set("filtro.numeroEdital", "");
    formData.set("filtro.objetoLic", params.keywords?.join(" ") ?? "");
    formData.set("filtro.modalidade", "");
    formData.set("filtro.dataInicioPublicacao", params.dateFrom ?? "");
    formData.set("filtro.dataFimPublicacao", params.dateTo ?? "");
    formData.set("filtro.dataInicioSessao", "");
    formData.set("filtro.dataFimSessao", "");
    formData.set("filtro.orgao", "");
    formData.set("filtro.unidadeGestora", "");
    formData.set("filtro.municipio", "");
    formData.set("filtro.modoDisputa", "");
    formData.set("pagina", String(page));
    formData.set("quantidadeRegistros", "20");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), tenderConfig.browserTimeoutMs);

    try {
      const response = await fetch(SEARCH_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "text/html,application/xhtml+xml",
          "User-Agent": "Mozilla/5.0 (compatible; LicitaCheck/1.0)",
          Referer: `${BASE_URL}/EditaisLicitacoes/buscar.action`
        },
        body: formData.toString(),
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (!response.ok) {
        log.warn("RJ SIGA HTTP error", { status: response.status, page });
        return [];
      }

      const html = await response.text();
      return this.parseHtml(html);
    } catch (err) {
      clearTimeout(timeout);
      log.warn("RJ SIGA fetch failed", { page, error: String(err) });
      return [];
    }
  }

  private parseHtml(html: string): TenderSearchResult[] {
    const $ = cheerio.load(html);
    const results: TenderSearchResult[] = [];

    // The SIGA portal renders results in table rows
    $("table tbody tr, .resultado-item, tr[class*='resultado']").each((_, row) => {
      const cells = $(row).find("td");
      if (cells.length < 4) return;

      const values = cells.toArray().map((cell) => stripHtmlToText($(cell).html() ?? "").trim());

      // Try to identify fields by content patterns
      const edital = values[0] ?? "";
      const modalidade = values[1] ?? "";
      const orgao = values[2] ?? "";
      const objeto = values.find((v) => v.length > 30) ?? values[3] ?? "";
      const dateCandidate = values.find((v) => /\d{2}\/\d{2}\/\d{4}/.test(v)) ?? "";
      const dataPublicacao = normalizeDateBR(dateCandidate) ?? undefined;

      // Extract link
      const link = $(row).find("a[href]").first().attr("href");
      const processUrl = link
        ? link.startsWith("http") ? link : `${BASE_URL}${link.startsWith("/") ? "" : "/"}${link}`
        : undefined;

      if (!objeto || objeto.length < 8) return;

      const classification = classifyTenderRelevance(objeto);
      const numero = this.extractNumero(edital || values.join(" "));

      const fingerprint = buildTenderFingerprint({
        sourceId: this.id,
        uf: "RJ",
        orgao,
        modalidade,
        numero,
        ano: this.extractAno(numero, dataPublicacao),
        objeto,
        dataAbertura: dataPublicacao
      });

      results.push({
        sourceId: this.id,
        sourceName: this.name,
        uf: "RJ",
        portalUrl: BASE_URL,
        processUrl,
        orgao: orgao || undefined,
        modalidade: modalidade || undefined,
        numero: numero || undefined,
        objeto,
        dataPublicacao,
        detectedKeywords: classification.matchedKeywords,
        relevanceScore: classification.score,
        fingerprint
      });
    });

    return results;
  }

  private extractNumero(value: string): string {
    const match = value.match(/([A-Z]{0,4}\s*\d{1,6}\/\d{4})/i) ?? value.match(/(\d{1,6}\/\d{4})/);
    return match?.[1]?.trim() ?? value.trim();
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

export const rjSigaConnector = new RjSigaConnector();
