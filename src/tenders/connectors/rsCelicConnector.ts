/**
 * RS Compras Connector — Rio Grande do Sul state procurement portal.
 *
 * API: POST https://www.compras.rs.gov.br/editais/pesquisa.json
 * Format: DataTables server-side (draw, start, length)
 * No session/cookies required.
 *
 * Response: { iTotalRecords, iTotalDisplayRecords, draw, data: [...] }
 * Item fields: id, biddingType, biddingTypeName, issuanceNumber, processNumber,
 *              tradeOffice, description, startDate, publishDate, simplifiedIssuanceNumber
 */

import type {
  TenderSourceConnector,
  TenderSearchParams,
  TenderSearchResult
} from "../types";
import { tenderConfig } from "../config";
import { createConnectorLogger } from "../logger";
import { normalizeDateBR, buildTenderFingerprint } from "../normalizer";
import { classifyTenderRelevance } from "../relevanceClassifier";

const log = createConnectorLogger("rs");

const BASE_URL = "https://www.compras.rs.gov.br";
const API_URL = `${BASE_URL}/editais/pesquisa.json`;
const SEARCH_PAGE = `${BASE_URL}/editais/pesquisar`;

interface RsEdital {
  id?: number;
  biddingType?: string;
  biddingTypeName?: string;
  issuanceNumber?: string;
  simplifiedIssuanceNumber?: string;
  processNumber?: string;
  tradeOffice?: string;
  description?: string;
  publishDate?: string;
  startDate?: string;
  resultCount?: number;
  legalNormType?: string;
}

interface RsApiResponse {
  iTotalRecords?: number;
  iTotalDisplayRecords?: number;
  draw?: number;
  data?: RsEdital[];
}

export class RsCelicConnector implements TenderSourceConnector {
  id = "rs";
  name = "Portal de Compras RS";
  uf = "RS";
  type = "api" as const;
  baseUrl = BASE_URL;
  enabled = true;

  async search(params: TenderSearchParams): Promise<TenderSearchResult[]> {
    log.info("starting RS search", { dateFrom: params.dateFrom, dateTo: params.dateTo });

    const results: TenderSearchResult[] = [];
    const maxPages = params.maxPages ?? tenderConfig.maxPagesPerSource;
    const pageSize = 10; // RS API caps at 10 items per page

    for (let page = 0; page < maxPages; page++) {
      try {
        const pageResults = await this.fetchFromApi(page, pageSize, params.dateFrom, params.dateTo);
        if (pageResults === null) {
          log.warn("API returned null, stopping");
          break;
        }

        log.info("API page fetched", { page, items: pageResults.length });
        if (pageResults.length === 0) break;
        results.push(...pageResults);

        await this.sleep(tenderConfig.rateLimitMs);
      } catch (err) {
        log.error("error in RS search", { page, error: String(err) });
        break;
      }
    }

    log.info("scrape completed", { totalFound: results.length });
    return results;
  }

  // ---------------------------------------------------------------------------
  // API — DataTables server-side POST
  // ---------------------------------------------------------------------------

