/**
 * Rules Engine - Definições de Regras
 * Centraliza todas as regras de negócio do LicitaCheck
 */

import {
  RuleDefinition,
  RuleContext,
  RuleEventType,
  TIME,
} from "./rules-types";

/**
 * Verifica se uma condição é verdadeira no contexto
 */
function evaluateCondition(
  context: RuleContext,
  field: string,
  operator: string,
  value: any
): boolean {
  const parts = field.split(".");
  let current: any = context;

  for (const part of parts) {
    if (current === null || current === undefined) return false;
    current = current[part];
  }

  switch (operator) {
    case "lessThan":
      return typeof current === "number" && current < value;
    case "greaterThan":
      return typeof current === "number" && current > value;
    case "equal":
      return current === value;
    case "notEqual":
      return current !== value;
    case "contains":
      return typeof current === "string" && current.includes(value);
    default:
      return false;
  }
}

/**
 * Verifica se todas as condições de uma regra são verdadeiras
 */
export function evaluateRule(
  rule: RuleDefinition,
  context: RuleContext
): boolean {
  return rule.conditions.every((condition) =>
    evaluateCondition(context, condition.field, condition.operator, condition.value)
  );
}

/**
 * Calcula dias para encerramento em milliseconds
 */
function getDiasParaEncerrarMs(dataEncerramento: Date | null): number {
  if (!dataEncerramento) return Infinity;
  return dataEncerramento.getTime() - Date.now();
}

/**
 * Regras disponíveis no sistema
 */
export const RULES: Record<string, RuleDefinition> = {
  /** Badge de urgência para licitações encerrando em 48h */
  "agenda.badge-48h": {
    id: "agenda.badge-48h",
    name: "Destacar se encerrando em 48h",
    description: "Mostra badge vermelho de urgência quando faltam 48h",
    eventType: "BADGE_URGENTE",
    conditions: [
      {
        field: "oportunidade.diasParaEncerrarMs",
        operator: "lessThan",
        value: 48 * TIME.HOUR,
      },
      {
        field: "oportunidade.diasParaEncerrarMs",
        operator: "greaterThan",
        value: 0,
      },
    ],
    eventParams: {
      cor: "red",
      label: "⏰ Encerra em 48h",
      acao: "destacar-visualmente",
    },
  },

  /** Auto-limpeza: remover da agenda se vencido sem ação há mais de 24h */
  "agenda.auto-limpeza": {
    id: "agenda.auto-limpeza",
    name: "Limpeza automática da agenda",
    description: "Remove oportunidades vencidas sem decisão ou ação",
    eventType: "AGENDA_REMOVER",
    conditions: [
      {
        field: "oportunidade.diasParaEncerrarMs",
        operator: "lessThan",
        value: 0, // já encerrou
      },
      {
        field: "participacao.deciduSim",
        operator: "notEqual",
        value: true,
      },
      {
        field: "participacao.acaoRealizada",
        operator: "equal",
        value: "none",
      },
      {
        field: "oportunidade.diasDesdeEncerramentoMs",
        operator: "greaterThan",
        value: TIME.DAY, // passou 24h
      },
    ],
    eventParams: {
      motivoRemocao: "vencido_sem_acao",
      logar: true,
      notificar: false,
    },
  },

  /** Monitoramento visível apenas para quem decidiu participar */
  "monitoramento.mostrar-apenas-se-participa": {
    id: "monitoramento.mostrar-apenas-se-participa",
    name: "Mostrar monitoramento apenas se participa",
    description: "Torna monitoramento visível apenas para decisões positivas",
    eventType: "MONITORAMENTO_MOSTRAR",
    conditions: [
      {
        field: "participacao.deciduSim",
        operator: "equal",
        value: true,
      },
    ],
    eventParams: {
      visibilidade: true,
    },
  },

  /** Notificação crítica se prazo < 7 dias e ainda não enviou proposta */
  "notificacao.prazo-critico": {
    id: "notificacao.prazo-critico",
    name: "Notificação de prazo crítico",
    description: "Alerta quando faltam 7 dias e proposta não enviada",
    eventType: "NOTIFICACAO_CRITICA",
    conditions: [
      {
        field: "oportunidade.diasParaEncerrarMs",
        operator: "lessThan",
        value: 7 * TIME.DAY,
      },
      {
        field: "oportunidade.diasParaEncerrarMs",
        operator: "greaterThan",
        value: 0,
      },
      {
        field: "participacao.deciduSim",
        operator: "equal",
        value: true,
      },
      {
        field: "participacao.acaoRealizada",
        operator: "notEqual",
        value: "proposta",
      },
    ],
    eventParams: {
      canal: ["email", "whatsapp"],
      mensagem: "Você tem 7 dias para enviar proposta",
      acao: "ir_para_proposta",
    },
  },

  /** Alertar se licitação foi cancelada/suspensa */
  "notificacao.status-alterado": {
    id: "notificacao.status-alterado",
    name: "Alerta de alteração de status",
    description: "Notifica quando situação muda para cancelada/suspensa",
    eventType: "DECISAO_RECORD",
    conditions: [
      {
        field: "oportunidade.situacaoNormalized",
        operator: "contains",
        value: "cancelada",
      },
    ],
    eventParams: {
      tipo: "alerta_status",
      mensagem: "Licitação foi cancelada",
      severidade: "high",
    },
  },
};

/**
 * Prepara contexto expandido com campos calculados
 */
export function prepareContext(
  oportunidade: RuleContext["oportunidade"],
  participacao?: RuleContext["participacao"]
): RuleContext {
  return {
    oportunidade: {
      ...oportunidade,
      diasParaEncerrarMs: getDiasParaEncerrarMs(
        oportunidade.dataEncerramentoProposta
      ),
      diasDesdeEncerramentoMs: getDiasParaEncerrarMs(
        oportunidade.dataEncerramentoProposta
      ) * -1,
    },
    participacao,
  };
}