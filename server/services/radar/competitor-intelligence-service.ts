/**
 * Serviço de Inteligência de Concorrentes
 *
 * Baseado no SmartLic (tjsasakifln/SmartLic)
 *
 * Analisa concorrentes em licitações públicas usando dados do AI Lab:
 * - Dependência de contratos públicos (% da receita que vem do governo)
 * - Histórico de contratos ganhos
 * - Perfil de competitividade
 * - Scoring de rivalidade
 * - Sanções (CEIS/CNEP) via integração externa
 */

import { prisma } from '@/server/infra/database/db';
import { logger } from '@/server/infra/logging/logger';
import { searchRadarContracts } from '@/server/infra/clients/ai-lab';

// ─── Interfaces ───────────────────────────────────────────────────────────────

export interface ConcorrenteProfile {
  cnpj: string;
  razao_social?: string;
  nome_fantasia?: string;
  porte?: string;
  cnae_principal?: string;
  fundacao?: string;
}

export interface ContratoHistorico {
  orgao: string;
  objeto: string;
  valor: number;
  data_inicio: string;
  data_fim?: string;
  modalidade?: string;
  uf?: string;
}

export interface CompetitorIntelligence {
  perfil: ConcorrenteProfile;
  dependencia_score: number;        // 0-100 (% estimada de receita do governo)
  dependencia_nivel: 'BAIXA' | 'MEDIA' | 'ALTA' | 'CRITICA';
  contratos_recentes: number;       // Últimos 12 meses
  valor_total_contratos: number;
  setores_primarios: string[];
  ultimo_contrato?: ContratoHistorico;
  resumo_estrategico: string;
  alertas: string[];
}

export interface ConcorrenteComparativo {
  meu_cnpj: string;
  concorrentes: CompetitorIntelligence[];
  analise_mercado: string;
  recomendacoes: string[];
}

// ─── Constantes ───────────────────────────────────────────────────────────────

const DEPENDENCIA_THRESHOLDS = {
  BAIXA: 20,    // < 20% da receita do governo
  MEDIA: 50,    // 20-50%
  ALTA: 80,     // 50-80%
  CRITICA: 100, // > 80%
};

// ─── Funções Principais ───────────────────────────────────────────────────────

export function calcularDependenciaScore(
  valorTotalContratos: number,
  receitaEstimada?: number
): { score: number; nivel: string } {
  if (!receitaEstimada || receitaEstimada <= 0) {
    // Sem dados de receita, estimar pelo volume de contratos
    if (valorTotalContratos > 10_000_000) return { score: 90, nivel: 'CRITICA' };
    if (valorTotalContratos > 5_000_000) return { score: 70, nivel: 'ALTA' };
    if (valorTotalContratos > 1_000_000) return { score: 45, nivel: 'MEDIA' };
    return { score: 15, nivel: 'BAIXA' };
  }

  const score = Math.round((valorTotalContratos / receitaEstimada) * 100);
  const nivel =
    score >= DEPENDENCIA_THRESHOLDS.CRITICA ? 'CRITICA' :
    score >= DEPENDENCIA_THRESHOLDS.ALTA ? 'ALTA' :
    score >= DEPENDENCIA_THRESHOLDS.MEDIA ? 'MEDIA' :
    'BAIXA';

  return { score: Math.min(100, score), nivel };
}

export async function buscarContratosFornecedor(
  cnpj: string,
  mesesRecentes: number = 12
): Promise<ContratoHistorico[]> {
  try {
    // Buscar contratos no AI Lab por CNPJ do fornecedor
    const response = await searchRadarContracts({
      cnpjFornecedor: cnpj,
      limit: 100
    });

    if (!response.contracts?.length) {
      logger.info('competitor-intelligence: no contracts found for CNPJ', { cnpj });
      return [];
    }

    const dataLimite = new Date();
    dataLimite.setMonth(dataLimite.getMonth() - mesesRecentes);

    return response.contracts
      .filter(c => {
        const dataAssinatura = c.dataAssinatura ? new Date(c.dataAssinatura) : null;
        return dataAssinatura && dataAssinatura >= dataLimite;
      })
      .map(c => ({
        orgao: c.razaoSocialOrgao ?? 'Órgão não identificado',
        objeto: c.objetoContrato ?? '',
        valor: c.valorGlobal ?? 0,
        data_inicio: c.dataAssinatura,
        data_fim: c.dataFimVigencia,
        modalidade: undefined,
        uf: c.uf ?? undefined
      }));
  } catch (error) {
    logger.error('competitor-intelligence: failed to fetch contracts', {
      cnpj,
      error: error instanceof Error ? error.message : String(error)
    });
    return [];
  }
}

export async function gerarInteligenciaConcorrente(
  perfil: ConcorrenteProfile,
  contratos: ContratoHistorico[],
  receitaEstimada?: number
): Promise<CompetitorIntelligence> {
  const valorTotal = contratos.reduce((sum, c) => sum + (c.valor || 0), 0);
  const { score, nivel } = calcularDependenciaScore(valorTotal, receitaEstimada);

  // Identificar setores primários
  const setoresMap = new Map<string, number>();
  for (const c of contratos) {
    const setor = inferirSetor(c.objeto);
    setoresMap.set(setor, (setoresMap.get(setor) || 0) + 1);
  }
  const setoresPrimarios = Array.from(setoresMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([setor]) => setor);

  // Alertas
  const alertas: string[] = [];
  if (nivel === 'CRITICA') {
    alertas.push('🚨 ALTA DEPENDÊNCIA de contratos públicos — risco de descontinuidade operacional se perder licitações.');
  }
  if (nivel === 'ALTA') {
    alertas.push('⚠️ Dependência significativa de contratos públicos — diversificar carteira de clientes é recomendado.');
  }
  if (contratos.length === 0) {
    alertas.push('📭 Nenhum contrato público recente encontrado — pode ser novo entrante ou atuar em outros segmentos.');
  }

  // Resumo estratégico
  const resumoEstrategico = gerarResumoEstrategico(perfil, contratos, score, nivel, setoresPrimarios);

  return {
    perfil,
    dependencia_score: score,
    dependencia_nivel: nivel as any,
    contratos_recentes: contratos.length,
    valor_total_contratos: valorTotal,
    setores_primarios: setoresPrimarios,
    ultimo_contrato: contratos[0],
    resumo_estrategico: resumoEstrategico,
    alertas,
  };
}

