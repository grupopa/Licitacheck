/**
 * Serviço de Radar de Recorrência
 *
 * Baseado no SmartLic (tjsasakifln/SmartLic)
 *
 * Analisa contratos públicos que estão próximos do vencimento
 * para identificar oportunidades de renovação ou nova licitação.
 * "Saiba quais contratos vão vencer e quais órgãos vão comprar."
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// ─── Interfaces ───────────────────────────────────────────────────────────────

export interface ContratoVencendo {
  orgao: string;
  cnpj_orgao?: string;
  objeto: string;
  valor: number;
  data_inicio: string;
  data_fim: string;
  dias_ate_vencimento: number;
  status: 'VENCIDO' | 'VENCE_EM_30_DIAS' | 'VENCE_EM_90_DIAS' | 'VENCE_EM_180_DIAS' | 'VIGENTE';
  fornecedor_atual?: string;
  cnpj_fornecedor_atual?: string;
  modalidade_original?: string;
  uf?: string;
  municipio?: string;
  probabilidade_nova_licitacao: 'ALTA' | 'MEDIA' | 'BAIXA';
  oportunidade_estimada: string;
}

export interface RadarRecorrencia {
  total_contratos_vencendo: number;
  valor_total_oportunidades: number;
  contratos: ContratoVencendo[];
  agrupado_por_setor: Record<string, ContratoVencendo[]>;
  agrupado_por_uf: Record<string, ContratoVencendo[]>;
  resumo: string;
}

// ─── Constantes ───────────────────────────────────────────────────────────────

const JANELAS_VENCIMENTO = {
  VENCE_EM_30_DIAS: 30,
  VENCE_EM_90_DIAS: 90,
  VENCE_EM_180_DIAS: 180,
};

// ─── Funções Principais ───────────────────────────────────────────────────────

export function classificarVencimento(dataFim: Date): ContratoVencendo['status'] {
  const hoje = new Date();
  const diffDias = Math.ceil((dataFim.getTime() - hoje.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDias < 0) return 'VENCIDO';
  if (diffDias <= 30) return 'VENCE_EM_30_DIAS';
  if (diffDias <= 90) return 'VENCE_EM_90_DIAS';
  if (diffDias <= 180) return 'VENCE_EM_180_DIAS';
  return 'VIGENTE';
}

export function estimarProbabilidadeNovaLicitacao(
  valor: number,
  status: ContratoVencendo['status']
): { probabilidade: ContratoVencendo['probabilidade_nova_licitacao']; oportunidade: string } {
  // Contratos de alto valor e próximos do vencimento têm alta probabilidade
  if (status === 'VENCIDO' && valor > 1_000_000) {
    return {
      probabilidade: 'ALTA',
      oportunidade: 'Contrato vencido de alto valor — provável nova licitação em breve. Monitorar diariamente.',
    };
  }

  if (status === 'VENCE_EM_30_DIAS' && valor > 500_000) {
    return {
      probabilidade: 'ALTA',
      oportunidade: 'Vence em 30 dias — nova licitação deve ser publicada a qualquer momento.',
    };
  }

  if (status === 'VENCE_EM_90_DIAS') {
    return {
      probabilidade: 'MEDIA',
      oportunidade: 'Vence em 90 dias — iniciar preparação de documentação e pesquisa de preços.',
    };
  }

  if (status === 'VENCE_EM_180_DIAS' && valor > 100_000) {
    return {
      probabilidade: 'MEDIA',
      oportunidade: 'Vence em 180 dias — monitorar e preparar estratégia.',
    };
  }

  return {
    probabilidade: 'BAIXA',
    oportunidade: 'Contrato ainda vigente ou de baixo valor — monitorar periodicamente.',
  };
}

export async function buscarContratosVencendo(
  ufs?: string[],
  setores?: string[],
  valorMinimo?: number
): Promise<RadarRecorrencia> {
  const hoje = new Date();
  const limiteFuturo = new Date();
  limiteFuturo.setDate(limiteFuturo.getDate() + 180);

  try {
    // Buscar contratos que vencem nos próximos 180 dias ou já venceram
    const contratos = await prisma.radarOpportunityIndex.findMany({
      where: {
        data_fim: {
          lte: limiteFuturo,
        },
        ...(ufs?.length ? { uf: { in: ufs } } : {}),
        ...(valorMinimo ? { valor_estimado: { gte: valorMinimo } } : {}),
      },
      orderBy: { data_fim: 'asc' },
      take: 500,
    });

    const contratosVencendo: ContratoVencendo[] = contratos.map(c => {
      const dataFim = c.data_fim ? new Date(c.data_fim) : new Date();
      const status = classificarVencimento(dataFim);
      const { probabilidade, oportunidade } = estimarProbabilidadeNovaLicitacao(
        c.valor_estimado || 0,
        status
      );

      return {
        orgao: c.orgao || 'Não informado',
        cnpj_orgao: c.cnpj_orgao || undefined,
        objeto: c.objeto || 'Não informado',
        valor: c.valor_estimado || 0,
        data_inicio: c.data_publicacao?.toISOString() || '',
        data_fim: dataFim.toISOString(),
        dias_ate_vencimento: Math.ceil((dataFim.getTime() - hoje.getTime()) / (1000 * 60 * 60 * 24)),
        status,
        fornecedor_atual: c.fornecedor || undefined,
        cnpj_fornecedor_atual: c.cnpj_fornecedor || undefined,
        modalidade_original: c.modalidade || undefined,
        uf: c.uf || undefined,
        municipio: c.municipio || undefined,
        probabilidade_nova_licitacao: probabilidade,
        oportunidade_estimada: oportunidade,
      };
    });

    // Filtrar apenas os que estão vencendo (excluir VIGENTE)
    const relevantes = contratosVencendo.filter(c => c.status !== 'VIGENTE');

    // Agrupar por setor
    const agrupadoPorSetor: Record<string, ContratoVencendo[]> = {};
    for (const c of relevantes) {
      const setor = inferirSetor(c.objeto);
      if (!agrupadoPorSetor[setor]) agrupadoPorSetor[setor] = [];
      agrupadoPorSetor[setor].push(c);
    }

    // Agrupar por UF
    const agrupadoPorUF: Record<string, ContratoVencendo[]> = {};
    for (const c of relevantes) {
      const uf = c.uf || 'Nacional';
      if (!agrupadoPorUF[uf]) agrupadoPorUF[uf] = [];
      agrupadoPorUF[uf].push(c);
    }

    const valorTotal = relevantes.reduce((s, c) => s + c.valor, 0);

    const resumo = `${relevantes.length} contratos vencendo nos próximos 180 dias, totalizando R$ ${valorTotal.toLocaleString('pt-BR')} em oportunidades. ${agrupadoPorSetor['Tecnologia']?.length || 0} em Tecnologia, ${agrupadoPorSetor['Construção']?.length || 0} em Construção.`;

    return {
      total_contratos_vencendo: relevantes.length,
      valor_total_oportunidades: valorTotal,
      contratos: relevantes,
      agrupado_por_setor: agrupadoPorSetor,
      agrupado_por_uf: agrupadoPorUF,
      resumo,
    };
  } catch (error) {
    console.error('Erro ao buscar contratos vencendo:', error);
    return {
      total_contratos_vencendo: 0,
      valor_total_oportunidades: 0,
      contratos: [],
      agrupado_por_setor: {},
      agrupado_por_uf: {},
      resumo: 'Não foi possível buscar contratos vencendo.',
    };
  }
}

function inferirSetor(objeto: string): string {
  const obj = objeto.toLowerCase();
  if (obj.includes('ti') || obj.includes('software') || obj.includes('informática')) return 'Tecnologia';
  if (obj.includes('obra') || obj.includes('construção') || obj.includes('engenharia')) return 'Construção';
  if (obj.includes('aliment') || obj.includes('merenda')) return 'Alimentação';
  if (obj.includes('saúde') || obj.includes('medic')) return 'Saúde';
  if (obj.includes('limpeza') || obj.includes('conservação')) return 'Facilities';
  if (obj.includes('transporte') || obj.includes('veículo')) return 'Transporte';
  if (obj.includes('segurança') || obj.includes('vigilância')) return 'Segurança';
  return 'Outros';
}
