/**
 * RO SUPEL Connector — Rondônia state procurement portal.
 *
 * Base URL: https://rondonia.ro.gov.br/supel/
 *
 * Extracts procurement notices/publications from SUPEL.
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

const log = createConnectorLogger("ro");

const BASE_URL = "https://rondonia.ro.gov.br/supel/";
const LICITACOES_PATHS = [
  "licitacoes",
  "licitacoes-em-andamento",
  "editais",
  "avisos-de-licitacao",
  "pregao-eletronico"
];

export class RoSupelConnector implements TenderSourceConnector {
  id = "ro";
  name = "SUPEL Rondônia";
  uf = "RO";
  type = "html" as const;
  baseUrl = BASE_URL;
  enabled = true;

  private resolvedUrl: string | null = null;

  async search(params: TenderSearchParams): Promise<TenderSearchResult[]> {
    log.info("starting html scrape", { dateFrom: params.dateFrom, dateTo: params.dateTo });

    // Discover the licitações page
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
    // Try known paths
    for (const path of LICITACOES_PATHS) {
      const url = `${BASE_URL}${path}/`;
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);

        const response = await fetch(url, {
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
          if (this.hasLicitacaoContent(text)) {
            log.info("discovered licitações page", { url });
            return url;
          }
        }
      } catch {
        // Try next
      }
    }

    // Scan homepage for links
    try {
      const response = await fetch(BASE_URL, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; LicitaCheck/1.0)" }
      });
      if (response.ok) {
        const html = await response.text();
        const $ = cheerio.load(html);
        const link = $("a[href*=licitac], a[href*=edital], a[href*=pregao]").first().attr("href");
        if (link) {
          const resolved = link.startsWith("http") ? link : `${BASE_URL}${link.replace(/^\//, "")}`;
          log.info("found licitações link on homepage", { url: resolved });
          return resolved;
        }
      }
    } catch {
      // Fall through
    }

    return null;
  }

  private hasLicitacaoContent(html: string): boolean {
    const lower = html.toLowerCase();
    return (
      (lower.includes("licitaç") || lower.includes("licitac") || lower.includes("pregão") || lower.includes("pregao")) &&
      (lower.includes("objeto") || lower.includes("edital") || lower.includes("abertura"))
    );
  }

  // ---------------------------------------------------------------------------
  // Fetching
  // ---------------------------------------------------------------------------

  private async fetchPage(page: number): Promise<string | null> {
    // WordPress-style pagination (common for .gov.br sites)
    const url = page === 1 ? this.resolvedUrl! : `${this.resolvedUrl}page/${page}/`;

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
        if (response.status === 404 && page > 1) return null; // No more pages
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

    // Strategy 1: WordPress post entries (common for SUPEL)
    $("article, .post, .entry, .hentry, .type-post").each((_, el) => {
      const result = this.parsePostEntry($, el);
      if (result) results.push(result);
    });

    // Strategy 2: Table rows
    if (results.length === 0) {
      $("table tbody tr, table tr").each((_, row) => {
        const cells = $(row).find("td");
        if (cells.length < 2) return;
        const result = this.parseTableRow($, cells, row);
        if (result) results.push(result);
      });
    }

    // Strategy 3: List items with links
    if (results.length === 0) {
      $("ul li, .list-item, .licitacao-item").each((_, el) => {
        const result = this.parseListItem($, el);
        if (result) results.push(result);
      });
    }

    return results;
  }

  private parsePostEntry($: cheerio.CheerioAPI, el: Element): TenderSearchResult | null {
    const title = $(el).find("h1, h2, h3, .entry-title, .post-title").first().text().trim();
    const content = $(el).find(".entry-content, .post-content, .excerpt, p").text().trim();
    const fullText = `${title} ${content}`.trim();

    if (fullText.length < 20) return null;

    // Check if this looks like a procurement post (relaxed check for individual entries)
    if (!this.looksLikeProcurementEntry(fullText)) return null;

    const objeto = content.length > 20 ? content.slice(0, 500) : title;
    const link = $(el).find("a").first().attr("href");
    const processUrl = link || undefined;

    // Extract date from post metadata
    const dateEl = $(el).find("time, .date, .post-date, .entry-date").first();
    const dateStr = dateEl.attr("datetime") || dateEl.text().trim();
    const normalizedDate = normalizeDateBR(dateStr) || undefined;

    // Try to extract structured info from title/content
    const modalidade = this.extractModalidade(title) || this.extractModalidade(content);
    const numero = this.extractNumero(title) || this.extractNumero(content);

    const classification = classifyTenderRelevance(objeto);

    const fingerprint = buildTenderFingerprint({
      sourceId: this.id,
      uf: "RO",
      orgao: "SUPEL-RO",
      modalidade,
      numero,
      ano: this.extractAno(numero || "", normalizedDate),
      objeto,
      dataAbertura: normalizedDate
    });

    return {
      sourceId: this.id,
      sourceName: this.name,
      uf: "RO",
      portalUrl: this.resolvedUrl || BASE_URL,
      processUrl,
      orgao: "SUPEL-RO",
      modalidade: modalidade || undefined,
      numero: numero || undefined,
      objeto,
      dataPublicacao: normalizedDate,
      detectedKeywords: classification.matchedKeywords,
      relevanceScore: classification.score,
      fingerprint
    };
  }

  private parseTableRow(
    $: cheerio.CheerioAPI,
    cells: cheerio.Cheerio<Element>,
    row: Element
  ): TenderSearchResult | null {
    const texts: string[] = [];
    cells.each((_, cell) => { texts.push($(cell).text().trim()); });

    // Find longest text as objeto
    let objeto = "";
    for (const t of texts) {
      if (t.length > objeto.length) objeto = t;
    }

    if (!objeto || objeto.length < 15) return null;

    const link = $(row).find("a").first().attr("href");
    const processUrl = link
      ? link.startsWith("http") ? link : `https://rondonia.ro.gov.br${link}`
      : undefined;

    const dateStr = texts.find((t) => /\d{2}\/\d{2}\/\d{4}/.test(t)) || "";
    const normalizedDate = normalizeDateBR(dateStr.match(/\d{2}\/\d{2}\/\d{4}/)?.[0] || "") || undefined;
    const modalidade = this.extractModalidade(texts.join(" "));
    const numero = this.extractNumero(texts.join(" "));

    const classification = classifyTenderRelevance(objeto);

    const fingerprint = buildTenderFingerprint({
      sourceId: this.id,
      uf: "RO",
      orgao: "SUPEL-RO",
      modalidade,
      numero,
      ano: this.extractAno(numero || "", normalizedDate),
      objeto,
      dataAbertura: normalizedDate
    });

    return {
      sourceId: this.id,
      sourceName: this.name,
      uf: "RO",
      portalUrl: this.resolvedUrl || BASE_URL,
      processUrl,
      orgao: "SUPEL-RO",
      modalidade: modalidade || undefined,
      numero: numero || undefined,
      objeto,
      dataAbertura: normalizedDate,
      detectedKeywords: classification.matchedKeywords,
      relevanceScore: classification.score,
      fingerprint
    };
  }

  private parseListItem($: cheerio.CheerioAPI, el: Element): TenderSearchResult | null {
    const text = $(el).text().trim();
    if (text.length < 20) return null;
    if (!this.hasLicitacaoContent(text)) return null;

    const link = $(el).find("a").first().attr("href");
    const processUrl = link
      ? link.startsWith("http") ? link : `https://rondonia.ro.gov.br${link}`
      : undefined;

    const classification = classifyTenderRelevance(text);
    const dateMatch = text.match(/\d{2}\/\d{2}\/\d{4}/);
    const normalizedDate = normalizeDateBR(dateMatch?.[0] || "") || undefined;
    const modalidade = this.extractModalidade(text);
    const numero = this.extractNumero(text);

    const fingerprint = buildTenderFingerprint({
      sourceId: this.id,
      uf: "RO",
      orgao: "SUPEL-RO",
      modalidade,
      numero,
      ano: this.extractAno(numero || "", normalizedDate),
      objeto: text.slice(0, 500),
      dataAbertura: normalizedDate
    });

    return {
      sourceId: this.id,
      sourceName: this.name,
      uf: "RO",
      portalUrl: this.resolvedUrl || BASE_URL,
      processUrl,
      orgao: "SUPEL-RO",
      modalidade: modalidade || undefined,
      numero: numero || undefined,
      objeto: text.slice(0, 500),
      dataAbertura: normalizedDate,
      detectedKeywords: classification.matchedKeywords,
      relevanceScore: classification.score,
      fingerprint
    };
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  /**
   * Relaxed check for individual post entries.
   * A post is considered procurement-related if it mentions any procurement term
   * (pregão, contratação, licitação, edital, etc.) or contains a number pattern like 001/2026.
   */
  private looksLikeProcurementEntry(text: string): boolean {
    const lower = text.toLowerCase();
    return (
      /preg[aã]o|concorr[eê]ncia|dispensa|tomada de pre[cç]os|licit|edital|contrata[cç]/i.test(lower) ||
      /\d{1,5}\/\d{4}/.test(text)
    );
  }

  private extractModalidade(text: string): string {
    const match = text.match(/(?:pregão|pregao|concorrência|concorrencia|dispensa|tomada de preços|tomada de precos|convite|leilão|leilao|chamamento)/i);
    return match ? match[0] : "";
  }

  private extractNumero(text: string): string {
    const match = text.match(/(?:n[°ºo.]?\s*)?(\d{1,5}\/\d{4})/i);
    return match ? match[1]! : "";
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

export const roSupelConnector = new RoSupelConnector();
