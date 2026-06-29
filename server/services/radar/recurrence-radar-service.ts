/**
 * Serviço de Radar de Recorrência (DESABILITADO)
 *
 * Feature experimental temporariamente desabilitada.
 * Requer schema Prisma atualizado com campos específicos.
 */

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
}

export interface HistoricoCompraOrgao {
  orgao: string;
  cnpj_orgao?: string;
  uf?: string;
  municipio?: string;
  itens_mais_comprados: Array<{
    descricao: string;
    quantidade_compras: number;
    valor_total: number;
    ultima_compra: string;
  }>;
  fornecedores_recorrentes: Array<{
    nome: string;
    cnpj?: string;
    quantidade_contratos: number;
    valor_total: number;
  }>;
}

export interface RadarRecorrenciaOutput {
  contratos_vencendo: ContratoVencendo[];
  total: number;
  oportunidades_identificadas: number;
}

export async function fetchContratosVencendo(
  _uf?: string,
  _diasAteVencimento: number = 90
): Promise<RadarRecorrenciaOutput> {
  return {
    contratos_vencendo: [],
    total: 0,
    oportunidades_identificadas: 0
  };
}

export async function fetchHistoricoCompras(
  _cnpjOrgao: string
): Promise<HistoricoCompraOrgao | null> {
  return null;
}

export async function monitorarRecorrencia(
  _userId: string,
  _uf: string,
  _filtros?: {
    valorMinimo?: number;
    categoria?: string;
  }
): Promise<{ success: boolean; monitored: number }> {
  return { success: false, monitored: 0 };
}
