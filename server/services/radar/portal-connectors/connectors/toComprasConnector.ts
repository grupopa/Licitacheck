/**
 * TO Compras Connector — Tocantins state procurement portal.
 *
 * Scrapes the public SIGA pages for compras abertas/encerradas and the portal pages.
 */

import * as cheerio from "cheerio";
import type { Element } from "domhandler";

import type { TenderSourceConnector, TenderSearchParams, TenderSearchResult } from "../types";
import { tenderConfig } from "../config";
import { createConnectorLogger } from "../logger";
import { buildTenderFingerprint, normalizeDateBR, normalizeText } from "../normalizer";
import { classifyTenderRelevance } from "../relevanceClassifier";
import { stripHtmlToText } from "@/lib/text";

const log = createConnectorLogger("to");

const BASE_URL = "https://portaldecompras.to.gov.br";
const OPEN_URL = "http://www.siga.to.gov.br/sgc/faces/pub/sgc/cdiretas/PropostaFornecedorCDConsultaPageList.jsp";
const CLOSED_URL = "http://www.siga.to.gov.br/sgc/faces/pub/sgc/cdiretas/ResultadosPageList.jsp";

export class ToComprasConnector implements TenderSourceConnector {
  id = "to";
  name = "Portal de Compras Tocantins";
  uf = "TO";
  type = "hybrid" as const;
  baseUrl = BASE_URL;
  enabled = true;

  async search(params: TenderSearchParams): Promise<TenderSearchResult[]> {
    log.info("starting TO search", { dateFrom: params.dateFrom, dateTo: params.dateTo });

    const results: TenderSearchResult[] = [];
    results.push(...(await this.fetchPurchaseDirect(OPEN_URL, "Compra Direta Aberta", params)));
    results.push(...(await this.fetchPurchaseDirect(CLOSED_URL, "Compra Direta Encerrada", params)));

    const seen = new Set<string>();
    const deduped = results.filter((item) => {
      if (seen.has(item.fingerprint)) return false;
      seen.add(item.fingerprint);
      return true;
    });

    log.info("search completed", { totalFound: deduped.length });
    return deduped;
  }

  private async fetchPurchaseDirect(url: string, modalidade: string, params: TenderSearchParams): Promise<TenderSearchResult[]> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), tenderConfig.browserTimeoutMs);

    try {
      const response = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; LicitaCheck/1.0)",
          Accept: "text/html,application/xhtml+xml"
        },
        signal: controller.signal
      });

      if (!response.ok) {
        log.warn("TO page request failed", { status: response.status, url });
        return [];
      }

      const html = await response.text();
      return this.parseTablePage(html, modalidade, params, url);
    } catch (error) {
      log.warn("TO page request error", { url, error: String(error) });
      return [];
    } finally {
      clearTimeout(timeout);
    }
  }

  private parseTablePage(html: string, modalidade: string, params: TenderSearchParams, sourceUrl: string): TenderSearchResult[] {
    const $ = cheerio.load(html);
    const results: TenderSearchResult[] = [];

    $("table tbody tr").each((_, row) => {
      const item = this.parseRow($, row, modalidade, params, sourceUrl);
      if (item) results.push(item);
    });

    return results;
  }

  private parseRow(
    $: cheerio.CheerioAPI,
    row: Element,
    modalidadeFallback: string,
    params: TenderSearchParams,
    sourceUrl: string
  ): TenderSearchResult | null {
    const cells = $(row).find("td");
    if (cells.length < 4) return null;

    const values = cells.toArray().map((cell) => stripHtmlToText($(cell).html() ?? "").trim()).filter(Boolean);
    const rawText = values.join(" | ");
    const objeto = this.findObject(values) || rawText;
    if (!objeto || objeto.length < 8) return null;
    if (!this.matchesFilters(objeto, params.keywords ?? [])) return null;

    const dateText = values.find((value) => /\d{2}\/\d{2}\/\d{4}/.test(value)) ?? "";
    const dataPublicacao = normalizeDateBR(dateText) ?? undefined;
    const numero = this.extractNumero(rawText) || values.find((value) => /\d{1,6}\/\d{4}/.test(value)) || "";
    const orgao = this.findOrgao(values) || "Portal de Compras Tocantins";
    const modalidade = this.findModalidade(values) || modalidadeFallback;
    const link = cells.find("a[href]").first().attr("href");
    const processUrl = link ? new URL(link, sourceUrl).toString() : sourceUrl;

    const classification = classifyTenderRelevance(objeto);
    const fingerprint = buildTenderFingerprint({
      sourceId: this.id,
      uf: this.uf,
      orgao,
      modalidade,
      numero,
      ano: this.extractAno(numero, dataPublicacao),
      objeto,
      dataAbertura: dataPublicacao
    });

    return {
      sourceId: this.id,
      sourceName: this.name,
      uf: this.uf,
      portalUrl: BASE_URL,
      processUrl,
      orgao,
      modalidade: modalidade || undefined,
      numero: numero || undefined,
      objeto,
      dataPublicacao,
      detectedKeywords: classification.matchedKeywords,
      relevanceScore: classification.score,
      fingerprint
    };
  }

  private findObject(values: string[]): string {
    const candidates = values.filter((value) => value.length > 12 && !/\d{2}\/\d{2}\/\d{4}/.test(value));
    return candidates.sort((a, b) => b.length - a.length)[0] ?? "";
  }

  private findOrgao(values: string[]): string {
    return values.find((value) => /\b(SEFAZ|SEPLAG|SEDUC|SAUDE|SES|SECID|SEINF|FOLHA|SIGA|TO)\b/i.test(value)) ?? "";
  }

  private findModalidade(values: string[]): string {
    return values.find((value) => /preg[aã]o|dispensa|concorr|credenc|cotação|compra direta/i.test(value)) ?? "";
  }

  private matchesFilters(text: string, keywords: string[]): boolean {
    if (!keywords.length) return true;
    const normalized = normalizeText(text);
    return keywords.some((keyword) => normalized.includes(normalizeText(keyword)));
  }

  private extractNumero(value: string): string {
    const match = value.match(/\b(?:\d{1,6}\/\d{4}|[A-Z]{1,5}\s*\d{1,6}\/\d{4})\b/i);
    return match?.[0]?.trim() ?? "";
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
}

export const toComprasConnector = new ToComprasConnector();