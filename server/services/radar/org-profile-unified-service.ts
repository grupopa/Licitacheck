/**
 * Org Profile Unified Service
 *
 * Serviço unificado que agrega dados de múltiplas fontes para construir
 * um perfil completo de um órgão comprador:
 *
 * 1. Receitaws API     → Dados básicos do CNPJ (nome, UF, municipio, status, porte)
 * 2. PNCP Search API  → Volume de editais, situações, modalidades, atividade
 * 3. Org Intelligence → Análise e insights baseados nos dados
 *
 * Retorna dados parciais disponíveis mesmo se algumas fontes falharem.
 */

import { getOrgIntelligence } from "@/server/services/radar/org-intelligence-service";

export interface UnifiedOrgProfile {
  cnpj: string;
  nome: string;
  nomeFantasia: string | null;
  uf: string | null;
  municipio: string | null;
  situacao: string | null;
  porte: string | null;
  naturezaJuridica: string | null;
  dataAbertura: string | null;
  atividadePrincipal: string | null;
  telefone: string | null;
  email: string | null;
  pncp: {
    totalLicitacoes: number;
    licitacoesUltimos12Meses: number;
    licitacoesUltimos90Dias: number;
    taxaFrustracao: number | null;
    modalidadePreferida: string | null;
    ultimaLicitacaoEm: string | null;
    score: number;
    nivelAtividade: "alto" | "medio" | "baixo" | "inativo";
    esfera: string | null;
    poder: string | null;
    valorMedioLicitacao: number | null;
  };
  aiLab: {
    gastosAnoAtual: number;
    gastosAnoAnterior: number;
    gastosDoisAnosAtras: number;
    totalContratos: number;
    valorMedioContrato: number | null;
    principaisCategorias: Array<{ funcao: string; valor: number }>;
  };
  analise: {
    perfil: string | null;
    confianca: number;
    alertas: string[];
    oportunidades: string[];
  };
  fontes: {
    receitaws: boolean;
    pncp: boolean;
    inteligencia: boolean;
  };
}

/**
 * Retorna perfil unificado de um órgão a partir de múltiplas fontes.
 * Sempre retorna um objeto (mesmo que parcialmente preenchido).
 */
export async function getUnifiedOrgProfile(
  cnpj: string,
  agencyName?: string | null
): Promise<UnifiedOrgProfile> {
  const intelligence = await getOrgIntelligence(cnpj, agencyName);

  return {
    cnpj: intelligence.cnpj,
    nome: intelligence.nome,
    nomeFantasia: null,
    uf: intelligence.uf,
    municipio: intelligence.municipio,
    situacao: intelligence.situacao,
    porte: intelligence.porte,
    naturezaJuridica: intelligence.naturezaJuridica,
    dataAbertura: null,
    atividadePrincipal: intelligence.atividadePrincipal,
    telefone: null,
    email: null,
    pncp: {
      totalLicitacoes: intelligence.pncp.totalLicitacoes,
      licitacoesUltimos12Meses: intelligence.pncp.licitacoesUltimos12Meses,
      licitacoesUltimos90Dias: intelligence.pncp.licitacoesUltimos90Dias,
      taxaFrustracao: intelligence.pncp.taxaFrustracao,
      modalidadePreferida: intelligence.pncp.modalidadePreferida,
      ultimaLicitacaoEm: intelligence.pncp.ultimaLicitacaoEm,
      score: intelligence.pncp.score,
      nivelAtividade: intelligence.pncp.nivelAtividade,
      esfera: intelligence.pncp.esfera,
      poder: intelligence.pncp.poder,
      valorMedioLicitacao: intelligence.pncp.valorMedioLicitacao
    },
    aiLab: {
      gastosAnoAtual: intelligence.gastos.anoAtual,
      gastosAnoAnterior: intelligence.gastos.anoAnterior,
      gastosDoisAnosAtras: intelligence.gastos.doisAnosAtras,
      totalContratos: intelligence.gastos.totalContratos,
      valorMedioContrato: intelligence.gastos.valorMedioContrato,
      principaisCategorias: []
    },
    analise: {
      perfil: intelligence.analise.perfil,
      confianca: intelligence.analise.confianca,
      alertas: intelligence.analise.alertas,
      oportunidades: intelligence.analise.oportunidades
    },
    fontes: {
      receitaws: intelligence.fontes.receitaws,
      pncp: intelligence.fontes.pncp,
      inteligencia: intelligence.fontes.inteligencia
    }
  };
}
