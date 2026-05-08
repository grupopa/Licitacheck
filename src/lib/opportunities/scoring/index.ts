export type {
  OpportunityQuickScore,
  OpportunityRecommendationBucket,
  OpportunityRecommendationLabel,
  OpportunityRecommendationLevel,
  OpportunityRedFlag,
  OpportunityScoreConfidence,
  OpportunityScoreFeedbackAction,
  OpportunityScoreFeedbackEvent,
  OpportunityScoreInput,
  OpportunityScoreUserProfile
} from "./opportunity-score.types";
export {
  buildOpportunityQuickScore,
  buildOpportunityScoreUserProfile,
  calculateOpportunityPriority,
  neutralOpportunityScoreUserProfile
} from "./opportunity-score-engine";
export {
  OPPORTUNITY_SCORE_FEEDBACK_STORAGE_KEY,
  buildOpportunityCardScorePresentation,
  createOpportunityScoreFeedbackEvent
} from "./opportunity-card-presenter";
