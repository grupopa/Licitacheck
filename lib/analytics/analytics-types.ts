/**
 * Analytics Events Types
 * Tipos para eventos de telemetria
 */

export type EventName =
  | "page_viewed"
  | "cta_clicked"
  | "filter_applied"
  | "scroll_depth"
  | "score_viewed"
  | "decision_made"
  | "action_taken"
  | "opportunity_added_to_pipeline"
  | "opportunity_removed_from_pipeline"
  | "proposal_sent"
  | "kit_generated"
  | "search_performed"
  | "login_performed"
  | "signup_completed";

export interface BaseEventProperties {
  /** Timestamp do evento */
  timestamp?: Date;
  /** ID do usuário (se autenticado) */
  userId?: string;
  /** ID da empresa */
  empresaId?: string;
  /** Sessão do usuário */
  sessionId?: string;
}

export interface ScoreViewedProperties extends BaseEventProperties {
  /** Score calculado (0-10) */
  score: number;
  /** Nível de risco */
  risco: "baixo" | "medio" | "alto";
  /** Fatores que influenciaram (string separada por vírgula) */
  top_fatores: string;
  /** ID da oportunidade */
  oportunidade_id: string;
  /** Se foi usado fallback (sem ML) */
  usando_fallback: boolean;
}

export interface FilterAppliedProperties extends BaseEventProperties {
  /** Nome do filtro aplicado */
  filter_name: string;
  /** Número de resultados após filtro */
  result_count: number;
  /** Latência em ms */
  latency_ms: number;
}

export interface ActionTakenProperties extends BaseEventProperties {
  /** Tipo de ação */
  action:
    | "pipeline_added"
    | "pipeline_removed"
    | "proposta_enviada"
    | "kit_gerado"
    | "monitoramento_ativado";
  /** Tempo até ação em ms */
  time_to_action_ms: number;
  /** ID da oportunidade (se aplicável) */
  oportunidade_id?: string;
}

export interface DecisionMadeProperties extends BaseEventProperties {
  /** ID da oportunidade */
  oportunidade_id: string;
  /** Decisão tomada */
  decision: "sim" | "nao" | "investigar";
  /** Score que estava sendo mostrado */
  score_visto?: number;
  /** Tempo até decisão em ms */
  time_to_decision_ms: number;
}

export interface CTAClickedProperties extends BaseEventProperties {
  /** Tipo de CTA */
  cta_type: "primary" | "secondary";
  /** Seção onde estava o CTA */
  section: string;
  /** Label do CTA */
  cta_label?: string;
}

export interface SearchPerformedProperties extends BaseEventProperties {
  /** Termo buscado */
  query: string;
  /** Número de resultados */
  result_count: number;
  /** Filtros aplicados */
  filters_applied: string[];
  /** Latência em ms */
  latency_ms: number;
  /** Fonte da busca */
  source: "radar" | "direct" | "email";
}

/** União de todos os tipos de propriedades */
export type EventProperties =
  | ScoreViewedProperties
  | FilterAppliedProperties
  | ActionTakenProperties
  | DecisionMadeProperties
  | CTAClickedProperties
  | SearchPerformedProperties
  | BaseEventProperties;