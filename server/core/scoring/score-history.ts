/**
 * Score History — Persists scoring results to the database.
 * Extracted from server/services/scoring/scoring-service.ts (Engine A).
 * Writes to ScoreHistory table for audit trail.
 */

import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import type { OpportunityQuickScore } from "./scoring-types";

/**
 * Save a scoring result to the database for audit trail.
 */
export async function saveScoreHistory(
  opportunityId: string,
  userId: string,
  score: OpportunityQuickScore
): Promise<void> {
  try {
    await prisma.scoreHistory.create({
      data: {
        oportunidadeId: opportunityId,
        usuarioId: userId,
        score: score.totalScore / 10, // normalize to 0-10 scale for legacy compat
        risco: score.totalScore >= 70 ? "baixo" : score.totalScore >= 50 ? "medio" : "alto",
        topFatores: JSON.parse(JSON.stringify(score.positiveSignals)),
        features: JSON.parse(JSON.stringify({
          commercialFitScore: score.commercialFitScore,
          qualificationRiskScore: score.qualificationRiskScore,
          deadlineFeasibilityScore: score.deadlineFeasibilityScore,
          competitionAgencyScore: score.competitionAgencyScore,
          strategicRelevanceScore: score.strategicRelevanceScore,
        })),
        modeloVersao: "v2_opportunity_score",
        calculadoEm: new Date(),
      },
    });
  } catch (error) {
    logger.error("Failed to save score history", { error, opportunityId, userId });
  }
}
