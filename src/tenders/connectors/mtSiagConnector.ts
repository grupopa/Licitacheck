/**
 * MT SIAG Connector — Mato Grosso state procurement portal.
 *
 * Base URL: https://aquisicoes.seplag.mt.gov.br/
 *
 * Extracts procurement notices from the SIAG/MT portal.
 * Uses HTTP requests + cheerio for HTML parsing.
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
import { normalizeDateBR, buildTenderFingerprint } from "../normalizer";
import { classifyTenderRelevance } from "../relevanceClassifier";

const log = createConnectorLogger("mt");

const BASE_URL = "https://aquisicoes.seplag.mt.gov.br/";
const LICITACOES_PATHS = [
  "licitacao/consulta",
  "licitacao",
  "editais",
  "processos"
];

export class MtSiagConnector implements TenderSourceConnector {
  id = "mt";
  name = "SIAG Mato Grosso";
  uf = "MT";
  type = "html" as const;
  baseUrl = BASE_URL;
  enabled = true;

  private resolvedUrl: string | null = null;

  async search(params: TenderSearchParams): Promise<TenderSearchResult[]> {
    log.info("starting html scrape", { dateFrom: params.dateFrom, dateTo: params.dateTo });

    // Discover the correct licitações page
    if (!this.resolvedUrl) {
      this.resolvedUrl = await this.discoverLicitacoesPage();
    }

    if (!this.resolvedUrl) {
      log.warn("could not find licitações page, using base URL");
      this.resolvedUrl = BASE_URL;
    }

    const results: TenderSearchResult[] = [];
    const maxPages = params.maxPages ?? tenderConfig.maxPagesPerSource;

    for (let page = 1; page <= maxPages; page++) {
      try {
        const html = await this.fetchPage(page);
        if (!html) break;

        const pageResults = this.parsePage(html);
        log.info("page processed", { page, rows: pageResults.length });

        if (pageResults.length === 0) break;
        results.push(...pageResults);

        await this.sleep(tenderConfig.rateLimitMs);
      } catch (err) {
        log.error("error fetching page", { page, error: String(err) });
        break;
      }
    }

    log.info("scrape completed", { totalFound: results.length });
    return results;
  }

  // ---------------------------------------------------------------------------
  // Page discovery
  // ---------------------------------------------------------------------------

  private async discoverLicitacoesPage(): Promise<string | null> {
    for (const path of LICITACOES_PATHS) {
      const url = `${BASE_URL}${path}`;
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);

        const response = await fetch(url, {
          method: "GET",
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; LicitaCheck/1.0)",
            Accept: "text/html"
          },
          signal: controller.signal,
          redirect: "follow"
        });
        clearTimeout(timeout);

        if (response.ok) {
          const text = await response.text();
          // Verify it's a page with procurement content
          if (this.looksLikeLicitacoesPage(text)) {
            log.info("discovered licitações page", { url });
            return url;
          }
        }
      } catch {
        // Try next path
      }
    }

    // Try the base URL itself
    try {
      const response = await fetch(BASE_URL, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; LicitaCheck/1.0)" }
      });
      if (response.ok) {
        const html = await response.text();
        const $ = cheerio.load(html);
        // Look for links to licitações pages
        const licitLink = $("a[href*=licitac], a[href*=edital], a[href*=processo]").first().attr("href");
        if (licitLink) {
          const resolved = licitLink.startsWith("http") ? licitLink : `${BASE_URL}${licitLink.replace(/^\//, "")}`;
          log.info("found licitações link on homepage", { url: resolved });
          return resolved;
        }
      }
    } catch {
      // Fall through
    }

    return null;
  }

  private looksLikeLicitacoesPage(html: string): boolean {
    const lower = html.toLowerCase();
    return (
      (lower.includes("licitaç") || lower.includes("licitac") || lower.includes("edital")) &&
      (lower.includes("objeto") || lower.includes("modalidade") || lower.includes("pregão") || lower.includes("pregao"))
    );
  }

  // ---------------------------------------------------------------------------
  // Fetching
  // ---------------------------------------------------------------------------

  private async fetchPage(page: number): Promise<string | null> {
    const separator = this.resolvedUrl!.includes("?") ? "&" : "?";
    const url = page === 1 ? this.resolvedUrl! : `${this.resolvedUrl}${separator}pagina=${page}&page=${page}`;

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
      clearTimeout(timeout);

      if (!response.ok) {
        log.error("http error", { status: response.status, page });
        return null;
      }

      return await response.text();
    } catch (err: unknown) {
      clearTimeout(timeout);
      if (err instanceof Error && err.name === "AbortError") {
        log.error("request timed out", { page });
        return null;
      }
      throw err;
    }
  }

  // ---------------------------------------------------------------------------
  // Parsing
  // ---------------------------------------------------------------------------

  private parsePage(html: string): TenderSearchResult[] {
    const $ = cheerio.load(html);
    const results: TenderSearchResult[] = [];

    // Strategy 1: Table rows
    $("table tbody tr, table tr").each((_, row) => {
      const cells = $(row).find("td");
      if (cells.length < 3) return;

      const result = this.parseTableRow($, cells, row);
      if (result) results.push(result);
    });

    // Strategy 2: Card/list items
    if (results.length === 0) {
      $(".card, .list-group-item, .item, [class*=licitac], [class*=edital]").each((_, el) => {
        const result = this.parseCardItem($, el);
        if (result) results.push(result);
      });
    }

    // Strategy 3: Generic div blocks with procurement-like content
    if (results.length === 0) {
      $("div, article, section").each((_, el) => {
        const text = $(el).text();
        if (text.length > 50 && text.length < 2000 && this.looksLikeLicitacoesPage(text)) {
          const result = this.parseGenericBlock($, el);
          if (result) results.push(result);
        }
      });
    }

    return results;
  }

  private parseTableRow(
    $: cheerio.CheerioAPI,
    cells: cheerio.Cheerio<Element>,
    row: Element
  ): TenderSearchResult | null {
    const texts: string[] = [];
    cells.each((_, cell) => { texts.push($(cell).text().trim()); });

    // Find the longest text as objeto
    let objeto = "";
    let orgao = "";
    let modalidade = "";
    let numero = "";
    let dataStr = "";

    for (const text of texts) {
      if (/\d{2}\/\d{2}\/\d{4}/.test(text) && !dataStr) {
        dataStr = text.match(/\d{2}\/\d{2}\/\d{4}/)![0]!;
      } else if (/preg[aã]o|concorr[eê]ncia|dispensa|tomada|convite|leil[aã]o/i.test(text) && !modalidade) {
        modalidade = text;
      } else if (/\d+\/\d{4}/.test(text) && !numero) {
        numero = text;
      } else if (text.length > objeto.length) {
        if (objeto && !orgao) orgao = objeto;
        objeto = text;
      }
    }

    if (!objeto || objeto.length < 10) return null;

    const link = $(row).find("a").first().attr("href");
    const processUrl = link
      ? link.startsWith("http") ? link : `${BASE_URL}${link.replace(/^\//, "")}`
      : undefined;

    const classification = classifyTenderRelevance(objeto);
    const normalizedDate = normalizeDateBR(dataStr) || undefined;

    const fingerprint = buildTenderFingerprint({
      sourceId: this.id,
      uf: "MT",
      orgao,
      modalidade,
      numero: numero.replace(/[^\d]/g, "").slice(0, 10),
      ano: this.extractAno(numero, normalizedDate),
      objeto,
      dataAbertura: normalizedDate
    });

    return {
      sourceId: this.id,
      sourceName: this.name,
      uf: "MT",
      portalUrl: this.resolvedUrl || BASE_URL,
      processUrl,
      orgao: orgao || undefined,
      modalidade: modalidade || undefined,
      numero: numero || undefined,
      objeto,
      dataAbertura: normalizedDate,
      detectedKeywords: classification.matchedKeywords,
      relevanceScore: classification.score,
      fingerprint
    };
  }

  private parseCardItem($: cheerio.CheerioAPI, el: Element): TenderSearchResult | null {
    const text = $(el).text().trim();
    if (text.length < 20) return null;

    const objeto = this.extractLabeledField(text, ["objeto", "descrição", "descricao"]) || text.slice(0, 500);
    const orgao = this.extractLabeledField(text, ["órgão", "orgao", "entidade", "unidade"]);
    const modalidade = this.extractLabeledField(text, ["modalidade"]);
    const numero = this.extractLabeledField(text, ["número", "numero", "nº", "processo"]);
    const dataStr = text.match(/\d{2}\/\d{2}\/\d{4}/)?.[0] || "";

    const link = $(el).find("a").first().attr("href");
    const processUrl = link
      ? link.startsWith("http") ? link : `${BASE_URL}${link.replace(/^\//, "")}`
      : undefined;

    const classification = classifyTenderRelevance(objeto);
    const normalizedDate = normalizeDateBR(dataStr) || undefined;

    const fingerprint = buildTenderFingerprint({
      sourceId: this.id,
      uf: "MT",
      orgao,
      modalidade,
      numero,
      ano: this.extractAno(numero || "", normalizedDate),
      objeto,
      dataAbertura: normalizedDate
    });

    return {
      sourceId: this.id,
      sourceName: this.name,
      uf: "MT",
      portalUrl: this.resolvedUrl || BASE_URL,
      processUrl,
      orgao: orgao || undefined,
      modalidade: modalidade || undefined,
      numero: numero || undefined,
      objeto,
      dataAbertura: normalizedDate,
      detectedKeywords: classification.matchedKeywords,
      relevanceScore: classification.score,
      fingerprint
    };
  }

  private parseGenericBlock($: cheerio.CheerioAPI, el: Element): TenderSearchResult | null {
    return this.parseCardItem($, el);
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private extractLabeledField(text: string, labels: string[]): string {
    for (const label of labels) {
      const regex = new RegExp(`${label}[:\\s]+([^\\n]{5,200})`, "i");
      const match = text.match(regex);
      if (match) return match[1]!.trim();
    }
    return "";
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

export const mtSiagConnector = new MtSiagConnector();
