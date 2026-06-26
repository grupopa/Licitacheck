/**
 * Serviço de Monitor de Recebimento Contratual
 *
 * Baseado no IA-Licita (rmfribeiro/Licita-o)
 * Lei 14.133/2021, Art. 140
 *
 * Monitora o recebimento de objetos contratuais:
 * - Recebimento provisório (Art. 140, I)
 * - Recebimento definitivo (Art. 140, II)
 * - Prazos e condições
 * - Checklist de verificação
 */

// ─── Interfaces ───────────────────────────────────────────────────────────────

export type TipoRecebimento = 'provisorio' | 'definitivo';

export interface DadosRecebimento {
  numero_contrato: string;
  objeto_contrato: string;
  orgao_contratante: string;
  cnpj_contratada: string;
  valor_contrato: number;
  data_entrega: string;
  prazo_recebimento_provisorio_dias: number;
  prazo_recebimento_definitivo_dias: number;
  itens_entregues?: {
    descricao: string;
    quantidade: number;
    unidade: string;
    conforme: boolean;
    observacao?: string;
  }[];
}

export interface ChecklistRecebimento {
  item: string;
  conforme: boolean;
  observacao: string;
  urgencia: 'alta' | 'media' | 'baixa';
}

export interface ResultadoRecebimento {
  tipo: TipoRecebimento;
  status: 'DENTRO_DO_PRAZO' | 'PROXIMO_VENCIMENTO' | 'VENCIDO' | 'CONCLUIDO';
  data_limite: string;
  dias_restantes: number;
  checklist: ChecklistRecebimento[];
  alertas: string[];
  recomendacoes: string[];
  base_legal: string[];
}

// ─── Constantes ───────────────────────────────────────────────────────────────

const CHECKLIST_PROVISORIO: ChecklistRecebimento[] = [
  { item: 'Verificar quantidade entregue conforme contrato', conforme: false, observacao: '', urgencia: 'alta' },
  { item: 'Conferir especificações técnicas dos itens', conforme: false, observacao: '', urgencia: 'alta' },
  { item: 'Verificar documentação fiscal (NF, DANFE)', conforme: false, observacao: '', urgencia: 'alta' },
  { item: 'Inspecionar embalagem e integridade dos itens', conforme: false, observacao: '', urgencia: 'media' },
  { item: 'Registrar não conformidades (se houver)', conforme: false, observacao: '', urgencia: 'alta' },
  { item: 'Emitir Termo de Recebimento Provisório', conforme: false, observacao: '', urgencia: 'media' },
  { item: 'Comunicar fornecedor sobre pendências', conforme: false, observacao: '', urgencia: 'alta' },
];

const CHECKLIST_DEFINITIVO: ChecklistRecebimento[] = [
  { item: 'Confirmar correção de não conformidades do provisório', conforme: false, observacao: '', urgencia: 'alta' },
  { item: 'Verificar funcionamento/desempenho dos itens', conforme: false, observacao: '', urgencia: 'alta' },
  { item: 'Conferir garantia dos equipamentos/produtos', conforme: false, observacao: '', urgencia: 'media' },
  { item: 'Verificar documentação completa (NF, certidões)', conforme: false, observacao: '', urgencia: 'alta' },
  { item: 'Emitir Termo de Recebimento Definitivo', conforme: false, observacao: '', urgencia: 'alta' },
  { item: 'Autorizar pagamento (se aplicável)', conforme: false, observacao: '', urgencia: 'media' },
  { item: 'Arquivar documentação completa do processo', conforme: false, observacao: '', urgencia: 'baixa' },
];

// ─── Funções Principais ───────────────────────────────────────────────────────

export function calcularStatusRecebimento(
  dataEntrega: string,
  prazoDias: number
): { status: ResultadoRecebimento['status']; dataLimite: string; diasRestantes: number } {
  const dataEntregaDate = new Date(dataEntrega);
  const dataLimite = new Date(dataEntregaDate);
  dataLimite.setDate(dataLimite.getDate() + prazoDias);

  const hoje = new Date();
  const diasRestantes = Math.ceil((dataLimite.getTime() - hoje.getTime()) / (1000 * 60 * 60 * 24));

  let status: ResultadoRecebimento['status'];
  if (diasRestantes < 0) status = 'VENCIDO';
  else if (diasRestantes <= 5) status = 'PROXIMO_VENCIMENTO';
  else status = 'DENTRO_DO_PRAZO';

  return {
    status,
    dataLimite: dataLimite.toISOString().split('T')[0],
    diasRestantes,
  };
}

export function gerarMonitorRecebimento(
  dados: DadosRecebimento,
  tipo: TipoRecebimento
): ResultadoRecebimento {
  const prazo = tipo === 'provisorio'
    ? dados.prazo_recebimento_provisorio_dias
    : dados.prazo_recebimento_definitivo_dias;

  const { status, dataLimite, diasRestantes } = calcularStatusRecebimento(dados.data_entrega, prazo);

  const checklist = tipo === 'provisorio'
    ? [...CHECKLIST_PROVISORIO]
    : [...CHECKLIST_DEFINITIVO];

  // Marcar itens como conformes se houver dados de entrega
  if (dados.itens_entregues?.length) {
    const todosConformes = dados.itens_entregues.every(i => i.conforme);
    if (todosConformes && tipo === 'provisorio') {
      checklist[0].conforme = true;
      checklist[0].observacao = 'Todos os itens entregues conforme contrato.';
    }
  }

  // Alertas
  const alertas: string[] = [];
  if (status === 'VENCIDO') {
    alertas.push(`🚨 PRAZO DE RECEBIMENTO ${tipo === 'provisorio' ? 'PROVISÓRIO' : 'DEFINITIVO'} VENCIDO há ${Math.abs(diasRestantes)} dias!`);
  } else if (status === 'PROXIMO_VENCIMENTO') {
    alertas.push(`⚠️ Prazo de recebimento vence em ${diasRestantes} dias. Agilizar verificação.`);
  }

  if (!dados.itens_entregues?.length) {
    alertas.push('📋 Lista de itens entregues não fornecida — verificar manualmente.');
  }

  // Recomendações
  const recomendacoes: string[] = [];
  if (status === 'VENCIDO') {
    recomendacoes.push('Emitir o termo de recebimento IMEDIATAMENTE para evitar penalidades.');
    recomendacoes.push('Verificar se há justificativa formal para o atraso no recebimento.');
  } else if (status === 'PROXIMO_VENCIMENTO') {
    recomendacoes.push('Priorizar a conclusão do checklist de recebimento esta semana.');
  }
  recomendacoes.push(`Prazo legal: ${prazo} dias úteis a partir da entrega (Art. 140, Lei 14.133/2021).`);

  return {
    tipo,
    status,
    data_limite: dataLimite,
    dias_restantes: diasRestantes,
    checklist,
    alertas,
    recomendacoes,
    base_legal: [
      'Art. 140, Lei 14.133/2021 — Recebimento provisório e definitivo',
      'Art. 140, I — Recebimento provisório (até 15 dias úteis)',
      'Art. 140, II — Recebimento definitivo (até 90 dias)',
      'Art. 143 — Liquidação da despesa',
    ],
  };
}
