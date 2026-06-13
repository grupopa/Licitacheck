/**
 * Analytics Events - Core
 * Funções para trackear eventos com PostHog
 * Integra com o PostHog já configurado no projeto
 */

import posthog from "posthog-js";
import {
  EventName,
  ScoreViewedProperties,
  FilterAppliedProperties,
  ActionTakenProperties,
  DecisionMadeProperties,
  CTAClickedProperties,
  SearchPerformedProperties,
} from "./analytics-types";

/**
 * Tracking genérico
 */
function track(event: EventName, properties: Record<string, any>): void {
  try {
    posthog.capture(event, {
      ...properties,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    // Não quebrar app por erro de analytics
    console.debug("Analytics error:", error);
  }
}

// ─── Eventos específicos ─────────────────────────────────────────────────────

/**
 * Score visualizado pelo usuário
 */
export function trackScoreViewed(
  score: number,
  risco: "baixo" | "medio" | "alto",
  topFatores: string[],
  oportunidadeId: string,
  usandoFallback: boolean = false
): void {
  track("score_viewed", {
    score,
    risco,
    top_fatores: topFatores.join(","),
    oportunidade_id: oportunidadeId,
    usando_fallback: usandoFallback,
  } satisfies ScoreViewedProperties);
}

/**
 * Filtro aplicado na busca
 */
export function trackFilterApplied(
  filterName: string,
  resultCount: number,
  latencyMs: number
): void {
  track("filter_applied", {
    filter_name: filterName,
    result_count: resultCount,
    latency_ms: latencyMs,
  } satisfies FilterAppliedProperties);
}

/**
 * Ação tomada pelo usuário
 */
export function trackActionTaken(
  action: ActionTakenProperties["action"],
  timeMs: number,
  oportunidadeId?: string
): void {
  track("action_taken", {
    action,
    time_to_action_ms: timeMs,
    oportunidade_id: oportunidadeId,
  } satisfies ActionTakenProperties);
}

/**
 * Decisão registrada
 */
export function trackDecision(
  oportunidadeId: string,
  decision: "sim" | "nao" | "investigar",
  scoreVisto: number | undefined,
  timeToDecisionMs: number
): void {
  track("decision_made", {
    oportunidade_id: oportunidadeId,
    decision,
    score_visto: scoreVisto,
    time_to_decision_ms: timeToDecisionMs,
  } satisfies DecisionMadeProperties);
}

/**
 * CTA clicado
 */
export function trackCTAClicked(
  ctaType: "primary" | "secondary",
  section: string,
  ctaLabel?: string
): void {
  track("cta_clicked", {
    cta_type: ctaType,
    section,
    cta_label: ctaLabel,
  } satisfies CTAClickedProperties);
}

/**
 * Busca realizada
 */
export function trackSearchPerformed(
  query: string,
  resultCount: number,
  filtersApplied: string[],
  latencyMs: number,
  source: "radar" | "direct" | "email" = "radar"
): void {
  track("search_performed", {
    query,
    result_count: resultCount,
    filters_applied: filtersApplied,
    latency_ms: latencyMs,
    source,
  } satisfies SearchPerformedProperties);
}

/**
 * Oportunidade adicionada ao pipeline
 */
export function trackOpportunityAddedToPipeline(
  oportunidadeId: string,
  timeMs: number
): void {
  track("opportunity_added_to_pipeline", {
    oportunidade_id: oportunidadeId,
    time_to_action_ms: timeMs,
  });
}

/**
 * Oportunidade removida do pipeline
 */
export function trackOpportunityRemovedFromPipeline(
  oportunidadeId: string,
  timeMs: number
): void {
  track("opportunity_removed_from_pipeline", {
    oportunidade_id: oportunidadeId,
    time_to_action_ms: timeMs,
  });
}

/**
 * Kit gerado com sucesso
 */
export function trackKitGenerated(
  oportunidadeId: string,
  kitId: string,
  timeMs: number
): void {
  track("kit_generated", {
    oportunidade_id: oportunidadeId,
    kit_id: kitId,
    time_to_action_ms: timeMs,
  });
}

/**
 * Scroll depth em página
 */
export function trackScrollDepth(depthPercent: number, page: string): void {
  track("scroll_depth", {
    depth_percent: depthPercent,
    page,
  });
}

/**
 * Page view (já capturado automaticamente pelo PostHogProvider)
 */
export function trackPageViewed(
  page: string,
  properties?: Record<string, any>
): void {
  track("page_viewed", {
    page,
    ...properties,
  });
}

/**
 * Login realizado
 */
export function trackLogin(userId: string, method: "email" | "oauth"): void {
  track("login_performed", {
    user_id: userId,
    method,
  });
}

/**
 * Cadastro completado
 */
export function trackSignupCompleted(userId: string, plan: string): void {
  track("signup_completed", {
    user_id: userId,
    plan,
  });
}