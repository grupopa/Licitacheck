/**
 * MG Compras Connector — Minas Gerais state procurement portal.
 *
 * Base URL: https://compras.mg.gov.br
 *
 * WordPress site. Licitações are published as posts under /licitacao/ category.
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

const log = createConnectorLogger("mg");

const BASE_URL = "https://compras.mg.gov.br";
const LICITACOES_PATHS = [
  "/licitacao/",
  "/category/licitacao/",
  "/acesso-a-informacoes/consultas/",
  "/editais/",
  "/processos-licitatorios/"
];

export class MgComprasConnector implements TenderSourceConnector {
  id = "mg";
  name = "Portal de Compras Minas Gerais";
  uf = "MG";
  type = "html" as const;
  baseUrl = BASE_URL;
  enabled = true;

  private resolvedUrl: string | null = null;

  async search(params: TenderSearchParams): Promise<TenderSearchResult[]> {
    log.info("starting html scrape", { dateFrom: params.dateFrom, dateTo: params.dateTo });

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
        // Try next path
      }
    }

    // Try portal.compras.mg.gov.br as alternative
    try {
      const altUrl = "https://portal.compras.mg.gov.br";
      const response = await fetch(altUrl, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; LicitaCheck/1.0)" }
      });
      if (response.ok) {
        const html = await response.text();
        if (this.hasLicitacaoContent(html)) {
          log.info("discovered portal.compras.mg.gov.br", {});
          return altUrl;
        }
      }
    } catch {
      // Fall through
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
          const resolved = link.startsWith("http") ? link : `${BASE_URL}${link}`;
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
    // WordPress-style pagination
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
        if (response.status === 404 && page > 1) return null;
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

    // Strategy 1: WordPress post entries
    $("article, .post, .entry, .hentry, .type-post").each((_, el) => {
      const result = this.parsePostEntry($, el);
      if (result) results.push(result);
    });

    // Strategy 2: Table rows
    if (results.length === 0) {
      $("table tbody tr, table tr").each((_, row) => {
        const cells = $(row).find("td");
        if (cells.length < 3) return;
        const result = this.parseTableRow($, cells, row);
        if (result) results.push(result);
      });
    }

    // Strategy 3: Card/list items
    if (results.length === 0) {
      $(".card, .list-group-item, .item, [class*=licitac], [class*=edital]").each((_, el) => {
        const result = this.parseCardItem($, el);
        if (result) results.push(result);
      });
    }

    // Strategy 4: Generic divs with procurement content
    if (results.length === 0) {
      $("div.content, div.entry-content, section").each((_, el) => {
        const text = $(el).text();
        if (text.length > 50 && text.length < 2000 && this.hasLicitacaoContent(text)) {
          const result = this.parseCardItem($, el);
          if (result) results.push(result);
        }
      });
    }

    return results;
  }

  private parsePostEntry($: cheerio.CheerioAPI, el: Element): TenderSearchResult | null {
    const title = $(el).find("h1, h2, h3, .entry-title, .post-title").first().text().trim();
    const content = $(el).find(".entry-content, .post-content, .excerpt, p").text().trim();
    const fullText = `${title} ${content}`.trim();

    if (fullText.length < 20) return null;
    if (!this.looksLikeProcurementEntry(fullText)) return null;

    const objeto = content.length > 20 ? content.slice(0, 500) : title;
    const link = $(el).find("a").first().attr("href");
    const processUrl = link || undefined;

    const dateEl = $(el).find("time, .date, .post-date, .entry-date").first();
    const dateStr = dateEl.attr("datetime") || dateEl.text().trim();
    const normalizedDate = normalizeDateBR(dateStr) || undefined;

    const modalidade = this.extractModalidade(title) || this.extractModalidade(content);
    const numero = this.extractNumero(title) || this.extractNumero(content);

    const classification = classifyTenderRelevance(objeto);

    const fingerprint = buildTenderFingerprint({
      sourceId: this.id,
      uf: "MG",
      orgao: "",
      modalidade,
      numero,
      ano: this.extractAno(numero, normalizedDate),
      objeto,
      dataAbertura: normalizedDate
    });

    return {
      sourceId: this.id,
      sourceName: this.name,
      uf: "MG",
      portalUrl: this.resolvedUrl || BASE_URL,
      processUrl,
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
      ? link.startsWith("http") ? link : `${BASE_URL}${link}`
      : undefined;

    const classification = classifyTenderRelevance(objeto);
    const normalizedDate = normalizeDateBR(dataStr) || undefined;

    const fingerprint = buildTenderFingerprint({
      sourceId: this.id,
      uf: "MG",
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
      uf: "MG",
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
      ? link.startsWith("http") ? link : `${BASE_URL}${link}`
      : undefined;

    const classification = classifyTenderRelevance(objeto);
    const normalizedDate = normalizeDateBR(dataStr) || undefined;

    const fingerprint = buildTenderFingerprint({
      sourceId: this.id,
      uf: "MG",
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
      uf: "MG",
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

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private looksLikeProcurementEntry(text: string): boolean {
    const lower = text.toLowerCase();
    return (
      /preg[aã]o|concorr[eê]ncia|dispensa|tomada de pre[cç]os|licit|edital|contrata[cç]/i.test(lower) ||
      /\d{1,5}\/\d{4}/.test(text)
    );
  }

  private extractLabeledField(text: string, labels: string[]): string {
    for (const label of labels) {
      const regex = new RegExp(`${label}[:\\s]+([^\\n]{5,200})`, "i");
      const match = text.match(regex);
      if (match) return match[1]!.trim();
    }
    return "";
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

export const mgComprasConnector = new MgComprasConnector();
