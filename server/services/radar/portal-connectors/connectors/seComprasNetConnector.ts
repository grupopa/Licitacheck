/**
 * SE ComprasNet Connector — Sergipe state procurement portal.
 *
 * Parses the public results page that lists licitações and public notices.
 */

import * as cheerio from "cheerio";
import type { Element } from "domhandler";

import type { TenderSourceConnector, TenderSearchParams, TenderSearchResult } from "../types";
import { tenderConfig } from "../config";
import { createConnectorLogger } from "../logger";
import { buildTenderFingerprint, normalizeDateBR, normalizeText } from "../normalizer";
import { classifyTenderRelevance } from "../relevanceClassifier";
import { stripHtmlToText } from "@/lib/text";

const log = createConnectorLogger("se");

const BASE_URL = "https://www.comprasnet.se.gov.br";
const LICITACOES_URL = "https://sistema.comprasnet.se.gov.br/publico/Processos.aspx?pLicit=S";
const DISPENSAS_URL = "https://sistema.comprasnet.se.gov.br/publico/Processos.aspx?pDisp=S";
const CHAMAMENTO_URL = "https://www.comprasnet.se.gov.br/index.php/avisos-de-chamamento-publico";

export class SeComprasNetConnector implements TenderSourceConnector {
  id = "se";
  name = "ComprasNet Sergipe";
  uf = "SE";
  type = "hybrid" as const;
  baseUrl = BASE_URL;
  enabled = true;

  async search(params: TenderSearchParams): Promise<TenderSearchResult[]> {
    log.info("starting SE search", { dateFrom: params.dateFrom, dateTo: params.dateTo });

    const results: TenderSearchResult[] = [];
    results.push(...(await this.fetchHtmlTable(LICITACOES_URL, "Licitação", params)));
    results.push(...(await this.fetchHtmlTable(DISPENSAS_URL, "Dispensa", params)));
    results.push(...(await this.fetchChamamentoPublico(params)));

    const seen = new Set<string>();
    const deduped = results.filter((item) => {
      if (seen.has(item.fingerprint)) return false;
      seen.add(item.fingerprint);
      return true;
    });

    log.info("search completed", { totalFound: deduped.length });
    return deduped;
  }

  private async fetchHtmlTable(url: string, modalidade: string, params: TenderSearchParams): Promise<TenderSearchResult[]> {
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
        log.warn("SE table request failed", { status: response.status, url });
        return [];
      }

      const html = await response.text();
      return this.parseRows(html, modalidade, params, url);
    } catch (error) {
      log.warn("SE table request error", { url, error: String(error) });
      return [];
    } finally {
      clearTimeout(timeout);
    }
  }

  private async fetchChamamentoPublico(params: TenderSearchParams): Promise<TenderSearchResult[]> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), tenderConfig.browserTimeoutMs);

    try {
      const response = await fetch(CHAMAMENTO_URL, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; LicitaCheck/1.0)",
          Accept: "text/html,application/xhtml+xml"
        },
        signal: controller.signal
      });

      if (!response.ok) return [];

      const html = await response.text();
      const $ = cheerio.load(html);
      const results: TenderSearchResult[] = [];

      $("article, .post, .entry, .type-post, .item").each((_, el) => {
        const title = $(el).find("h1, h2, h3, .entry-title, .post-title").first().text().trim();
        const excerpt = $(el).find(".entry-content, .post-content, .excerpt, p").text().trim();
        const fullText = `${title} ${excerpt}`.trim();

        if (!fullText || fullText.length < 20) return;
        if (!this.matchesFilters(fullText, params.keywords ?? [])) return;

        const dateText = $(el).find("time, .date, .post-date, .entry-date").first().text().trim();
        const link = $(el).find("a[href]").first().attr("href") || CHAMAMENTO_URL;
        const objeto = excerpt.length > title.length ? excerpt : title;
        const classification = classifyTenderRelevance(objeto);
        const dataPublicacao = normalizeDateBR(dateText) ?? undefined;

        const fingerprint = buildTenderFingerprint({
          sourceId: this.id,
          uf: this.uf,
          orgao: "ComprasNet Sergipe",
          modalidade: "Chamamento Público",
          numero: this.extractNumero(fullText) || title,
          ano: this.extractAno(title, dataPublicacao),
          objeto,
          dataAbertura: dataPublicacao
        });

        results.push({
          sourceId: this.id,
          sourceName: this.name,
          uf: this.uf,
          portalUrl: BASE_URL,
          processUrl: link,
          orgao: "ComprasNet Sergipe",
          modalidade: "Chamamento Público",
          numero: this.extractNumero(fullText) || undefined,
          objeto,
          dataPublicacao,
          detectedKeywords: classification.matchedKeywords,
          relevanceScore: classification.score,
          fingerprint
        });
      });

      return results;
    } catch (error) {
      log.warn("SE chamamento request error", { error: String(error) });
      return [];
    } finally {
      clearTimeout(timeout);
    }
  }

  private parseRows(html: string, modalidade: string, params: TenderSearchParams, sourceUrl: string): TenderSearchResult[] {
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
    if (cells.length < 3) return null;

    const values = cells.toArray().map((cell) => stripHtmlToText($(cell).html() ?? "").trim()).filter(Boolean);
    const rawText = values.join(" | ");
    const objeto = this.findObject(values) || rawText;
    if (!objeto || objeto.length < 8) return null;
    if (!this.matchesFilters(objeto, params.keywords ?? [])) return null;

    const orgao = this.findOrgao(values) || "ComprasNet Sergipe";
    const dateText = values.find((value) => /\d{2}\/\d{2}\/\d{4}/.test(value)) ?? "";
    const dataPublicacao = normalizeDateBR(dateText) ?? undefined;
    const numero = this.extractNumero(rawText) || values.find((value) => /\d+\/\d{4}/.test(value)) || "";
    const modalidade = this.findModalidade(values) || modalidadeFallback;
    const link = cells.find("a[href]").first().attr("href");
    const processUrl = link ? new URL(link, BASE_URL).toString() : sourceUrl;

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
    return values.find((value) => /\b(SE|SES|PMSE|CBM|SSP|CODERSE|FUND|SMS|SEAD|DETRAN)\b/i.test(value)) ?? "";
  }

  private findModalidade(values: string[]): string {
    return values.find((value) => /preg[aã]o|dispensa|concorr|credenc|chamamento|inexig/i.test(value)) ?? "";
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

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

export const seComprasNetConnector = new SeComprasNetConnector();