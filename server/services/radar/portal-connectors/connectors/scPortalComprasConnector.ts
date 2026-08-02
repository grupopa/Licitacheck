/**
 * SC Portal de Compras Connector — HTML scraping connector for Santa Catarina.
 *
 * Base URL: https://sistemas.sc.gov.br/sea/portaldecompras/processos_publicados_portal.asp
 *
 * Extracts published procurement processes awaiting opening.
 * Uses HTTP requests + cheerio for HTML parsing.
 * Falls back to browser automation if session/cookie issues arise.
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
import { classifyTenderRelevance, MINING_ENVIRONMENTAL_KEYWORDS } from "../relevanceClassifier";

const log = createConnectorLogger("sc");

const OLD_PORTAL_URL = "https://sistemas.sc.gov.br/sea/portaldecompras/processos_publicados_portal.asp";
const NEW_PORTAL_URL = "https://compras.sc.gov.br";
const BASE_URL = OLD_PORTAL_URL; // Still scrape from old portal for listing, but links go to new portal

export class ScPortalComprasConnector implements TenderSourceConnector {
  id = "sc";
  name = "Portal de Compras Santa Catarina";
  uf = "SC";
  type = "html" as const;
  baseUrl = BASE_URL;
  enabled = true;

  async search(params: TenderSearchParams): Promise<TenderSearchResult[]> {
    const results: TenderSearchResult[] = [];
    const maxPages = params.maxPages ?? tenderConfig.maxPagesPerSource;

    log.info("starting html scrape", { maxPages });

    let page = 1;
    let hasMore = true;

    while (page <= maxPages && hasMore) {
      try {
        const html = await this.fetchPage(page);
        if (!html) {
          log.warn("empty response", { page });
          break;
        }

        const pageResults = this.parsePage(html, page);
        log.info("page processed", { page, rows: pageResults.length });

        if (pageResults.length === 0) {
          hasMore = false;
          break;
        }

        results.push(...pageResults);
        page++;

        // Rate limit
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
  // Private methods
  // ---------------------------------------------------------------------------

  private async fetchPage(page: number): Promise<string | null> {
    const url = page === 1 ? BASE_URL : `${BASE_URL}?pagina=${page}`;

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
        log.error("http error", { status: response.status, page });
        return null;
      }

      // SC portal uses iso-8859-1 encoding
      const buffer = await response.arrayBuffer();
      const decoder = new TextDecoder("iso-8859-1");
      return decoder.decode(buffer);
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") {
        log.error("request timed out", { page });
        return null;
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  private parsePage(html: string, pageNum: number): TenderSearchResult[] {
    const $ = cheerio.load(html);
    const results: TenderSearchResult[] = [];

    // SC portal uses rows with class 'linealterna' or 'linenormal' for data
    const dataRows = $("tr.linealterna, tr.linenormal").toArray();

    for (const row of dataRows) {
      const cells = $(row).find("td");
      if (cells.length < 4) continue;

      const result = this.parseDataRow($, row, cells);
      if (result) results.push(result);
    }

    // Fallback: try all table rows with enough cells
    if (results.length === 0) {
      $("table tr").each((_, row) => {
        const cells = $(row).find("td");
        if (cells.length >= 4) {
          const result = this.parseGenericRow($, cells);
          if (result) results.push(result);
        }
      });
    }

    return results;
  }

  private parseDataRow(
    $: cheerio.CheerioAPI,
    row: Element,
    cells: cheerio.Cheerio<Element>
  ): TenderSearchResult | null {
    // SC portal structure: [Número/link] [Modalidade] [Órgão] [Objeto] [Data]
    const cell0 = $(cells[0]);
    const cell1 = $(cells[1]);
    const cell2 = $(cells[2]);
    const cell3 = $(cells[3]);
    const cell4 = cells.length > 4 ? $(cells[4]) : null;

    // Extract número and link from first cell
    const link = cell0.find("a").first();
    const numero = link.text().trim() || cell0.text().trim();
    // Map old editais.sc.gov.br links to new compras.sc.gov.br
    const rawHref = link.attr("href") || undefined;
    const processUrl = rawHref
      ? rawHref.replace(/editais\.sc\.gov\.br\/governo\/ge\/usu_edital\.asp\?nuedital=([^&]+)&cdorgao=(.+)/,
          `${NEW_PORTAL_URL}/processo?edital=$1&orgao=$2`)
        .replace(/http:\/\//, "https://")
      : undefined;

    // Modalidade
    const modalidade = cell1.text().replace(/<br\s*\/?>/gi, " ").trim()
      .replace(/\(.*?\)/g, "").trim();

    // Órgão — often in <b> tag with title attribute on a div
    const orgaoTitle = cell2.find("[title]").attr("title");
    const orgaoShort = cell2.find("b").text().trim();
    const orgao = orgaoTitle || orgaoShort;

    // Objeto — in cell 3, often has a title attribute with full text
    const objetoTitle = cell3.find("[title]").attr("title");
    const objetoText = cell3.text().trim();
    const objeto = (objetoTitle || objetoText).replace(/\s+/g, " ").trim();

    // Data abertura — in cell 4 or last cell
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
      portalUrl: BASE_URL,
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

  private parseGenericRow(
    $: cheerio.CheerioAPI,
    cells: cheerio.Cheerio<Element>
  ): TenderSearchResult | null {
    // Extract text from cells — typical SC portal structure:
    // [Processo/Número] [Órgão] [Modalidade] [Objeto] [Data Abertura] [Documentos]
    const textsRaw: string[] = [];
    cells.each((_, cell) => {
      textsRaw.push($(cell).text().trim());
    });

    // Try to identify fields by position and content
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
        // Map old editais.sc.gov.br links to new portal
      const mappedHref = href.replace(/editais\.sc\.gov\.br\/governo\/ge\/usu_edital\.asp\?nuedital=([^&]+)&cdorgao=(.+)/,
        `${NEW_PORTAL_URL}/processo?edital=$1&orgao=$2`);
      processUrl = mappedHref.startsWith("http") ? mappedHref : `${NEW_PORTAL_URL}/processo?q=${encodeURIComponent(mappedHref)}`;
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
      portalUrl: BASE_URL,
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

  private parseItemDiv(
    $: cheerio.CheerioAPI,
    item: cheerio.Cheerio<Element>
  ): TenderSearchResult | null {
    const text = item.text().trim();
    if (!text) return null;

    // Try to extract structured data from div content
    const objeto = this.extractField(text, ["objeto", "descrição", "descricao"]) || text.slice(0, 500);
    const orgao = this.extractField(text, ["órgão", "orgao", "entidade"]);
    const modalidade = this.extractField(text, ["modalidade"]);
    const numero = this.extractField(text, ["número", "numero", "processo"]);
    const dataStr = this.extractField(text, ["abertura", "data"]);

    const link = item.find("a").first().attr("href");
    const processUrl = link
      ? (link.includes("editais.sc.gov.br")
          ? link.replace(/editais\.sc\.gov\.br\/governo\/ge\/usu_edital\.asp\?nuedital=([^&]+)&cdorgao=(.+)/,
              `${NEW_PORTAL_URL}/processo?edital=$1&orgao=$2`)
          : link.startsWith("http") ? link : `${NEW_PORTAL_URL}${link}`)
      : undefined;

    const classification = classifyTenderRelevance(objeto);
    const normalizedDate = normalizeDateBR(dataStr || "") || undefined;

    const fingerprint = buildTenderFingerprint({
      sourceId: this.id,
      uf: "SC",
      orgao,
      modalidade,
      numero: this.extractNumero(numero || ""),
      ano: this.extractAno(numero || "", normalizedDate),
      objeto,
      dataAbertura: normalizedDate
    });

    return {
      sourceId: this.id,
      sourceName: this.name,
      uf: "SC",
      portalUrl: BASE_URL,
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

  private extractField(text: string, labels: string[]): string {
    for (const label of labels) {
      const regex = new RegExp(`${label}[:\\s]+([^\\n]+)`, "i");
      const match = text.match(regex);
      if (match) return match[1]!.trim();
    }
    return "";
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
