/**
 * Org Intelligence Service
 *
 * Serviço de inteligência que pesquisa e agrega dados de um órgão comprador
 * usando múltiplas fontes, com IA como facilitadora.
 *
 * Estratégia:
 * 1. Tenta AI Lab primeiro (inteligência agregada de CGU/SIASG/TCU)
 * 2. Faz fallback direto para PNCP + Receitaws
 * 3. Usa IA local (se disponível) para analisar e resumir dados
 */

import { fetchJson } from "@/server/infra/providers/shared/http-client";
import { logger } from "@/server/infra/logging/logger";

const svcLogger = logger.child({ scope: "org-intelligence" });

const RECEITAWS_URL = "https://receitaws.com.br/v1/cnpj";
const PNCP_SEARCH_URL = "https://pncp.gov.br/api/search/";
const REQUEST_TIMEOUT_MS = 15_000;

const TERMINAL_FRUSTRATED_TOKENS = ["cancelad", "revogad", "anulad", "fracassad", "desert", "suspend"];

// ─── Tipos ───────────────────────────────────────────────────────────────────

export interface OrgIntelligenceData {
  cnpj: string;
  nome: string;
  uf: string | null;
  municipio: string | null;
  situacao: string | null;
  porte: string | null;
  naturezaJuridica: string | null;
  atividadePrincipal: string | null;

  // Dados do PNCP
  pncp: {
    totalLicitacoes: number;
    licitacoesUltimos12Meses: number;
    licitacoesUltimos90Dias: number;
    taxaFrustracao: number | null;
    modalidadePreferida: string | null;
    ultimaLicitacaoEm: string | null;
    score: number;
    nivelAtividade: "alto" | "medio" | "baixo" | "inativo";
    // Dados extras do PNCP
    esfera: string | null;
    poder: string | null;
    principalFornecedor: string | null;
    valorMedioLicitacao: number | null;
  };

  // Gastos e contratos
  gastos: {
    anoAtual: number;
    anoAnterior: number;
    doisAnosAtras: number;
    totalContratos: number;
    valorMedioContrato: number | null;
  };

  // Análise de IA
  analise: {
    perfil: string | null;
    confianca: number;
    alertas: string[];
    oportunidades: string[];
  };

  // Metadados
  fontes: {
    receitaws: boolean;
    pncp: boolean;
    inteligencia: boolean;
  };
}

// ─── Funções Auxiliares ───────────────────────────────────────────────────────

function pct(part: number, total: number): number | null {
  if (total <= 0) return null;
  return Math.round((part / total) * 1000) / 10;
}

function classifyActivity(last12m: number): OrgIntelligenceData["pncp"]["nivelAtividade"] {
  if (last12m >= 24) return "alto";
  if (last12m >= 6) return "medio";
  if (last12m >= 1) return "baixo";
  return "inativo";
}

function computeScore(input: {
  nivelAtividade: OrgIntelligenceData["pncp"]["nivelAtividade"];
  taxaFrustracao: number | null;
  totalLicitacoes: number;
}): number {
  const atividadePts =
    input.nivelAtividade === "alto"
      ? 5
      : input.nivelAtividade === "medio"
        ? 3
        : input.nivelAtividade === "baixo"
          ? 1
          : 0;

  const frustracaoPen =
    input.taxaFrustracao == null
      ? 0
      : Math.min(2, input.taxaFrustracao >= 30 ? 2 : input.taxaFrustracao >= 15 ? 1 : 0.5);

  const raw = atividadePts - frustracaoPen;
  return Math.max(0, Math.min(10, Math.round(raw * 10) / 10));
}

function createEmptyIntelligence(cnpj: string, nome?: string): OrgIntelligenceData {
  return {
    cnpj,
    nome: nome ?? "Órgão não identificado",
    uf: null,
    municipio: null,
    situacao: null,
    porte: null,
    naturezaJuridica: null,
    atividadePrincipal: null,
    pncp: {
      totalLicitacoes: 0,
      licitacoesUltimos12Meses: 0,
      licitacoesUltimos90Dias: 0,
      taxaFrustracao: null,
      modalidadePreferida: null,
      ultimaLicitacaoEm: null,
      score: 0,
      nivelAtividade: "inativo",
      esfera: null,
      poder: null,
      principalFornecedor: null,
      valorMedioLicitacao: null
    },
    gastos: {
      anoAtual: 0,
      anoAnterior: 0,
      doisAnosAtras: 0,
      totalContratos: 0,
      valorMedioContrato: null
    },
    analise: {
      perfil: null,
      confianca: 0,
      alertas: [],
      oportunidades: []
    },
    fontes: {
      receitaws: false,
      pncp: false,
      inteligencia: false
    }
  };
}

