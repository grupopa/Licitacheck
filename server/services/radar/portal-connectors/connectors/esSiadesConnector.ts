/**
 * ES SIADES Connector — Espírito Santo state procurement portal.
 *
 * Uses the public REST API: /licitacao/api/public/v1/licitacoes/
 * 
 * Strategy: API first
 * - POST to /licitacao/api/public/v1/licitacoes/ with pagination params
 * - Returns JSON with licitações data
 * - Supports detailed document download via /licitacao/api/public/v1/licitacoes/documentos/download/
 * 
 * No login required for public API.
 */

import type {
  TenderSourceConnector,
  TenderSearchParams,
  TenderSearchResult
} from "../types";
import { tenderConfig } from "../config";
import { createConnectorLogger } from "../logger";
import { buildTenderFingerprint, normalizeDateBR, normalizeCurrencyBR } from "../normalizer";
import { classifyTenderRelevance } from "../relevanceClassifier";
import { stripHtmlToText } from "@/lib/text";
import { fetchJson } from "@/server/infra/providers/shared/http-client";

const log = createConnectorLogger("es");

const BASE_URL = "https://siades.es.gov.br";
const API_URL = `${BASE_URL}/licitacao/api/public/v1/licitacoes`;

interface SiadesLicitacao {
  id?: number;
  numeroControlePNCP?: string;
  numeroEdital?: string;
  processo?: string;
  objeto?: string;
  orgao?: string;
  unidadeGestora?: string;
  modalidade?: string;
  tipoModalidade?: string;
  valorEstimado?: number;
  valorHomologado?: number;
  dataPublicacao?: string;
  dataAbertura?: string;
  dataEncerramento?: string;
  dataResultado?: string;
  situacao?: string;
  modalidadeId?: number;
  tipoDisputa?: string;
  modalidadeDisputa?: string;
  unidadeOrgao?: string;
  cnpjOrgao?: string;
  [key: string]: unknown;
}

interface SiadesApiResponse {
  content?: SiadesLicitacao[];
  totalElements?: number;
  totalPages?: number;
  number?: number;
  size?: number;
  first?: boolean;
  last?: boolean;
  empty?: boolean;
}

export class EsSiadesConnector implements TenderSourceConnector {
  id = "es";
  name = "SIADES ES";
  uf = "ES";
  type = "api" as const;
  baseUrl = BASE_URL;
  enabled = true;

  async search(params: TenderSearchParams): Promise<TenderSearchResult[]> {
    log.info("starting ES SIADES search", { dateFrom: params.dateFrom, dateTo: params.dateTo });

    const results: TenderSearchResult[] = [];
    const maxPages = params.maxPages ?? tenderConfig.maxPagesPerSource;
    const pageSize = 20;

    for (let page = 0; page < maxPages; page++) {
      const payload = {
        pagina: page,
        tamanhoPagina: pageSize,
        ordenarPor: "DATA_PUBLICACAO",
        ordenarPorDirecao: "DESC",
        dataPublicacaoInicial: params.dateFrom ?? undefined,
        dataPublicacaoFinal: params.dateTo ?? undefined,
        palavraChave: params.keywords?.join(" ") ?? undefined,
        modalidade: undefined,
        orgao: undefined,
        uf: "ES"
      };

      const response = await fetchJson<SiadesApiResponse>(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "User-Agent": "Mozilla/5.0 (compatible; LicitaCheck/1.0)",
          Referer: "https://siades.es.gov.br/licitacao-pub/"
        },
        body: JSON.stringify(payload),
        provider: "es-siades-search",
        timeoutMs: 20_000
      });

      const pageResults = response?.content?.map((item) => this.mapItem(item)).filter(Boolean) as TenderSearchResult[];

      if (!pageResults.length) break;

      results.push(...pageResults);

      if (pageResults.length < pageSize) break;

      await this.sleep(tenderConfig.rateLimitMs);
    }

    const seen = new Set<string>();
    const deduped = results.filter((item) => {
      if (seen.has(item.fingerprint)) return false;
      seen.add(item.fingerprint);
      return true;
    });

    log.info("ES SIADES search completed", { totalFound: deduped.length });
    return deduped;
  }

  private mapItem(item: SiadesLicitacao): TenderSearchResult | null {
    const objeto = stripHtmlToText(item.objeto ?? "").trim();
    if (!objeto || objeto.length < 8) return null;

    const orgao = stripHtmlToText(item.orgao ?? item.unidadeGestora ?? "").trim() || undefined;
    const modalidade = stripHtmlToText(item.modalidade ?? item.tipoModalidade ?? "").trim() || undefined;
    const numero = item.numeroEdital || item.numeroControlePNCP || item.processo || "";
    const dataPublicacao = this.normalizeDate(item.dataPublicacao);
    const dataAbertura = this.normalizeDate(item.dataAbertura);
    const dataEncerramento = this.normalizeDate(item.dataEncerramento);
    const valorEstimado = typeof item.valorEstimado === "number" ? item.valorEstimado : undefined;
    const status = stripHtmlToText(item.situacao ?? "").trim() || undefined;

    const processUrl = item.numeroEdital
      ? `https://siades.es.gov.br/licitacao-pub/#/detalhe-licitacao/${item.id}`
      : undefined;

    const classification = classifyTenderRelevance(objeto);
    const fingerprint = buildTenderFingerprint({
      sourceId: this.id,
      uf: "ES",
      orgao,
      modalidade,
      numero,
      ano: this.extractAno(numero, dataPublicacao),
      objeto,
      dataAbertura
    });

    return {
      sourceId: this.id,
      sourceName: this.name,
      uf: "ES",
      portalUrl: BASE_URL,
      processUrl,
      orgao,
      modalidade,
      numero: numero || undefined,
      objeto,
      dataPublicacao,
      dataAbertura: this.normalizeDate(item.dataAbertura),
      dataEncerramento: this.normalizeDate(item.dataEncerramento),
      valorEstimado,
      status,
      detectedKeywords: classification.matchedKeywords,
      relevanceScore: classification.score,
      fingerprint
    };
  }

  private normalizeDate(dateStr?: string | null): string | undefined {
    if (!dateStr) return undefined;
    const trimmed = dateStr.trim();
    if (!trimmed) return undefined;
    // Try ISO format first
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
      return trimmed.slice(0, 10);
    }
    return undefined;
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

export const esSiadesConnector = new EsSiadesConnector();
