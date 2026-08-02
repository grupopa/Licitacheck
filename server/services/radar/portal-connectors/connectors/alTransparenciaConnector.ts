/**
 * AL Transparência Connector — Alagoas state procurement portal.
 *
 * API: https://transparencia.al.gov.br/licitacao/json-editais/
 * Method: GET with query params (bootstrap-table server-side pagination)
 * Required params: all form fields must be present (even empty)
 *
 * Also fetches from /licitacao/json-contratacoes-diretas/ for dispensas.
 *
 * Fields: numero, objeto, modalidade, orgao_licitante__sigla,
 *         orgao_licitante__descricao_orgao, data_realizacao, status, id
 */

import type {
  TenderSourceConnector,
  TenderSearchParams,
  TenderSearchResult
} from "../types";
import { tenderConfig } from "../config";
import { createConnectorLogger } from "../logger";
import { normalizeDateBR, normalizeCurrencyBR, buildTenderFingerprint } from "../normalizer";
import { classifyTenderRelevance } from "../relevanceClassifier";

const log = createConnectorLogger("al");

const PORTAL_URL = "https://transparencia.al.gov.br/licitacao/editais/";
const EDITAIS_API = "https://transparencia.al.gov.br/licitacao/json-editais/";
const CONTRATACOES_API = "https://transparencia.al.gov.br/licitacao/json-contratacoes-diretas/";

interface AlLicitacao {
  id?: string;
  numero?: string;
  numero_processo?: string;
  objeto?: string;
  modalidade?: string;
  orgao_licitante__sigla?: string;
  orgao_licitante__descricao_orgao?: string;
  orgao_beneficiado__sigla?: string;
  orgao_beneficiado__descricao_orgao?: string;
  data_realizacao?: string;
  status?: string;
  valor_global?: string | null;
  competencia?: string;
  tipo?: string;
  ano?: string;
}

interface AlApiResponse {
  total: number;
  titulo?: string;
  rows: AlLicitacao[];
}

export class AlTransparenciaConnector implements TenderSourceConnector {
  id = "al";
  name = "Portal da Transparência de Alagoas";
  uf = "AL";
  type = "api" as const;
  baseUrl = PORTAL_URL;
  enabled = true;

  async search(params: TenderSearchParams): Promise<TenderSearchResult[]> {
    log.info("starting search", { dateFrom: params.dateFrom, dateTo: params.dateTo });

    const results: TenderSearchResult[] = [];
    const maxPages = params.maxPages ?? tenderConfig.maxPagesPerSource;
    const pageSize = 50;

    // Fetch editais (licitações públicas)
    const editais = await this.fetchFromApi(EDITAIS_API, maxPages, pageSize, params.dateFrom, params.dateTo, true);
    results.push(...editais);

    // Also fetch contratações diretas (dispensas/inexigibilidades)
    // Limited to 1 page since this endpoint has no date filter and returns 21k+ all-time records
    const contratacoes = await this.fetchFromApi(CONTRATACOES_API, 1, pageSize, undefined, undefined, false);
    results.push(...contratacoes);

    log.info("search completed", { totalFound: results.length });
    return results;
  }

  // ---------------------------------------------------------------------------
  // API fetching
  // ---------------------------------------------------------------------------

  private async fetchFromApi(
    apiUrl: string,
    maxPages: number,
    pageSize: number,
    dateFrom?: string,
    dateTo?: string,
    useDateFilter = true
  ): Promise<TenderSearchResult[]> {
    const results: TenderSearchResult[] = [];

    for (let page = 0; page < maxPages; page++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);

      try {
        const offset = page * pageSize;
        const url = this.buildUrl(apiUrl, pageSize, offset, dateFrom, dateTo, useDateFilter);

        const response = await fetch(url, {
          headers: {
            Accept: "application/json",
            "X-Requested-With": "XMLHttpRequest",
            "User-Agent": "Mozilla/5.0 (compatible; LicitaCheck/1.0)",
            Referer: PORTAL_URL
          },
          signal: controller.signal
        });

        if (!response.ok) {
          log.warn("API returned error", { status: response.status, url: apiUrl });
          break;
        }

        const data: AlApiResponse = await response.json();

        if (!data.rows || data.rows.length === 0) break;

        log.info("API page fetched", { page, items: data.rows.length, total: data.total });

        for (const item of data.rows) {
          const result = this.mapItem(item);
          if (result) results.push(result);
        }

        // Stop if we've fetched all
        if (offset + data.rows.length >= data.total) break;

        await this.sleep(tenderConfig.rateLimitMs);
      } catch (err) {
        log.warn("API fetch error", { page, error: String(err) });
        break;
      } finally {
        clearTimeout(timeout);
      }
    }

    return results;
  }

  private buildUrl(
    apiUrl: string,
    limit: number,
    offset: number,
    dateFrom?: string,
    dateTo?: string,
    useDateFilter = true
  ): string {
    const params = new URLSearchParams({
      limit: String(limit),
      offset: String(offset)
    });

    if (useDateFilter) {
      const now = new Date();
      const year = now.getFullYear();
      const startDate = dateFrom
        ? this.toDateBR(dateFrom)
        : `01/01/${year}`;
      const endDate = dateTo
        ? this.toDateBR(dateTo)
        : `31/12/${year}`;

      params.set("numero", "");
      params.set("status", "");
      params.set("modalidade", "");
      params.set("orgao_licitante__codigo_orgao", "");
      params.set("data_realizacao_dti_", startDate);
      params.set("data_realizacao_dtf_", endDate);
    }

    return `${apiUrl}?${params.toString()}`;
  }

  // ---------------------------------------------------------------------------
  // Mapping
  // ---------------------------------------------------------------------------

  private mapItem(item: AlLicitacao): TenderSearchResult | null {
    const objeto = item.objeto?.trim() || "";
    if (!objeto || objeto.length < 5) return null;

    const orgaoSigla = item.orgao_licitante__sigla || item.orgao_beneficiado__sigla || "";
    const orgaoNome = item.orgao_licitante__descricao_orgao || item.orgao_beneficiado__descricao_orgao || "";
    const orgao = orgaoNome ? `${orgaoNome} (${orgaoSigla})` : orgaoSigla;
    const modalidade = item.modalidade || item.tipo || "";
    const numero = item.numero?.trim() || "";
    const dataStr = item.data_realizacao || "";
    const normalizedDate = normalizeDateBR(dataStr) || undefined;

    const classification = classifyTenderRelevance(objeto);

    const fingerprint = buildTenderFingerprint({
      sourceId: this.id,
      uf: "AL",
      orgao: orgaoSigla,
      modalidade,
      numero,
      ano: item.ano || this.extractAno(numero, normalizedDate),
      objeto,
      dataAbertura: normalizedDate
    });

    const processUrl = item.id
      ? `https://transparencia.al.gov.br/licitacao/editais/${item.id}`
      : undefined;

    return {
      sourceId: this.id,
      sourceName: this.name,
      uf: "AL",
      portalUrl: PORTAL_URL,
      processUrl,
      orgao: orgao || undefined,
      modalidade: modalidade || undefined,
      numero: numero || undefined,
      objeto,
      dataAbertura: normalizedDate,
      valorEstimado: normalizeCurrencyBR(String(item.valor_global || "")) || undefined,
      detectedKeywords: classification.matchedKeywords,
      relevanceScore: classification.score,
      fingerprint
    };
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
      const m = date.match(/^(\d{4})/);
      if (m) return m[1]!;
    }
    return new Date().getFullYear().toString();
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

export const alTransparenciaConnector = new AlTransparenciaConnector();
