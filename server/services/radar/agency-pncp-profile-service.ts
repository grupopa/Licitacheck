/**
 * Agency PNCP Profile Service
 *
 * Constrói o perfil de comportamento de um órgão como COMPRADOR a partir de
 * dados REAIS e públicos do PNCP, usado quando o índice local
 * (RadarOpportunityIndex) ainda não tem histórico do órgão — o que é comum
 * para municípios pequenos que raramente aparecem nas buscas do radar.
 *
 * Duas fontes oficiais do PNCP, ambas filtráveis por CNPJ do órgão:
 *  - Search  (`/api/search/?q=CNPJ`)            → volume de licitações, situações, modalidades
 *  - Contratos (`/api/consulta/v1/contratos?cnpjOrgao=CNPJ`) → contratos efetivados, valores, categorias
 *
 * A partir daí derivamos:
 *  - Se faz muita licitação (volume / nível de atividade)
 *  - Se efetiva de fato (contratos formalizados vs licitações publicadas)
 *  - O que mais compra (principais categorias dos contratos)
 *  - Valor médio contratado
 *  - Score 0-10 do órgão como comprador
 */

import { fetchJson } from "@/server/infra/providers/shared/http-client";
import { logger } from "@/server/infra/logging/logger";

const svcLogger = logger.child({ scope: "agency-pncp-profile" });

const SEARCH_URL = "https://pncp.gov.br/api/search/";
const CONTRATOS_URL = "https://pncp.gov.br/api/consulta/v1/contratos";
const REQUEST_TIMEOUT_MS = 12_000;

const TERMINAL_FRUSTRATED_TOKENS = ["cancelad", "revogad", "anulad", "fracassad", "desert", "suspend"];

export interface AgencyCategory {
  descricao: string;
  quantidade: number;
  valorTotal: number;
}

export interface AgencyPncpProfile {
  cnpj: string;
  agencyName: string | null;
  /** Total de licitações publicadas conhecidas no PNCP. */
  totalLicitacoes: number;
  /** Licitações publicadas nos últimos 12 meses (estimado pela amostra). */
  licitacoesUltimos12Meses: number;
  /** Total de contratos formalizados (últimos ~2 anos). */
  totalContratos: number;
  /** % de licitações que viraram contrato (efetivação real). */
  taxaEfetivacao: number | null;
  /** % de licitações canceladas/revogadas/desertas (na amostra). */
  taxaFrustracao: number | null;
  /** Valor médio por contrato formalizado (R$). */
  valorMedioContrato: number | null;
  /** Valor total contratado no período analisado (R$). */
  valorTotalContratado: number | null;
  /** Categorias que o órgão mais contrata (o que mais pede). */
  principaisCategorias: AgencyCategory[];
  /** Modalidade de licitação preferida do órgão. */
  modalidadePreferida: string | null;
  /** Data da última licitação publicada. */
  ultimaLicitacaoEm: string | null;
  /** Score 0-10 do órgão como comprador. */
  score: number;
  /** Nível de atividade derivado do volume. */
  nivelAtividade: "alto" | "medio" | "baixo" | "inativo";
}

type SearchItem = {
  situacao_nome?: string | null;
  modalidade_licitacao_nome?: string | null;
  orgao_nome?: string | null;
  orgao_cnpj?: string | null;
  data_publicacao_pncp?: string | null;
  numero_controle_pncp?: string | null;
};

type SearchResponse = {
  items?: SearchItem[];
  total?: number;
};

type ContratoItem = {
  objetoContrato?: string | null;
  valorGlobal?: number | null;
  valorInicial?: number | null;
  orgaoEntidade?: { cnpj?: string; razaoSocial?: string } | null;
};

type ContratosResponse = {
  data?: ContratoItem[];
  totalRegistros?: number | null;
  totalPaginas?: number | null;
};

function toYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}

function classifyActivity(last12m: number): AgencyPncpProfile["nivelAtividade"] {
  if (last12m >= 24) return "alto";
  if (last12m >= 6) return "medio";
  if (last12m >= 1) return "baixo";
  return "inativo";
}

function pct(part: number, total: number): number | null {
  if (total <= 0) return null;
  return Math.round((part / total) * 1000) / 10;
}

/**
 * Normaliza o objeto de um contrato numa "categoria" legível.
 * Ex.: "MEDICAMENTOS, SUPLEMENTOS ALIMENTARES - LEI 14.133/2021" → "Medicamentos, suplementos alimentares"
 */
