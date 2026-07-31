// Server Core Scoring Module — Consolidated Engine B
// Module 2: Scoring Engine Consolidation

// ─── Core Engine ─────────────────────────────────────────────────────────────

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

// ─── Infrastructure ──────────────────────────────────────────────────────────

// Cache
export {
  getCachedScore,
  cacheScore,
  invalidateScore,
  clearScoreCache,
} from "./score-cache";

// History
export {
  saveScoreHistory,
} from "./score-history";

// Facade
export {
  scoringFacade,
} from "./scoring-facade";

export type {
  ScoreResult,
  ScoringFacade,
} from "./scoring-facade";
