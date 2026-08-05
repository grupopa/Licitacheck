import type {
  OpportunityQuickScore,
  OpportunityRecommendationLevel,
  OpportunityScoreFeedbackAction,
  OpportunityScoreFeedbackEvent
} from "./scoring-types";
import { buildDecisionTooltip, formatConfidenceLabel } from "./scoring-explain";

export const OPPORTUNITY_SCORE_FEEDBACK_STORAGE_KEY = "licitacheck:opportunity-score-feedback-events";

export type OpportunityCardScorePresentation = {
  recommendationTone: "success" | "warning" | "neutral" | "monitor";
  recommendationTooltip: string;
  scoreLabel: string;
  confidenceLabel: string;
};

export function buildOpportunityCardScorePresentation(score: OpportunityQuickScore): OpportunityCardScorePresentation {
  return {
    recommendationTone: toneForRecommendation(score.recommendationLevel),
    recommendationTooltip: buildDecisionTooltip(score),
    scoreLabel: `LicitaScore ${score.licitaScore}`,
    confidenceLabel: formatConfidenceLabel(score.confidenceLevel)
  };
}

export function createOpportunityScoreFeedbackEvent(input: {
  opportunityId: string;
  action: OpportunityScoreFeedbackAction;
  score: OpportunityQuickScore;
  reason?: string | null;
  now?: Date;
}): OpportunityScoreFeedbackEvent {
  const createdAt = (input.now ?? new Date()).toISOString();
  return {
    eventId: `${input.opportunityId}:${input.action}:${createdAt}`,
    opportunityId: input.opportunityId,
    action: input.action,
    scoreSnapshot: {
      totalScore: input.score.totalScore,
      licitaScore: input.score.licitaScore,
      recommendationLevel: input.score.recommendationLevel,
      recommendationLabel: input.score.recommendationLabel,
      confidence: input.score.confidence
    },
    reason: input.reason ?? null,
    createdAt
  };
}

function toneForRecommendation(level: OpportunityRecommendationLevel) {
  if (level === "high_priority") return "success";
  if (level === "monitor") return "monitor";
  if (level === "out_of_profile") return "neutral";
  if (level === "no_profile") return "neutral";
  return "warning";
}