function inferirSetor(objeto: string): string {
  const obj = objeto.toLowerCase();
  if (obj.includes('ti') || obj.includes('software') || obj.includes('informática') || obj.includes('tecnologia')) return 'Tecnologia';
  if (obj.includes('obra') || obj.includes('construção') || obj.includes('engenharia')) return 'Construção';
  if (obj.includes('aliment') || obj.includes('gênero') || obj.includes('merenda')) return 'Alimentação';
  if (obj.includes('saúde') || obj.includes('medic') || obj.includes('hospital')) return 'Saúde';
  if (obj.includes('limpeza') || obj.includes('conservação') || obj.includes('asseio')) return 'Facilities';
  if (obj.includes('transporte') || obj.includes('veículo') || obj.includes('frota')) return 'Transporte';
  if (obj.includes('segurança') || obj.includes('vigilância')) return 'Segurança';
  if (obj.includes('consult') || obj.includes('assessor')) return 'Consultoria';
  return 'Outros';
}

function gerarResumoEstrategico(
  perfil: ConcorrenteProfile,
  contratos: ContratoHistorico[],
  score: number,
  nivel: string,
  setores: string[]
): string {
  const nome = perfil.nome_fantasia || perfil.razao_social || 'Fornecedor';
  const partes: string[] = [];

  partes.push(`${nome} possui ${contratos.length} contratos públicos recentes`);

  if (contratos.length > 0) {
    const valorTotal = contratos.reduce((s, c) => s + (c.valor || 0), 0);
    partes.push(`totalizando R$ ${valorTotal.toLocaleString('pt-BR')}`);

    if (setores.length > 0) {
      partes.push(`com foco em ${setores.join(', ')}`);
    }
  }

  partes.push(`. Dependência de contratos públicos: ${nivel} (${score}%).`);

  if (nivel === 'ALTA' || nivel === 'CRITICA') {
    partes.push(`Este concorrente depende fortemente de licitações — pode ser agressivo em disputas.`);
  } else if (nivel === 'MEDIA') {
    partes.push(`Concorrente com presença moderada no setor público.`);
  } else {
    partes.push(`Baixa dependência de contratos públicos — pode não priorizar licitações.`);
  }

  return partes.join(' ');
}

export async function gerarComparativoConcorrentes(
  meuCnpj: string,
  concorrentesCnpj: string[]
): Promise<ConcorrenteComparativo> {
  const resultados: CompetitorIntelligence[] = [];

  for (const cnpj of concorrentesCnpj) {
    const contratos = await buscarContratosFornecedor(cnpj);
    const intel = await gerarInteligenciaConcorrente(
      { cnpj },
      contratos
    );
    resultados.push(intel);
  }

  // Ordenar por dependência (mais dependentes primeiro = mais agressivos)
  resultados.sort((a, b) => b.dependencia_score - a.dependencia_score);

  const analiseMercado = gerarAnaliseMercado(resultados);
  const recomendacoes = gerarRecomendacoes(resultados);

  return {
    meu_cnpj: meuCnpj,
    concorrentes: resultados,
    analise_mercado: analiseMercado,
    recomendacoes,
  };
}

function gerarAnaliseMercado(concorrentes: CompetitorIntelligence[]): string {
  if (!concorrentes.length) return 'Nenhum concorrente analisado.';

  const altaDependencia = concorrentes.filter(c => c.dependencia_nivel === 'ALTA' || c.dependencia_nivel === 'CRITICA');
  const baixaDependencia = concorrentes.filter(c => c.dependencia_nivel === 'BAIXA');

  const partes: string[] = [];
  partes.push(`Análise de ${concorrentes.length} concorrentes:`);

  if (altaDependencia.length > 0) {
    partes.push(`${altaDependencia.length} concorrentes têm ALTA dependência de contratos públicos — serão agressivos em disputas.`);
  }
  if (baixaDependencia.length > 0) {
    partes.push(`${baixaDependencia.length} concorrentes têm BAIXA dependência — podem não priorizar todas as licitações.`);
  }

  return partes.join(' ');
}

function gerarRecomendacoes(concorrentes: CompetitorIntelligence[]): string[] {
  const recomendacoes: string[] = [];

  const altaDependencia = concorrentes.filter(c => c.dependencia_nivel === 'ALTA' || c.dependencia_nivel === 'CRITICA');

  if (altaDependencia.length > 0) {
    recomendacoes.push(`Cuidado com ${altaDependencia.length} concorrentes de alta dependência — estratégia de preço agressivo pode ser necessária.`);
  }

  if (concorrentes.some(c => c.contratos_recentes === 0)) {
    recomendacoes.push('Alguns concorrentes não têm contratos recentes — podem estar entrando no mercado agora.');
  }

  recomendacoes.push('Monitore o PNCP regularmente para acompanhar novos contratos dos concorrentes.');

  return recomendacoes;
}
