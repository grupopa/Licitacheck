/**
 * Compras.gov.br Fallback Connector
 *
 * Uses the official dadosabertos.compras.gov.br API as a fallback
 * when PNCP API is unavailable. Provides contracts, CATMAT/CATSER catalogs.
 *
 * Base URL: https://dadosabertos.compras.gov.br
 */

import type {
  TenderSourceConnector,
  TenderSearchParams,
  TenderSearchResult
} from "../types";
import { tenderConfig } from "../config";
import { createConnectorLogger } from "../logger";
import { buildTenderFingerprint, normalizeDateBR } from "../normalizer";
import { classifyTenderRelevance } from "../relevanceClassifier";
import { fetchJson } from "@/server/infra/providers/shared/http-client";

const log = createConnectorLogger("compras-gov");

const BASE_URL = "https://dadosabertos.compras.gov.br";

interface ComprasGovContratacao {
  numeroControlePNCP?: string;
  objetoCompra?: string;
  modalidadeNome?: string;
  dataPublicacaoPncp?: string;
  dataAberturaProposta?: string;
  dataEncerramentoProposta?: string;
  valorTotalEstimado?: number;
  orgaoEntidade?: { razaoSocial?: string; cnpj?: string };
  unidadeOrgao?: { ufSigla?: string; municipioNome?: string };
  situacaoCompraNome?: string;
}

interface ComprasGovResponse {
  resultado?: ComprasGovContratacao[];
  totalRegistros?: number;
}

export class ComprasGovFallbackConnector implements TenderSourceConnector {
  id = "compras-gov";
  name = "Compras.gov.br (Dados Abertos)";
  type = "api" as const;
  baseUrl = BASE_URL;
  enabled = true;

  async search(params: TenderSearchParams): Promise<TenderSearchResult[]> {
    log.info("starting compras.gov fallback search", { dateFrom: params.dateFrom, dateTo: params.dateTo });

    const results: TenderSearchResult[] = [];
    const maxPages = params.maxPages ?? tenderConfig.maxPagesPerSource;
    const today = new Date();
    const dateFrom = params.dateFrom ?? new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
    const dateTo = params.dateTo ?? today.toISOString().split("T")[0];

    for (const modality of [6, 8, 7, 4]) {
      for (let page = 1; page <= maxPages; page++) {
        try {
          const response = await fetchJson<ComprasGovResponse>(
            `${BASE_URL}/modulo-contratacoes/1_consultarContratacoes_PNCP_14133?dataPublicacaoPncpInicial=${dateFrom}&dataPublicacaoPncpFinal=${dateTo}&codigoModalidade=${modality}&pagina=${page}&tamanhoPagina=50`,
            {
              provider: "compras-gov-fallback",
              timeoutMs: 15_000,
              headers: {
                "User-Agent": "Mozilla/5.0 (compatible; LicitaCheck/1.0)",
                "Accept": "application/json"
              }
            }
          );

          const items = response?.resultado ?? [];
          if (items.length === 0) break;

          for (const item of items) {
            const result = this.mapItem(item);
            if (result) results.push(result);
          }

          const total = response?.totalRegistros ?? 0;
          if (page * 50 >= total) break;

          await new Promise(r => setTimeout(r, 1200));
        } catch (error) {
          log.warn("compras.gov request failed", { modality, page, error: String(error) });
          break;
        }
      }
    }

    const seen = new Set<string>();
    const deduped = results.filter(item => {
      if (seen.has(item.fingerprint)) return false;
      seen.add(item.fingerprint);
      return true;
    });

    log.info("compras.gov fallback completed", { totalFound: deduped.length });
    return deduped;
  }

  private mapItem(item: ComprasGovContratacao): TenderSearchResult | null {
    const objeto = item.objetoCompra?.trim();
    if (!objeto || objeto.length < 8) return null;

    const orgao = item.orgaoEntidade?.razaoSocial ?? undefined;
    const modalidade = item.modalidadeNome ?? undefined;
    const numero = item.numeroControlePNCP ?? undefined;
    const dataPublicacao = normalizeDateBR(item.dataPublicacaoPncp ?? "") ?? undefined;
    const dataAbertura = normalizeDateBR(item.dataAberturaProposta ?? "") ?? undefined;
    const dataEncerramento = normalizeDateBR(item.dataEncerramentoProposta ?? "") ?? undefined;
    const valorEstimado = typeof item.valorTotalEstimado === "number" ? item.valorTotalEstimado : undefined;
    const uf = item.unidadeOrgao?.ufSigla ?? undefined;
    const status = item.situacaoCompraNome ?? undefined;
    const cnpj = item.orgaoEntidade?.cnpj ?? undefined;

    const processUrl = numero && cnpj
      ? `https://pncp.gov.br/app/editais/${cnpj}/${new Date().getFullYear()}/${numero}`
      : undefined;

    const classification = classifyTenderRelevance(objeto);
    const fingerprint = buildTenderFingerprint({
      sourceId: this.id,
      uf,
      orgao,
      modalidade,
      numero: numero ?? "",
      ano: new Date().getFullYear().toString(),
      objeto,
      dataAbertura
    });

    return {
      sourceId: this.id,
      sourceName: this.name,
      uf,
      portalUrl: BASE_URL,
      processUrl,
      orgao,
      modalidade,
      numero,
      objeto,
      dataPublicacao,
      dataAbertura,
      dataEncerramento,
      valorEstimado,
      status,
      detectedKeywords: classification.matchedKeywords,
      relevanceScore: classification.score,
      fingerprint
    };
  }
}

export const comprasGovFallbackConnector = new ComprasGovFallbackConnector();
