/**
 * Agency Behavior Service
 *
 * Calcula o perfil de comportamento de um órgão como COMPRADOR a partir
 * dos dados reais agregados em RadarOpportunityIndex.
 *
 * Ao contrário do scoring (que mede o histórico DA EMPRESA no órgão), este
 * service mede o comportamento do PRÓPRIO ÓRGÃO: se publica e efetiva as
 * compras, se cancela/deserta com frequência ("publica mas não pede"),
 * o quão ativo e transparente ele é.
 *
 * Fonte: RadarOpportunityIndex (situacaoNormalized, datas, itens).
 */

import { prisma } from "@/server/infra/database/db";
import { parseNumeroControlePncp } from "@/server/services/radar/radar-utils";
import { normalizeAgencyName } from "@/server/services/radar/opportunity-normalization";

const TERMINAL_EFFECTIVE_TOKENS = ["homologad", "encerrad", "finalizad", "adjudicad"];
const TERMINAL_FRUSTRATED_TOKENS = ["cancelad", "revogad", "anulad", "fracassad", "desert", "suspend"];

export interface AgencyBehaviorProfile {
  cnpj: string | null;
  agencyName: string | null;
  /** Total de licitações conhecidas do órgão na base. */
  totalLicitacoes: number;
  /** Licitações publicadas nos últimos 12 meses. */
  licitacoesUltimos12Meses: number;
  /** Licitações publicadas nos últimos 90 dias. */
  licitacoesUltimos90Dias: number;
  /** % de licitações efetivadas (homologadas/encerradas) entre as terminais. */
  taxaEfetivacao: number | null;
  /** % de licitações frustradas (canceladas/desertas/fracassadas) entre as terminais. */
  taxaFrustracao: number | null;
  /** % de licitações com itens detalhados (transparência). */
  taxaTransparencia: number | null;
  /** Valor estimado médio das licitações (R$), quando disponível. */
  valorEstimadoMedio: number | null;
  /** Data da última licitação publicada. */
  ultimaLicitacaoEm: string | null;
  /** Nível de atividade derivado do volume recente. */
  nivelAtividade: "alto" | "medio" | "baixo" | "inativo";
  /** Quantidade de licitações usadas no cálculo de taxas terminais. */
  amostraTerminal: number;
}

function classifyActivity(last12m: number): AgencyBehaviorProfile["nivelAtividade"] {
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
 * Resolve o filtro de identificação do órgão. Prefere o CNPJ; cai para
 * agencyNormalized quando o CNPJ não está disponível.
 */
function buildAgencyWhere(cnpj: string | null, agencyNormalized: string | null) {
  if (cnpj) return { cnpj };
  if (agencyNormalized) return { agencyNormalized };
  return null;
}

export async function getAgencyBehaviorProfile(params: {
  cnpj?: string | null;
  agencyName?: string | null;
  agencyNormalized?: string | null;
  numeroControlePncp?: string | null;
}): Promise<AgencyBehaviorProfile | null> {
  const cnpjFromControl = params.numeroControlePncp
    ? parseNumeroControlePncp(params.numeroControlePncp)?.cnpj ?? null
    : null;
  const cnpj = (params.cnpj?.replace(/\D/g, "") || cnpjFromControl) || null;
  const normalizedAgency =
    params.agencyNormalized?.trim().toLowerCase() ||
    normalizeAgencyName(params.agencyName ?? null) ||
    null;
  const where = buildAgencyWhere(cnpj, normalizedAgency);

  if (!where) return null;

  const now = new Date();
  const twelveMonthsAgo = new Date(now);
  twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 12);
  const ninetyDaysAgo = new Date(now);
  ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);

  const records = await prisma.radarOpportunityIndex
    .findMany({
      where,
      select: {
        situacaoNormalized: true,
        queryTextNormalized: true,
        dataPublicacaoPncp: true,
        valorTotalEstimado: true,
        normalizedItemCount: true,
        agency: true
      },
      take: 2000,
      orderBy: { dataPublicacaoPncp: "desc" }
    })
    .catch(() => [] as Array<{
      situacaoNormalized: string | null;
      queryTextNormalized: string | null;
      dataPublicacaoPncp: Date | null;
      valorTotalEstimado: number | null;
      normalizedItemCount: number;
      agency: string | null;
    }>);

  if (records.length === 0) {
    return {
      cnpj,
      agencyName: params.agencyName ?? null,
      totalLicitacoes: 0,
      licitacoesUltimos12Meses: 0,
      licitacoesUltimos90Dias: 0,
      taxaEfetivacao: null,
      taxaFrustracao: null,
      taxaTransparencia: null,
      valorEstimadoMedio: null,
      ultimaLicitacaoEm: null,
      nivelAtividade: "inativo",
      amostraTerminal: 0
    };
  }

  let last12m = 0;
  let last90d = 0;
  let efetivadas = 0;
  let frustradas = 0;
  let terminais = 0;
  let comItens = 0;
  let somaValores = 0;
  let countValores = 0;
  let ultimaPublicacao: Date | null = null;

  for (const record of records) {
    const pub = record.dataPublicacaoPncp;
    if (pub) {
      if (!ultimaPublicacao || pub > ultimaPublicacao) ultimaPublicacao = pub;
      if (pub >= twelveMonthsAgo) last12m += 1;
      if (pub >= ninetyDaysAgo) last90d += 1;
    }

    const searchable = `${record.queryTextNormalized ?? ""} ${record.situacaoNormalized ?? ""}`.toLowerCase();
    const isEffective = TERMINAL_EFFECTIVE_TOKENS.some((t) => searchable.includes(t));
    const isFrustrated = TERMINAL_FRUSTRATED_TOKENS.some((t) => searchable.includes(t));

    if (isEffective || isFrustrated) {
      terminais += 1;
      // Frustração tem precedência: cancelad/revogad/desert é sinal forte.
      if (isFrustrated) frustradas += 1;
      else efetivadas += 1;
    }

    if (record.normalizedItemCount > 0) comItens += 1;

    if (record.valorTotalEstimado != null && record.valorTotalEstimado > 0) {
      somaValores += record.valorTotalEstimado;
      countValores += 1;
    }
  }

  return {
    cnpj,
    agencyName: params.agencyName ?? records[0]?.agency ?? null,
    totalLicitacoes: records.length,
    licitacoesUltimos12Meses: last12m,
    licitacoesUltimos90Dias: last90d,
    taxaEfetivacao: pct(efetivadas, terminais),
    taxaFrustracao: pct(frustradas, terminais),
    taxaTransparencia: pct(comItens, records.length),
    valorEstimadoMedio: countValores > 0 ? Math.round(somaValores / countValores) : null,
    ultimaLicitacaoEm: ultimaPublicacao?.toISOString() ?? null,
    nivelAtividade: classifyActivity(last12m),
    amostraTerminal: terminais
  };
}
