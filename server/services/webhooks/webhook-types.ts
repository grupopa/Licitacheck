/**
 * Webhook Manager Types
 * Sistema de webhooks outbound para integrações (Zapier, Make, etc)
 */

export type WebhookEventType =
  | "oportunidade.adicionada-ao-pipeline"
  | "oportunidade.removida-do-pipeline"
  | "proposta.enviada"
  | "decisao.registrada"
  | "monitoramento.alerta-critico"
  | "kit.gerado"
  | "test";

export interface WebhookEvent {
  id: string;
  timestamp: Date;
  tipo: WebhookEventType;
  usuario: {
    id: string;
    nome: string;
    email: string;
  };
  empresa: {
    id: string;
    nome: string;
  };
  oportunidade: {
    id: string;
    numero: string;
    titulo: string;
    orgao: string;
    valor: number;
    dataEncerramento: Date;
    linkDetalhes: string;
  };
  payload: Record<string, any>;
  signature: string;
}

export interface WebhookSubscription {
  id: string;
  empresaId: string;
  url: string;
  eventosInscritos: WebhookEventType[];
  ativo: boolean;
  testedEm: Date | null;
  ultimoEnvioEm: Date | null;
  criadoEm: Date;
}

export interface WebhookDeliveryResult {
  success: boolean;
  attempt: number;
  statusCode?: number;
  error?: string;
  durationMs: number;
}

export interface WebhookLog {
  id: string;
  empresaId: string;
  url: string;
  tipo: WebhookEventType;
  oportunidadeId: string | null;
  payload: Record<string, any>;
  statusHttp: number | null;
  resposta: string | null;
  tentativa: number;
  sucesso: boolean;
  criadoEm: Date;
}

/** Configurações de retry */
export const WEBHOOK_CONFIG = {
  maxRetries: 3,
  baseDelayMs: 1000, // 1 segundo
  maxDelayMs: 30000, // 30 segundos
  timeoutMs: 10000, // 10 segundos
} as const;