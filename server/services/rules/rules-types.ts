/**
 * Rules Engine Types
 * Sistema de regras centralizadas para automação de licitações
 */

export type RuleEventType =
  | "BADGE_URGENTE"
  | "AGENDA_REMOVER"
  | "MONITORAMENTO_MOSTRAR"
  | "NOTIFICACAO_CRITICA"
  | "DECISAO_RECORD";

export interface RuleContext {
  oportunidade: {
    id: string;
    numeroControlePncp: string;
    titulo: string;
    dataEncerramentoProposta: Date | null;
    dataAberturaProposta: Date | null;
    orgao: string;
    cnpj: string;
    valorTotalEstimado: number | null;
    situacaoNormalized: string;
    source: string;
    /** Campos calculados - adicionados por prepareContext */
    diasParaEncerrarMs?: number;
    diasDesdeEncerramentoMs?: number;
  };
  participacao?: {
    id: string;
    deciduEm: Date | null;
    deciduSim: boolean | null;
    acaoRealizada: string;
  };
  agenda?: {
    id: string;
    status: string;
  };
}

export interface RuleDefinition {
  id: string;
  name: string;
  description: string;
  eventType: RuleEventType;
  /** Condições que devem ser verdadeiras para executar */
  conditions: RuleCondition[];
  /** Parâmetros do evento a ser disparado */
  eventParams: Record<string, any>;
}

export interface RuleCondition {
  field: string; // ex: "oportunidade.diasParaEncerrar"
  operator: "lessThan" | "greaterThan" | "equal" | "notEqual" | "contains";
  value: any;
}

export interface RuleExecutionResult {
  ruleId: string;
  eventType: RuleEventType;
  params: Record<string, any>;
  success: boolean;
  error?: string;
  executedAt: Date;
}

export interface RuleActionLog {
  id: string;
  ruleId: string;
  oportunidadeId: string;
  usuarioId: string;
  eventType: RuleEventType;
  resultado: "sucesso" | "erro";
  erro?: string;
  detalhes: Record<string, any>;
  executadoEm: Date;
}

/** Constantes de tempo em ms */
export const TIME = {
  HOUR: 60 * 60 * 1000,
  DAY: 24 * 60 * 60 * 1000,
  WEEK: 7 * 24 * 60 * 60 * 1000,
} as const;