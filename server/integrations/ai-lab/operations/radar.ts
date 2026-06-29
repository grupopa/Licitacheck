/**
 * operations/radar.ts
 *
 * Radar operations for the AI Lab integration.
 * Handles opportunity search, contract listing, PCA queries, and gazette search.
 */
import { aiLabRequest } from "../client";
import { aiLabConfig } from "../config";
import type {
  RadarSearchInput,
  RadarSearchOutput,
  RadarContractsOutput,
  RadarPcaOutput,
  GazetteSearchInput,
  GazetteSearchOutput,
  GazetteConnectorHealth,
  AlertaLicitacaoSearchInput,
  AlertaLicitacaoSearchOutput,
  AlertaLicitacaoSyncInput,
  AlertaLicitacaoSyncOutput,
} from "../contracts";

function getServerApiKey(): string {
  const key = aiLabConfig.apiKey();
  if (!key) throw new Error("AI_LAB_API_KEY not configured");
  return key;
}

export async function searchOpportunities(
  input: RadarSearchInput,
  _userApiKey?: string
): Promise<RadarSearchOutput> {
  const apiKey = _userApiKey || getServerApiKey();
  const params = new URLSearchParams();
  // AI Lab `/radar/opportunities` filtra por texto via `query`.
  if (input.query) params.set("query", input.query);
  if (input.source) params.set("source", input.source);
  if (input.uf) params.set("uf", input.uf);
  if (input.modalidade) params.set("modalidade", String(input.modalidade));
  if (input.minRelevance) params.set("minRelevance", String(input.minRelevance));
  if (input.somenteAbertas) params.set("somenteAbertas", String(input.somenteAbertas));
  if (input.daysBack) params.set("daysBack", String(input.daysBack));
  // AI Lab API uses page/pageSize, not limit/offset
  const pageSize = input.limit ?? 20;
  const page = Math.floor((input.offset ?? 0) / pageSize) + 1;
  params.set("pageSize", String(pageSize));
  params.set("page", String(page));

  const raw = await aiLabRequest<any>({
    method: "GET",
    path: `/api/v1/radar/opportunities?${params.toString()}`,
    apiKey,
  });

  // Adapt response format: AI Lab returns { items, total, page, pageSize }
  // but LicitaCheck expects { editais, total, limit, offset, bySource }
  const items = raw.items ?? raw.editais ?? [];
  return {
    editais: items,
    total: raw.total ?? items.length,
    limit: raw.pageSize ?? pageSize,
    offset: ((raw.page ?? 1) - 1) * (raw.pageSize ?? pageSize),
    bySource: raw.stats?.bySource ?? raw.bySource ?? {},
  };
}

export async function listContracts(input: {
  q?: string;
  cnpjOrgao?: string;
  cnpjFornecedor?: string;
  uf?: string;
  limit?: number;
  offset?: number;
}): Promise<RadarContractsOutput> {
  const apiKey = getServerApiKey();
  const params = new URLSearchParams();
  if (input.q) params.set("q", input.q);
  if (input.cnpjOrgao) params.set("cnpjOrgao", input.cnpjOrgao);
  if (input.cnpjFornecedor) params.set("cnpjFornecedor", input.cnpjFornecedor);
  if (input.uf) params.set("uf", input.uf);
  params.set("limit", String(input.limit ?? 20));
  params.set("offset", String(input.offset ?? 0));

  return aiLabRequest<RadarContractsOutput>({
    method: "GET",
    path: `/api/v1/radar/contracts?${params.toString()}`,
    apiKey,
  });
}

export async function listPca(input: {
  q?: string;
  cnpjOrgao?: string;
  uf?: string;
  limit?: number;
  offset?: number;
}): Promise<RadarPcaOutput> {
  const apiKey = getServerApiKey();
  const params = new URLSearchParams();
  if (input.q) params.set("q", input.q);
  if (input.cnpjOrgao) params.set("cnpjOrgao", input.cnpjOrgao);
  if (input.uf) params.set("uf", input.uf);
  params.set("limit", String(input.limit ?? 20));
  params.set("offset", String(input.offset ?? 0));

  return aiLabRequest<RadarPcaOutput>({
    method: "GET",
    path: `/api/v1/radar/pca?${params.toString()}`,
    apiKey,
  });
}

export async function searchGazette(
  input: GazetteSearchInput
): Promise<GazetteSearchOutput> {
  const apiKey = getServerApiKey();

  return aiLabRequest<GazetteSearchOutput>({
    method: "POST",
    path: "/api/v1/radar/gazette/search",
    body: input,
    apiKey,
  });
}

export async function getGazetteHealth(): Promise<{ connectors: GazetteConnectorHealth[] }> {
  const apiKey = getServerApiKey();

  return aiLabRequest<{ connectors: GazetteConnectorHealth[] }>({
    method: "GET",
    path: "/api/v1/radar/gazette/health",
    apiKey,
  });
}

export async function searchAlertaLicitacao(
  input: AlertaLicitacaoSearchInput
): Promise<AlertaLicitacaoSearchOutput> {
  const apiKey = getServerApiKey();
  const params = new URLSearchParams();
  if (input.uf) params.set("uf", input.uf);
  if (input.palavra_chave) params.set("palavra_chave", input.palavra_chave);
  if (input.pagina) params.set("pagina", String(input.pagina));
  params.set("licitacoesPorPagina", String(input.licitacoesPorPagina ?? 20));
  if (input.municipio_ibge) params.set("municipio_ibge", input.municipio_ibge);
  if (input.modalidade) params.set("modalidade", input.modalidade);

  return aiLabRequest<AlertaLicitacaoSearchOutput>({
    method: "GET",
    path: `/api/v1/radar/alerta/search?${params.toString()}`,
    apiKey,
  });
}

export async function syncAlertaLicitacao(
  input: AlertaLicitacaoSyncInput
): Promise<AlertaLicitacaoSyncOutput> {
  const apiKey = getServerApiKey();

  return aiLabRequest<AlertaLicitacaoSyncOutput>({
    method: "POST",
    path: "/api/v1/radar/alerta/sync",
    body: input,
    apiKey,
  });
}

export async function getAlertaHealth(): Promise<GazetteConnectorHealth> {
  const apiKey = getServerApiKey();

  return aiLabRequest<GazetteConnectorHealth>({
    method: "GET",
    path: "/api/v1/radar/alerta/health",
    apiKey,
  });
}
