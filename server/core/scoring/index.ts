// TEMP-COMPAT: re-export temporário durante migração do Módulo 2.
// Engine B consolidada em server/core/scoring/.
// REMOVER este arquivo no Módulo 11 (Cleanup Final) e atualizar consumers.

// Types
export type {
  OpportunityRecommendationBucket,
  OpportunityRecommendationLevel,
  OpportunityRecommendationLabel,
  OpportunityScoreConfidence,
  OpportunityRiskTolerance,
  OpportunityScoreSource,
  OpportunityRedFlagSeverity,
  OpportunityScoreUserProfile,
  OpportunityScoreInput,
  OpportunityScoreBreakdown,
  OpportunityScoreBreakdownStatus,
  OpportunityRedFlag,
  OpportunityLegacyScoreAliases,
  OpportunityScoreExplainability,
  OpportunityQuickScore,
  OpportunityScoreFeedbackAction,
  OpportunityScoreFeedbackEvent,
} from "./scoring-types";

// Engine
export {
  neutralOpportunityScoreUserProfile,
  buildOpportunityScoreUserProfile,
  calculateOpportunityPriority,
  buildOpportunityQuickScore,
} from "./scoring-engine";

// Rules (for advanced consumers)
export {
  scoreWeights,
  clampScore,
  normalizeScoreText,
  splitScoreKeywords,
  hasProfileSignals,
  parseScoreDate,
  getOpportunityDeadlineTimestamp,
  getDaysUntilDeadline,
  detectHardBlock,
  scoreAdherence,
  scoreCommercialAttractiveness,
  scoreUrgency,
  scorePreliminaryRisk,
  scoreExecutionComplexity,
  scoreCompetitiveSignals,
  resolveScoreConfidence,
} from "./scoring-rules";

// Explain
export {
  resolveRecommendationLabel,
  resolveRecommendationLevel,
  buildRecommendationReason,
  buildShortWarning,
  buildExplainability,
  buildDecisionTooltip,
  formatConfidence,
  formatConfidenceLabel,
} from "./scoring-explain";

// Presenter
export {
  OPPORTUNITY_SCORE_FEEDBACK_STORAGE_KEY,
  buildOpportunityCardScorePresentation,
  createOpportunityScoreFeedbackEvent,
} from "./scoring-presenter";

export type {
  OpportunityCardScorePresentation,
} from "./scoring-presenter";