  private async fetchFromApi(
    page: number,
    pageSize: number,
    dateFrom?: string,
    dateTo?: string
  ): Promise<TenderSearchResult[] | null> {
    const now = new Date();
    const startDate = dateFrom
      ? this.toDateBR(dateFrom)
      : `01/01/${now.getFullYear()}`;
    // Use tomorrow's date to avoid timezone boundary issues
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const endDate = dateTo
      ? this.toDateBR(dateTo)
      : `${String(tomorrow.getDate()).padStart(2, "0")}/${String(tomorrow.getMonth() + 1).padStart(2, "0")}/${tomorrow.getFullYear()}`;

    const body = new URLSearchParams({
      draw: String(page + 1),
      start: String(page * pageSize),
      length: String(pageSize),
      issuanceNumber: "",
      processNumber: "",
      legalNormType: "",
      combinedBiddingType: "",
      status: "",
      tradeOffice: "",
      processingType: "",
      temporaryLawType: "",
      publicationStartDate: startDate,
      publicationEndDate: endDate,
      startDateFrom: "",
      startDateTo: "",
      objectType: "",
      judgmentType: "",
      classifications: "",
      description: "",
      action: "filter"
    });

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    try {
      const response = await fetch(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          Accept: "application/json, text/javascript, */*; q=0.01",
          "X-Requested-With": "XMLHttpRequest",
          Origin: BASE_URL,
          Referer: SEARCH_PAGE,
          "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36"
        },
        body: body.toString(),
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (!response.ok) {
        log.warn("RS API HTTP error", { status: response.status });
        return null;
      }

      const data: RsApiResponse = await response.json();

      if (!data.data || data.data.length === 0) {
        return [];
      }

      log.info("RS API response", { total: data.iTotalRecords, pageItems: data.data.length });

      return data.data
        .map(item => this.mapRsItem(item))
        .filter(Boolean) as TenderSearchResult[];
    } catch (err: unknown) {
      clearTimeout(timeout);
      if (err instanceof Error && err.name === "AbortError") {
        log.warn("RS API timed out");
        return null;
      }
      log.warn("RS API error", { error: String(err) });
      return null;
    }
  }

  private mapRsItem(item: RsEdital): TenderSearchResult | null {
    const objeto = item.description || "";
    if (!objeto || objeto.length < 5) return null;

    const orgao = item.tradeOffice || "";
    const modalidade = item.biddingTypeName || this.mapBiddingType(item.biddingType);
    const numero = item.issuanceNumber || "";
    const dataPublicacao = item.publishDate || undefined;
    const dataAbertura = item.startDate || undefined;

    const processUrl = item.id
      ? `${BASE_URL}/editais/${item.simplifiedIssuanceNumber || item.id}/${item.id}`
      : undefined;

    const classification = classifyTenderRelevance(objeto);

    const fingerprint = buildTenderFingerprint({
      sourceId: this.id,
      uf: "RS",
      orgao,
      modalidade,
      numero,
      ano: this.extractAno(numero, dataAbertura || dataPublicacao),
      objeto,
      dataAbertura: dataAbertura || dataPublicacao
    });

    return {
      sourceId: this.id,
      sourceName: this.name,
      uf: "RS",
      portalUrl: SEARCH_PAGE,
      processUrl,
      orgao: orgao || undefined,
      modalidade: modalidade || undefined,
      numero: numero || undefined,
      objeto,
      dataAbertura,
      dataPublicacao,
      detectedKeywords: classification.matchedKeywords,
      relevanceScore: classification.score,
      fingerprint
    };
  }

  private mapBiddingType(type?: string): string {
    if (!type) return "";
    const map: Record<string, string> = {
      ELECTRONIC_TRADING: "Pregão Eletrônico",
      PRESENTIAL_TRADING: "Pregão Presencial",
      COMPETITION: "Concorrência",
      COMPETITION_14133: "Concorrência",
      INVITATION: "Convite",
      PRICE_TAKING: "Tomada de Preços",
      AUCTION: "Leilão",
      WAIVER: "Dispensa",
      UNENFORCEABILITY: "Inexigibilidade",
      RDC: "RDC",
      ELECTRONIC_TRADING_14133: "Pregão Eletrônico",
      ELECTRONIC_WAIVER: "Dispensa Eletrônica"
    };
    return map[type] || type;
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private toDateBR(isoDate: string): string {
    const parts = isoDate.split("-");
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return isoDate;
  }

  private extractAno(numero: string, date?: string): string {
    const yearMatch = numero.match(/\/(\d{4})/);
    if (yearMatch) return yearMatch[1]!;
    if (date) {
      const m = date.match(/(\d{4})/);
      if (m) return m[1]!;
    }
    return new Date().getFullYear().toString();
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

export const rsCelicConnector = new RsCelicConnector();
