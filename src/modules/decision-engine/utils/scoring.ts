export type OpportunityCommercialScoreInput = {
  competitionLevel?: string | null;
  clarificationCount?: number | null;
  impugnationCount?: number | null;
  missingQuantityCount?: number | null;
  technicalRequirementCount?: number | null;
  hasRealMarketEvidence?: boolean | null;
  hasDenseMarketEvidence?: boolean | null;
  hasHomologatedMarketEvidence?: boolean | null;
  hasUnitPriceEvidence?: boolean | null;
  objectReadabilityLevel?: "HIGH" | "MEDIUM" | "LOW" | string | null;
  objectClarityScore?: number | null;
  objectRiskCount?: number | null;
};

export function computeOpportunityCommercialScore(input: OpportunityCommercialScoreInput): number {
  let score = 72;

  if (input.competitionLevel === "HIGH") {
    score -= 12;
  } else if (input.competitionLevel === "MEDIUM") {
    score -= 4;
  } else if (input.competitionLevel === "LOW") {
    score += 6;
  } else {
    score -= 6;
  }

  score -= Math.min(28, Math.max(0, input.impugnationCount ?? 0) * 14);
  score -= Math.min(18, Math.max(0, input.clarificationCount ?? 0) * 6);
  score -= Math.min(12, Math.max(0, input.missingQuantityCount ?? 0) * 5);
  score -= Math.min(12, Math.max(0, input.technicalRequirementCount ?? 0) > 0 ? 4 + Math.max(0, input.technicalRequirementCount ?? 0) * 2 : 0);

  if (input.hasRealMarketEvidence) {
    score += 8;
  } else {
    score -= 6;
  }

  if (input.hasDenseMarketEvidence) {
    score += 4;
  }

  if (input.hasHomologatedMarketEvidence) {
    score += 4;
  }

  if (input.hasUnitPriceEvidence) {
    score += 2;
  }

  if (input.objectReadabilityLevel === "HIGH") {
    score += 4;
  } else if (input.objectReadabilityLevel === "LOW") {
    score -= 8;
  } else if ((input.objectClarityScore ?? 100) < 58) {
    score -= 2;
  }

  score -= Math.min(8, Math.max(0, input.objectRiskCount ?? 0) * 2);

  return Math.max(18, Math.min(96, Math.round(score)));
}