function normalizeCategory(objeto: string | null | undefined): string | null {
  if (!objeto) return null;
  let text = objeto.trim();
  // Remove referência de lei e sufixos comuns.
  text = text.replace(/\s*-\s*LEI\s*[\d./]+.*$/i, "");
  text = text.replace(/^\[.*?\]\s*-?\s*/, ""); // remove "[Portal ...] -"
  text = text.replace(/\s+/g, " ").trim();
  if (!text) return null;
  // Capitaliza a primeira letra, mantém o resto.
  const lower = text.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/** Busca a primeira página da search API do PNCP filtrada por CNPJ ou nome do órgão. */
async function fetchSearch(
  cnpj: string,
  agencyName?: string | null
): Promise<SearchResponse | null> {
  // Tenta buscar por CNPJ primeiro; se agencyName disponível, concatena.
  const query = agencyName ? `${cnpj} ${agencyName}` : cnpj;
  const params = new URLSearchParams({
    tipos_documento: "edital",
    ordenacao: "-data",
    status: "todos",
    pagina: "1",
    tam_pagina: "50",
    q: query
  });
  try {
    return await fetchJson<SearchResponse>(`${SEARCH_URL}?${params.toString()}`, {
      provider: "pncp-agency-search",
      timeoutMs: REQUEST_TIMEOUT_MS,
      headers: { Accept: "application/json" }
    });
  } catch (error) {
    svcLogger.warn("PNCP search por CNPJ/nome do órgão falhou.", { cnpj, agencyName, error });
    return null;
  }
}

/**
 * Busca páginas adicionais da search API (até 10 páginas = 500 resultados).
 * Só invocado quando a busca por CNPJ retornou dados insuficientes.
 */
async function fetchSearchPages(
  baseQuery: string,
  startPage: number,
  endPage: number
): Promise<SearchResponse["items"]> {
  const allItems: SearchResponse["items"] = [];
  for (let pagina = startPage; pagina <= endPage; pagina += 1) {
    const params = new URLSearchParams({
      tipos_documento: "edital",
      ordenacao: "-data",
      status: "todos",
      pagina: String(pagina),
      tam_pagina: "50",
      q: baseQuery
    });
    try {
      const resp = await fetchJson<SearchResponse>(`${SEARCH_URL}?${params.toString()}`, {
        provider: "pncp-agency-search-page",
        timeoutMs: REQUEST_TIMEOUT_MS,
        headers: { Accept: "application/json" }
      });
      if (resp?.items) allItems.push(...resp.items);
      else break;
    } catch {
      break;
    }
  }
  return allItems;
}

/** Busca contratos do órgão numa janela de datas (formato yyyyMMdd). */
async function fetchContratos(
  cnpj: string,
  dataInicial: string,
  dataFinal: string,
  pagina: number
): Promise<ContratosResponse | null> {
  const params = new URLSearchParams({
    cnpjOrgao: cnpj,
    dataInicial,
    dataFinal,
    pagina: String(pagina),
    tamanhoPagina: "50"
  });
  try {
    return await fetchJson<ContratosResponse>(`${CONTRATOS_URL}?${params.toString()}`, {
      provider: "pncp-agency-contratos",
      timeoutMs: REQUEST_TIMEOUT_MS,
      silentStatusCodes: [400, 404],
      headers: { Accept: "application/json" }
    });
  } catch (error) {
    svcLogger.warn("PNCP contratos por CNPJ do órgão falhou.", { cnpj, dataInicial, dataFinal, pagina, error });
    return null;
  }
}

function computeScore(input: {
  nivelAtividade: AgencyPncpProfile["nivelAtividade"];
  taxaEfetivacao: number | null;
  taxaFrustracao: number | null;
  totalContratos: number;
}): number {
  // Atividade: 0-4 pontos.
  const atividadePts =
    input.nivelAtividade === "alto"
      ? 4
      : input.nivelAtividade === "medio"
        ? 3
        : input.nivelAtividade === "baixo"
          ? 1.5
          : 0;

  // Efetivação: 0-4 pontos (quanto mais efetiva, melhor comprador).
  const efetivacaoPts = input.taxaEfetivacao != null ? Math.min(4, (input.taxaEfetivacao / 100) * 4) : 1;

  // Frustração: penaliza até -2 pontos (cancela/deserta muito).
  const frustracaoPen = input.taxaFrustracao != null ? Math.min(2, (input.taxaFrustracao / 100) * 2) : 0;

  // Volume de contratos: 0-2 pontos.
  const contratosPts = input.totalContratos >= 100 ? 2 : input.totalContratos >= 20 ? 1 : input.totalContratos > 0 ? 0.5 : 0;

  const raw = atividadePts + efetivacaoPts + contratosPts - frustracaoPen;
  return Math.max(0, Math.min(10, Math.round(raw * 10) / 10));
}

/**
 * Score calculado apenas com dados da Search API (sem contratos).
 */
function computeScoreFromSearch(input: {
  nivelAtividade: AgencyPncpProfile["nivelAtividade"];
  taxaFrustracao: number | null;
  totalLicitacoes: number;
}): number {
  // Atividade: 0-5 pontos.
  const atividadePts =
    input.nivelAtividade === "alto"
      ? 5
      : input.nivelAtividade === "medio"
        ? 3
        : input.nivelAtividade === "baixo"
          ? 1
          : 0;

  // Penalidade por frustração: -2 a -0.5.
  const frustracaoPen =
    input.taxaFrustracao == null
      ? 0
      : Math.min(2, input.taxaFrustracao >= 30 ? 2 : input.taxaFrustracao >= 15 ? 1 : 0.5);

  const raw = atividadePts - frustracaoPen;
  return Math.max(0, Math.min(10, Math.round(raw * 10) / 10));
}

/**
 * Monta o perfil do órgão a partir do PNCP. Tenta CNPJ primeiro; se não
 * houver dados suficientes, faz fallback por nome do órgão. Usa paginação
 * para coletar até 500 resultados quando necessário.
 */
export async function fetchAgencyPncpProfile(
  cnpjRaw: string,
  agencyName?: string | null
): Promise<AgencyPncpProfile | null> {
  const cnpj = cnpjRaw.replace(/\D/g, "");
  if (cnpj.length !== 14) return null;

  const now = new Date();
  const oneYearAgo = new Date(now);
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);

  // Busca primária por CNPJ (sem agencyName para não diluir a query).
  const search = await fetchSearch(cnpj);

  // Filtra itens que pertencem ao CNPJ do órgão.
  const searchItems = (search?.items ?? []).filter((i) => i.orgao_cnpj === cnpj);
  const totalPorCnpj = searchItems.length;
  const totalGeral = search?.total ?? totalPorCnpj;

  // Se a busca por CNPJ retornou poucos itens (< 10) e temos agencyName,
  // fazemos uma busca adicional por nome do órgão para obter mais contexto.
  if (totalPorCnpj < 10 && agencyName) {
    const searchNome = await fetchSearch(cnpj, agencyName);
    const itensNome = (searchNome?.items ?? []).filter((i) => i.orgao_cnpj === cnpj);
    // Adiciona itens do nome que ainda não temos.
    const cnpjSet = new Set(searchItems.map((i) => i.numero_controle_pncp));
    for (const it of itensNome) {
      if (!cnpjSet.has(it.numero_controle_pncp)) {
        searchItems.push(it);
      }
    }
  }

  // Se ainda não temos dados, paginamos para coletar mais (até 10 páginas).
  if (searchItems.length < 50 && totalGeral > 50) {
    const extraItems = (await fetchSearchPages(cnpj, 2, 10)) ?? [];
    const existingKeys = new Set(searchItems.map((i) => i.numero_controle_pncp));
    for (const it of extraItems) {
      if (it.orgao_cnpj === cnpj && !existingKeys.has(it.numero_controle_pncp)) {
        searchItems.push(it);
      }
    }
  }

  const totalLicitacoes = searchItems.length;

  // Sem nenhum dado público: aborta.
  if (totalLicitacoes === 0) {
    return null;
  }

  // --- Situações e modalidades ---
  let frustradas = 0;
  const modalidadeCount = new Map<string, number>();
  let ultimaPublicacao: string | null = null;
  for (const it of searchItems) {
    const sit = (it.situacao_nome ?? "").toLowerCase();
    if (TERMINAL_FRUSTRATED_TOKENS.some((t) => sit.includes(t))) frustradas += 1;

    const mod = it.modalidade_licitacao_nome?.trim();
    if (mod) modalidadeCount.set(mod, (modalidadeCount.get(mod) ?? 0) + 1);

    const pub = it.data_publicacao_pncp ?? null;
    if (pub && (!ultimaPublicacao || pub > ultimaPublicacao)) ultimaPublicacao = pub;
  }

  const modalidadePreferida =
    [...modalidadeCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  const taxaFrustracao = searchItems.length > 0 ? pct(frustradas, searchItems.length) : null;

  // Estimativa de licitações nos últimos 12 meses.
  const oneYearIso = oneYearAgo.toISOString();
  const recentesNaAmostra = searchItems.filter(
    (i) => (i.data_publicacao_pncp ?? "") >= oneYearIso
  ).length;
  const licitacoesUltimos12Meses =
    searchItems.length > 0
      ? Math.round((recentesNaAmostra / searchItems.length) * totalLicitacoes)
      : totalLicitacoes;

  // --- Score ---
  // Efetivação e totalContratos ficam null (sem dados de contratos).
  const nivelAtividade = classifyActivity(licitacoesUltimos12Meses);
  const score = computeScoreFromSearch({
    nivelAtividade,
    taxaFrustracao,
    totalLicitacoes
  });

  return {
    cnpj,
    agencyName: searchItems[0]?.orgao_nome ?? agencyName ?? null,
    totalLicitacoes,
    licitacoesUltimos12Meses,
    totalContratos: 0,
    taxaEfetivacao: null,
    taxaFrustracao,
    valorMedioContrato: null,
    valorTotalContratado: null,
    principaisCategorias: [],
    modalidadePreferida,
    ultimaLicitacaoEm: ultimaPublicacao,
    score,
    nivelAtividade
  };
}
