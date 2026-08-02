/**
 * DF Compras Connector — Distrito Federal state procurement portal.
 *
 * Uses the public server-rendered endpoints behind the portal's search forms.
 */

import * as cheerio from "cheerio";
import type { Element } from "domhandler";

import type { TenderSourceConnector, TenderSearchParams, TenderSearchResult, TenderDetails } from "../types";
import { tenderConfig } from "../config";
import { createConnectorLogger } from "../logger";
import { buildTenderFingerprint, normalizeDateBR, normalizeCurrencyBR } from "../normalizer";
import { classifyTenderRelevance } from "../relevanceClassifier";
import { stripHtmlToText } from "@/lib/text";

const log = createConnectorLogger("df");

const BASE_URL = "https://portal.compras.df.gov.br";
const LICITACOES_ENDPOINT = "https://portal.compras.df.gov.br/Licitacao/_ConsultaLicitacaoResultado";
const CONTRATACOES_ENDPOINT = "https://portal.compras.df.gov.br/contratacao/_consultaLicitacaoResultado";

export class DfComprasConnector implements TenderSourceConnector {
  id = "df";
  name = "Portal de Compras DF";
  uf = "DF";
  type = "hybrid" as const;
  baseUrl = BASE_URL;
  enabled = true;

  async search(params: TenderSearchParams): Promise<TenderSearchResult[]> {
    log.info("starting DF search", { dateFrom: params.dateFrom, dateTo: params.dateTo });

    const results: TenderSearchResult[] = [];
    const maxPages = params.maxPages ?? tenderConfig.maxPagesPerSource;

    for (let page = 1; page <= maxPages; page++) {
      const licitacoes = await this.fetchLicitacoesPage(page, params);
      if (licitacoes.length === 0) break;
      results.push(...licitacoes);
      if (licitacoes.length < 10) break;
      await this.sleep(tenderConfig.rateLimitMs);
    }

    for (let page = 1; page <= maxPages; page++) {
      const contratacoes = await this.fetchContratacoesPage(page, params);
      if (contratacoes.length === 0) break;
      results.push(...contratacoes);
      if (contratacoes.length < 10) break;
      await this.sleep(tenderConfig.rateLimitMs);
    }

    const seen = new Set<string>();
    const deduped = results.filter((item) => {
      if (seen.has(item.fingerprint)) return false;
      seen.add(item.fingerprint);
      return true;
    });

    log.info("search completed", { totalFound: deduped.length });
    return deduped;
  }

  private async fetchLicitacoesPage(page: number, params: TenderSearchParams): Promise<TenderSearchResult[]> {
    const payload = new URLSearchParams({
      orgao: "",
      Ano: "",
      Situacao: "",
      NEdital: params.keywords?.join(" ") ?? "",
      DtPublicacaoInicial: params.dateFrom ? this.normalizeDateInput(params.dateFrom) : "",
      DtPublicacaoFinal: params.dateTo ? this.normalizeDateInput(params.dateTo) : "",
      Objeto: params.keywords?.join(" ") ?? "",
      Item: ""
    });

    if (page > 1) {
      payload.set("form1:resultadosDataTable:dataScroller", `idx${page}`);
    }

    const html = await this.postHtml(LICITACOES_ENDPOINT, payload);
    return html ? this.parseLicitacoesHtml(html, "Licitação") : [];
  }

  private async fetchContratacoesPage(page: number, params: TenderSearchParams): Promise<TenderSearchResult[]> {
    const payload = new URLSearchParams({
      orgao: "",
      Ano: "",
      Modalidade: "",
      NumeroDaContratacao: params.keywords?.join(" ") ?? "",
      Objeto: params.keywords?.join(" ") ?? "",
      DescricaoDoItem: ""
    });

    if (page > 1) {
      payload.set("form1:resultadosDataTable:dataScroller", `idx${page}`);
    }

    const html = await this.postHtml(CONTRATACOES_ENDPOINT, payload);
    return html ? this.parseContratacoesHtml(html, "Contratação") : [];
  }

