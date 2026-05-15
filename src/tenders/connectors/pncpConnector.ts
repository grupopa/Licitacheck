/**
 * PNCP Connector — API-first connector for Portal Nacional de Contratações Públicas.
 *
 * Uses the public PNCP consultation API:
 * https://pncp.gov.br/api/consulta/
 *
 * Features:
 * - Keyword search on objeto
 * - Date range filtering
 * - UF filtering
 * - Pagination with configurable limits
 * - Rate limiting
 * - Retry with exponential backoff
 * - Timeout handling
 */

import type {
  TenderSourceConnector,
  TenderSearchParams,
  TenderSearchResult,
  TenderDetails,
  DownloadedDocument
} from "../types";
import { tenderConfig } from "../config";
import { createConnectorLogger } from "../logger";
import {
  normalizeText,
  normalizeDateBR,
  normalizeCurrencyBR,
  extractDetectedKeywords,
  buildTenderFingerprint
} from "../normalizer";
import { classifyTenderRelevance, MINING_ENVIRONMENTAL_KEYWORDS } from "../relevanceClassifier";

const log = createConnectorLogger("pncp");

const PNCP_API_BASE = "https://pncp.gov.br/api/consulta/v1";
const DEFAULT_PAGE_SIZE = 50;
const MAX_RETRIES = 3;
const RETRY_BASE_MS = 2000;

export class PncpConnector implements TenderSourceConnector {
  id = "pncp";
  name = "Portal Nacional de Contratações Públicas";
  type = "api" as const;
  baseUrl = "https://pncp.gov.br";
  enabled = true;

  async search(params: TenderSearchParams): Promise<TenderSearchResult[]> {
    const results: TenderSearchResult[] = [];
    const maxPages = params.maxPages ?? tenderConfig.maxPagesPerSource;
    const maxResults = params.maxResults ?? 500;
    const keywords = params.keywords.length > 0 ? params.keywords : MINING_ENVIRONMENTAL_KEYWORDS;

    log.info("starting search", {
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
      keywords: keywords.length,
      uf: params.uf,
      maxPages
    });

    // Search with each keyword batch (PNCP API accepts single term per query)
    // Group keywords to reduce API calls
    const keywordBatches = this.buildSearchTerms(keywords);

    for (const term of keywordBatches) {
      if (results.length >= maxResults) break;

      const termResults = await this.searchByTerm(term, params, maxPages, maxResults - results.length);
      results.push(...termResults);

      // Rate limit between keyword searches
      await this.sleep(tenderConfig.rateLimitMs);
    }

    // Deduplicate results by fingerprint
    const seen = new Set<string>();
    const deduplicated = results.filter((r) => {
      if (seen.has(r.fingerprint)) return false;
      seen.add(r.fingerprint);
      return true;
    });

    log.info("search completed", {
      totalRaw: results.length,
      deduplicated: deduplicated.length
    });

    return deduplicated;
  }

  async fetchDetails(tender: TenderSearchResult): Promise<TenderDetails> {
    // If we have a PNCP URL, try to fetch additional details
    if (tender.pncpUrl) {
      try {
        const details = await this.fetchFromApi(tender.pncpUrl);
        return { ...tender, ...details };
      } catch (err) {
        log.warn("failed to fetch details", { url: tender.pncpUrl, error: String(err) });
      }
    }
    return tender;
  }

  async downloadDocuments(tender: TenderSearchResult): Promise<DownloadedDocument[]> {
    // Document download is handled by the documentDownloader module
    return [];
  }

  // ---------------------------------------------------------------------------
  // Private methods
  // ---------------------------------------------------------------------------

  private buildSearchTerms(keywords: string[]): string[] {
    // Use the most specific/unique keywords for API queries
    // Short terms like "ANM", "CAR", "PAE" may return too many false positives
    // so we prioritize longer, more specific terms
    const prioritized = keywords
      .filter((kw) => kw.length >= 4)
      .map((kw) => kw.toLowerCase());

    // Deduplicate similar terms
    const unique = [...new Set(prioritized)];

    // Limit to avoid excessive API calls
    return unique.slice(0, 15);
  }