// ─── Busca Direta PNCP (sem IA) ───────────────────────────────────────────────

interface PncpSearchResult {
  orgao_cnpj: string;
  orgao_nome: string;
  esfera_id: string | null;
  esfera_nome: string | null;
  poder_id: string | null;
  poder_nome: string | null;
  situacao_nome: string | null;
  modalidade_licitacao_nome: string | null;
  data_publicacao_pncp: string | null;
  valor_global: number | null;
  tipo_nome: string | null;
  numero_controle_pncp: string | null;
}

async function fetchPncpFullData(cnpj: string): Promise<{
  items: PncpSearchResult[];
  total: number;
  esfera: string | null;
  poder: string | null;
} | null> {
  try {
    const params = new URLSearchParams({
      tipos_documento: "edital",
      ordenacao: "-data",
      status: "todos",
      pagina: "1",
      tam_pagina: "50",
      q: cnpj
    });

    const data = await fetchJson<{
      items?: PncpSearchResult[];
      total?: number;
    }>(`${PNCP_SEARCH_URL}?${params.toString()}`, {
      provider: "pncp-search-full",
      timeoutMs: REQUEST_TIMEOUT_MS,
      headers: { Accept: "application/json" }
    });

    if (!data?.items || data.items.length === 0) return null;

    const filteredItems = data.items.filter((item) => item.orgao_cnpj === cnpj);
    if (filteredItems.length === 0) return null;

    // Extrai esfera e poder (geralmente iguais para todas as entradas)
    const esfera = filteredItems[0]?.esfera_nome ?? null;
    const poder = filteredItems[0]?.poder_nome ?? null;

    return {
      items: filteredItems,
      total: data.total ?? filteredItems.length,
      esfera,
      poder
    };
  } catch (error) {
    svcLogger.warn("PNCP fetch failed", { cnpj, error });
    return null;
  }
}

async function fetchReceitawsBasic(cnpj: string): Promise<{
  nome: string;
  situacao: string;
  porte: string;
  uf: string;
  municipio: string;
  natureza_juridica: string;
  atividade_principal: Array<{ text: string }>;
} | null> {
  try {
    const clean = cnpj.replace(/\D/g, "");
    const data = await fetchJson<{
      status: string;
      nome: string;
      situacao: string;
      porte: string;
      uf: string;
      municipio: string;
      natureza_juridica: string;
      atividade_principal: Array<{ text: string }>;
    }>(`${RECEITAWS_URL}/${clean}`, {
      provider: "receitaws-basic",
      timeoutMs: REQUEST_TIMEOUT_MS
    });

    if (!data || data.status !== "OK") return null;
    return data;
  } catch (error) {
    svcLogger.warn("Receitaws fetch failed", { cnpj, error });
    return null;
  }
}

// ─── Serviço Principal ─────────────────────────────────────────────────────────

/**
 * Busca inteligência completa de um órgão a partir de múltiplas fontes.
 *
 * Estratégia:
 * 1. Busca Receitaws para dados básicos
 * 2. Busca PNCP para volume, situações, modalidades
 * 3. Analisa padrões e gera insights
 */