  private async postHtml(url: string, body: URLSearchParams): Promise<string | null> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), tenderConfig.browserTimeoutMs);

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          Accept: "text/html,application/xhtml+xml",
          "User-Agent": "Mozilla/5.0 (compatible; LicitaCheck/1.0)",
          Referer: `${BASE_URL}/licitacao/`
        },
        body: body.toString(),
        signal: controller.signal
      });

      if (!response.ok) {
        log.warn("DF endpoint returned error", { status: response.status, url });
        return null;
      }

      return await response.text();
    } catch (err) {
      log.warn("DF endpoint fetch failed", { url, error: String(err) });
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }

  private parseLicitacoesHtml(html: string, fallbackModalidade: string): TenderSearchResult[] {
    const $ = cheerio.load(html);
    const results: TenderSearchResult[] = [];

    $("#etable tbody tr, table tbody tr").each((_, row) => {
      const item = this.parseDfRow($, row, fallbackModalidade);
      if (item) results.push(item);
    });

    return results;
  }

  private parseContratacoesHtml(html: string, fallbackModalidade: string): TenderSearchResult[] {
    const $ = cheerio.load(html);
    const results: TenderSearchResult[] = [];

    $("#etable tbody tr, table tbody tr").each((_, row) => {
      const item = this.parseDfRow($, row, fallbackModalidade);
      if (item) results.push(item);
    });

    return results;
  }

  private parseDfRow($: cheerio.CheerioAPI, row: Element, fallbackModalidade: string): TenderSearchResult | null {
    const cells = $(row).find("td");
    if (cells.length < 5) return null;

    const values = cells.toArray().map((cell) => stripHtmlToText($(cell).html() ?? "").trim());
    const edital = values[0] ?? "";
    const modalidade = values[1] || fallbackModalidade;
    const orgao = values[2] ?? "";
    const objeto = values[3] ?? "";
    const situacao = values[4] ?? "";
    const dateCandidate = values.find((value) => /\d{2}\/\d{2}\/\d{4}/.test(value)) ?? "";
    const dataPublicacao = normalizeDateBR(dateCandidate) ?? undefined;

    if (!objeto || objeto.length < 8) return null;

    const link = cells.find("a[href]").first().attr("href");
    const processUrl = link ? new URL(link, BASE_URL).toString() : undefined;

    const classification = classifyTenderRelevance(objeto);
    const numero = this.extractNumero(edital) || this.extractNumero(situacao) || edital;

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
      orgao: orgao || undefined,
      modalidade: modalidade || undefined,
      numero: numero || undefined,
      objeto,
      dataPublicacao,
      detectedKeywords: classification.matchedKeywords,
      relevanceScore: classification.score,
      fingerprint
    };
  }

  private normalizeDateInput(value: string): string {
    return value.includes("-") ? value : value;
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

  
  async fetchDetails(tender: TenderSearchResult): Promise<TenderDetails> {
    if (!tender.processUrl) {
      return { ...tender };
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), tenderConfig.browserTimeoutMs);

      const response = await fetch(tender.processUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; LicitaCheck/1.0)",
          Accept: "text/html,application/xhtml+xml"
        },
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (!response.ok) {
        return { ...tender };
      }

      const html = await response.text();
      const $ = cheerio.load(html);

      // Extract valor estimado
      const valorText = $("body").text();
      const valorMatch = valorText.match(/Valor estimado[:\s]*R\$\s*([\d.,]+)/i);
      const valorEstimado = valorMatch ? normalizeCurrencyBR(valorMatch[1]) : undefined;

      // Extract data da sessão
      const dataSessaoMatch = valorText.match(/Data da sess[ãa]o[:\s]*(\d{2}\/\d{2}\/\d{4})/i);
      const dataEncerramento = dataSessaoMatch ? normalizeDateBR(dataSessaoMatch[1]) : undefined;

      // Extract processo SEI
      const processoMatch = valorText.match(/Processo SEI-GDF[:\s]*([\w\d.-]+)/i);
      const processo = processoMatch ? processoMatch[1].trim() : undefined;

      return {
        ...tender,
        valorEstimado: valorEstimado ?? tender.valorEstimado,
        dataEncerramento: dataEncerramento ?? tender.dataEncerramento,
        processo: processo ?? tender.processo
      };
    } catch (err) {
      log.warn("DF fetchDetails failed", { url: tender.processUrl, error: String(err) });
      return { ...tender };
    }
  }


private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

export const dfComprasConnector = new DfComprasConnector();