  private async searchByTerm(
    term: string,
    params: TenderSearchParams,
    maxPages: number,
    remainingSlots: number
  ): Promise<TenderSearchResult[]> {
    const results: TenderSearchResult[] = [];
    let page = 1;

    while (page <= maxPages && results.length < remainingSlots) {
      try {
        const url = this.buildSearchUrl(term, params, page);
        log.debug("fetching page", { term, page, url });

        const response = await this.fetchWithRetry(url);

        if (!response || !Array.isArray(response.data)) {
          log.debug("no data on page", { term, page });
          break;
        }

        const items = response.data as PncpApiItem[];
        if (items.length === 0) break;

        for (const item of items) {
          if (results.length >= remainingSlots) break;
          const mapped = this.mapApiItemToResult(item);
          if (mapped) results.push(mapped);
        }

        log.debug("page processed", { term, page, found: items.length, mapped: results.length });

        // Check if there are more pages
        if (items.length < DEFAULT_PAGE_SIZE) break;

        page++;
        await this.sleep(tenderConfig.rateLimitMs);
      } catch (err) {
        log.error("error fetching page", { term, page, error: String(err) });
        break;
      }
    }

    return results;
  }

  private buildSearchUrl(term: string, params: TenderSearchParams, page: number): string {
    const queryParams = new URLSearchParams();
    queryParams.set("q", term);
    queryParams.set("pagina", String(page));
    queryParams.set("tam", String(DEFAULT_PAGE_SIZE));

    if (params.dateFrom) {
      queryParams.set("dataInicial", this.formatDateForApi(params.dateFrom));
    }
    if (params.dateTo) {
      queryParams.set("dataFinal", this.formatDateForApi(params.dateTo));
    }
    if (params.uf) {
      queryParams.set("uf", params.uf.toUpperCase());
    }

    return `${PNCP_API_BASE}/contratacoes/publicacao?${queryParams.toString()}`;
  }

  private formatDateForApi(dateStr: string): string {
    // PNCP API expects YYYYMMDD format
    const normalized = normalizeDateBR(dateStr);
    if (normalized) return normalized.replace(/-/g, "");
    return dateStr.replace(/-/g, "");
  }

  private mapApiItemToResult(item: PncpApiItem): TenderSearchResult | null {
    const objeto = item.objetoCompra || item.descricao || "";
    if (!objeto.trim()) return null;

    const classification = classifyTenderRelevance(objeto);
    const detectedKeywords = extractDetectedKeywords(
      objeto,
      MINING_ENVIRONMENTAL_KEYWORDS.map((k) => normalizeText(k))
    );

    const pncpUrl = item.uri
      ? `https://pncp.gov.br${item.uri}`
      : item.linkSistemaOrigem || undefined;

    const fingerprint = buildTenderFingerprint({
      pncpUrl,
      orgao: item.orgaoEntidade?.razaoSocial || item.nomeOrgao,
      modalidade: item.modalidadeNome || item.modalidadeLicitacao,
      numero: item.numero || item.sequencialCompra,
      ano: item.anoCompra?.toString() || this.extractYear(item.dataPublicacaoPncp),
      objeto,
      dataAbertura: item.dataAberturaProposta || item.dataAberturaEdital
    });

    return {
      sourceId: this.id,
      sourceName: this.name,
      uf: item.uf || item.orgaoEntidade?.uf,
      portalUrl: pncpUrl,
      processUrl: item.linkSistemaOrigem || pncpUrl,
      editalUrl: pncpUrl,
      pncpUrl,

      orgao: item.orgaoEntidade?.razaoSocial || item.nomeOrgao,
      uasg: item.orgaoEntidade?.codigoUnidade || item.codigoUasg,
      modalidade: item.modalidadeNome || item.modalidadeLicitacao,
      numero: item.numero || item.sequencialCompra,
      ano: item.anoCompra?.toString() || this.extractYear(item.dataPublicacaoPncp),
      processo: item.processo || item.numeroProcesso,

      objeto,
      dataPublicacao: normalizeDateBR(item.dataPublicacaoPncp || "") || undefined,
      dataAbertura: normalizeDateBR(item.dataAberturaProposta || item.dataAberturaEdital || "") || undefined,
      dataEncerramento: normalizeDateBR(item.dataEncerramentoProposta || "") || undefined,
      valorEstimado: item.valorTotalEstimado ?? normalizeCurrencyBR(item.valorEstimado || "") ?? undefined,

      status: item.situacaoCompra || item.situacao,
      rawData: item,

      detectedKeywords: classification.matchedKeywords,
      relevanceScore: classification.score,
      fingerprint
    };
  }