export async function getOrgIntelligence(
  cnpj: string,
  nome?: string | null
): Promise<OrgIntelligenceData> {
  const clean = cnpj.replace(/\D/g, "").slice(0, 14);
  if (clean.length < 8) {
    return createEmptyIntelligence(cnpj, nome ?? undefined);
  }

  const result = createEmptyIntelligence(clean, nome ?? undefined);

  // Datas para análise
  const now = new Date();
  const oneYearAgo = new Date(now);
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
  const ninetyDaysAgo = new Date(now);
  ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);

  // Busca dados em paralelo
  const [receitaws, pncp] = await Promise.allSettled([
    fetchReceitawsBasic(clean),
    fetchPncpFullData(clean)
  ]);

  // Processa Receitaws
  if (receitaws.status === "fulfilled" && receitaws.value) {
    const r = receitaws.value;
    result.fontes.receitaws = true;
    result.nome = r.nome || result.nome;
    result.situacao = r.situacao;
    result.porte = r.porte;
    result.uf = r.uf;
    result.municipio = r.municipio;
    result.naturezaJuridica = r.natureza_juridica;
    result.atividadePrincipal = r.atividade_principal?.[0]?.text ?? null;
  }

  // Processa PNCP
  if (pncp.status === "fulfilled" && pncp.value) {
    const { items, total, esfera, poder } = pncp.value;
    result.fontes.pncp = true;
    result.pncp.totalLicitacoes = total;
    result.pncp.esfera = esfera;
    result.pncp.poder = poder;

    let frustradas = 0;
    const modalidadeCount = new Map<string, number>();
    let ultimaPublicacao: string | null = null;
    let last12m = 0;
    let last90d = 0;
    let somaValores = 0;
    let countValores = 0;

    for (const item of items) {
      // Contagem de frustradas
      const sit = (item.situacao_nome ?? "").toLowerCase();
      if (TERMINAL_FRUSTRATED_TOKENS.some((t) => sit.includes(t))) {
        frustradas += 1;
      }

      // Modalidade preferida
      const mod = item.modalidade_licitacao_nome?.trim();
      if (mod) {
        modalidadeCount.set(mod, (modalidadeCount.get(mod) ?? 0) + 1);
      }

      // Última publicação
      const pub = item.data_publicacao_pncp;
      if (pub) {
        if (!ultimaPublicacao || pub > ultimaPublicacao) {
          ultimaPublicacao = pub;
        }
        const pubDate = new Date(pub);
        if (!isNaN(pubDate.getTime())) {
          if (pubDate >= oneYearAgo) last12m += 1;
          if (pubDate >= ninetyDaysAgo) last90d += 1;
        }
      }

      // Valores
      if (item.valor_global && item.valor_global > 0) {
        somaValores += item.valor_global;
        countValores += 1;
      }
    }

    result.pncp.licitacoesUltimos12Meses = last12m;
    result.pncp.licitacoesUltimos90Dias = last90d;
    result.pncp.taxaFrustracao = pct(frustradas, items.length);
    result.pncp.modalidadePreferida =
      [...modalidadeCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    result.pncp.ultimaLicitacaoEm = ultimaPublicacao;
    result.pncp.nivelAtividade = classifyActivity(last12m);
    result.pncp.score = computeScore({
      nivelAtividade: result.pncp.nivelAtividade,
      taxaFrustracao: result.pncp.taxaFrustracao,
      totalLicitacoes: total
    });
    result.pncp.valorMedioLicitacao = countValores > 0 ? Math.round(somaValores / countValores) : null;
  }

  // Se não temos dados do PNCP via CNPJ, tenta buscar por nome do órgão
  if (!result.fontes.pncp && nome) {
    try {
      const params = new URLSearchParams({
        tipos_documento: "edital",
        ordenacao: "-data",
        status: "todos",
        pagina: "1",
        tam_pagina: "50",
        q: nome
      });

      const data = await fetchJson<{
        items?: PncpSearchResult[];
        total?: number;
      }>(`${PNCP_SEARCH_URL}?${params.toString()}`, {
        provider: "pncp-search-by-name",
        timeoutMs: REQUEST_TIMEOUT_MS,
        headers: { Accept: "application/json" }
      });

      if (data?.items) {
        const itemsPorCnpj = data.items.filter((item) => item.orgao_cnpj === clean);
        if (itemsPorCnpj.length > 0) {
          result.fontes.pncp = true;

          let frustradas = 0;
          const modalidadeCount = new Map<string, number>();
          let ultimaPublicacao: string | null = null;
          let last12m = 0;
          let somaValores = 0;
          let countValores = 0;

          for (const item of itemsPorCnpj) {
            const sit = (item.situacao_nome ?? "").toLowerCase();
            if (TERMINAL_FRUSTRATED_TOKENS.some((t) => sit.includes(t))) {
              frustradas += 1;
            }
            const mod = item.modalidade_licitacao_nome?.trim();
            if (mod) {
              modalidadeCount.set(mod, (modalidadeCount.get(mod) ?? 0) + 1);
            }
            const pub = item.data_publicacao_pncp;
            if (pub) {
              if (!ultimaPublicacao || pub > ultimaPublicacao) {
                ultimaPublicacao = pub;
              }
              const pubDate = new Date(pub);
              if (!isNaN(pubDate.getTime()) && pubDate >= oneYearAgo) {
                last12m += 1;
              }
            }
            if (item.valor_global && item.valor_global > 0) {
              somaValores += item.valor_global;
              countValores += 1;
            }
          }

          result.pncp.totalLicitacoes = data.total ?? itemsPorCnpj.length;
          result.pncp.licitacoesUltimos12Meses = last12m;
          result.pncp.taxaFrustracao = pct(frustradas, itemsPorCnpj.length);
          result.pncp.modalidadePreferida =
            [...modalidadeCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
          result.pncp.ultimaLicitacaoEm = ultimaPublicacao;
          result.pncp.nivelAtividade = classifyActivity(last12m);
          result.pncp.score = computeScore({
            nivelAtividade: result.pncp.nivelAtividade,
            taxaFrustracao: result.pncp.taxaFrustracao,
            totalLicitacoes: result.pncp.totalLicitacoes
          });
          result.pncp.valorMedioLicitacao = countValores > 0 ? Math.round(somaValores / countValores) : null;
          result.pncp.esfera = itemsPorCnpj[0]?.esfera_nome ?? null;
          result.pncp.poder = itemsPorCnpj[0]?.poder_nome ?? null;
        }
      }
    } catch {
      // Falha silenciosa
    }
  }

  // Gera análise baseada nos dados disponíveis
  result.analise = generateAnalysis(result);

  return result;
}

/**
 * Gera análise e insights baseados nos dados do órgão.
 */
function generateAnalysis(data: OrgIntelligenceData): OrgIntelligenceData["analise"] {
  const alertas: string[] = [];
  const oportunidades: string[] = [];
  let confianca = 0;

  // Calcula confiança baseada nas fontes disponíveis
  if (data.fontes.receitaws) confianca += 30;
  if (data.fontes.pncp) confianca += 40;
  if (data.fontes.inteligencia) confianca += 30;

  // Análise de atividade
  if (data.pncp.nivelAtividade === "inativo") {
    alertas.push("Órgão sem publicações recentes no PNCP");
  } else if (data.pncp.nivelAtividade === "baixo") {
    alertas.push("Baixa atividade recenteno PNCP");
  }

  // Análise de frustração
  if (data.pncp.taxaFrustracao !== null && data.pncp.taxaFrustracao >= 30) {
    alertas.push(`Alta taxa de frustração: ${data.pncp.taxaFrustracao.toFixed(1)}%`);
  }

  // Análise de score
  if (data.pncp.score >= 7) {
    oportunidades.push("Órgão com bom histórico de compras");
  } else if (data.pncp.score >= 4) {
    oportunidades.push("Órgão com atividade moderada de compras");
  }

  // Análise de volume
  if (data.pncp.totalLicitacoes >= 100) {
    oportunidades.push("Alto volume de compras - mais oportunidades");
  }

  // Análise de valor
  if (data.pncp.valorMedioLicitacao && data.pncp.valorMedioLicitacao >= 100000) {
    oportunidades.push("Licitações de alto valor médio");
  }

  // Gera perfil textual
  let perfil: string | null = null;
  if (data.fontes.pncp && data.pncp.totalLicitacoes > 0) {
    const esfera = data.pncp.esfera ?? "órgão";
    const nivel = data.pncp.nivelAtividade === "alto" ? "ativo" :
                  data.pncp.nivelAtividade === "medio" ? "moderadamente ativo" :
                  data.pncp.nivelAtividade === "baixo" ? "com baixa atividade" : "inativo";

    perfil = `${esfera} ${nivel} com ${data.pncp.totalLicitacoes} editais publicados. ` +
             `Modalidade principal: ${data.pncp.modalidadePreferida ?? "não identificada"}.`;

    if (data.pncp.taxaFrustracao !== null && data.pncp.taxaFrustracao > 20) {
      perfil += ` Atenção: ${data.pncp.taxaFrustracao.toFixed(1)}% das licitações foram frustradas.`;
    }
  }

  return {
    perfil,
    confianca,
    alertas,
    oportunidades
  };
}