  private extractYear(dateStr?: string | null): string {
    if (!dateStr) return "";
    const match = dateStr.match(/(\d{4})/);
    return match ? match[1]! : "";
  }

  private async fetchWithRetry(url: string, attempt = 1): Promise<PncpApiResponse | null> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), tenderConfig.browserTimeoutMs);

    try {
      const response = await fetch(url, {
        headers: {
          Accept: "application/json",
          "User-Agent": "LicitaCheck-TenderMonitor/1.0"
        },
        signal: controller.signal
      });

      if (response.status === 429) {
        const retryAfter = parseInt(response.headers.get("retry-after") || "5", 10);
        if (attempt <= MAX_RETRIES) {
          log.warn("rate limited, retrying", { attempt, retryAfterSec: retryAfter });
          await this.sleep(retryAfter * 1000);
          return this.fetchWithRetry(url, attempt + 1);
        }
        log.error("rate limit exceeded max retries");
        return null;
      }

      if (!response.ok) {
        if (attempt <= MAX_RETRIES && response.status >= 500) {
          const backoff = RETRY_BASE_MS * Math.pow(2, attempt - 1);
          log.warn("server error, retrying", { status: response.status, attempt, backoffMs: backoff });
          await this.sleep(backoff);
          return this.fetchWithRetry(url, attempt + 1);
        }
        log.error("request failed", { status: response.status, url });
        return null;
      }

      const data = await response.json();
      return data as PncpApiResponse;
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") {
        log.error("request timed out", { url });
        return null;
      }
      if (attempt <= MAX_RETRIES) {
        const backoff = RETRY_BASE_MS * Math.pow(2, attempt - 1);
        log.warn("request error, retrying", { error: String(err), attempt, backoffMs: backoff });
        await this.sleep(backoff);
        return this.fetchWithRetry(url, attempt + 1);
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  private async fetchFromApi(url: string): Promise<Partial<TenderDetails>> {
    const response = await fetch(url, {
      headers: { Accept: "application/json" }
    });
    if (!response.ok) return {};
    const data = await response.json();
    return { rawData: data };
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

// ---------------------------------------------------------------------------
// PNCP API response types (partial, based on public Swagger)
// ---------------------------------------------------------------------------

type PncpApiResponse = {
  data?: PncpApiItem[];
  items?: PncpApiItem[];
  totalRegistros?: number;
  totalPaginas?: number;
};

type PncpApiItem = {
  // Core fields
  objetoCompra?: string;
  descricao?: string;
  uri?: string;
  linkSistemaOrigem?: string;

  // Identification
  numero?: string;
  sequencialCompra?: string;
  anoCompra?: number;
  processo?: string;
  numeroProcesso?: string;

  // Organization
  orgaoEntidade?: {
    razaoSocial?: string;
    cnpj?: string;
    codigoUnidade?: string;
    uf?: string;
  };
  nomeOrgao?: string;
  codigoUasg?: string;
  uf?: string;

  // Modality
  modalidadeNome?: string;
  modalidadeLicitacao?: string;

  // Dates
  dataPublicacaoPncp?: string;
  dataAberturaProposta?: string;
  dataAberturaEdital?: string;
  dataEncerramentoProposta?: string;

  // Values
  valorTotalEstimado?: number;
  valorEstimado?: string;

  // Status
  situacaoCompra?: string;
  situacao?: string;
};

// Export singleton
export const pncpConnector = new PncpConnector();
