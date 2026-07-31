/**
 * Scoring Facade — Decoupled entry point between HTTP layer and scoring engine.
 *
 * Responsibilities:
 * - Orchestrates engine, cache, and history
 * - Provides a clean API for consumers (routes, services)
 * - Handles caching transparently
 * - Handles audit trail (history) transparently
 *
 * Usage:
 *   import { scoringFacade } from "@/server/core/scoring";
 *   const score = await scoringFacade.score(opportunityId, input, profile);
 */

import { buildOpportunityQuickScore } from "./scoring-engine";
import { getCachedScore, cacheScore, invalidateScore } from "./score-cache";
import { saveScoreHistory } from "./score-history";
import type { OpportunityScoreInput, OpportunityScoreUserProfile, OpportunityQuickScore } from "./scoring-types";

export interface ScoreResult {
  score: OpportunityQuickScore;
  fromCache: boolean;
}

export interface ScoringFacade {
  /**
   * Score an opportunity. Returns cached result if available.
   * Saves to history for audit trail.
   */
  score(
    opportunityId: string,
    input: OpportunityScoreInput,
    userProfile?: OpportunityScoreUserProfile | null,
    options?: { now?: Date; forceRecalculate?: boolean }
  ): Promise<ScoreResult>;

  /**
   * Score without cache — always recalculates.
   */
  scoreUncached(
    opportunityId: string,
    input: OpportunityScoreInput,
    userProfile?: OpportunityScoreUserProfile | null,
    options?: { now?: Date }
  ): Promise<ScoreResult>;

  /**
   * Invalidate cached score for an opportunity.
   */
  invalidate(opportunityId: string): void;
}

function createFacade(): ScoringFacade {
  return {
    async score(opportunityId, input, userProfile, options) {
      const forceRecalculate = options?.forceRecalculate ?? false;

      if (!forceRecalculate) {
        const cached = getCachedScore(opportunityId);
        if (cached) {
          return { score: cached, fromCache: true };
        }
      }

      const quickScore = buildOpportunityQuickScore(input, userProfile, { now: options?.now });

      cacheScore(opportunityId, quickScore);

      // Save to history (fire-and-forget — don't block the response)
      // history save is async but not awaited
      saveScoreHistory(opportunityId, "anonymous", quickScore).catch(() => {
        // swallow — history save is best-effort
      });

      return { score: quickScore, fromCache: false };
    },

    async scoreUncached(opportunityId, input, userProfile, options) {
      const quickScore = buildOpportunityQuickScore(input, userProfile, { now: options?.now });

      cacheScore(opportunityId, quickScore);

      saveScoreHistory(opportunityId, "anonymous", quickScore).catch(() => {
        // swallow
      });

      return { score: quickScore, fromCache: false };
    },

    invalidate(opportunityId) {
      invalidateScore(opportunityId);
    },
  };
}

/**
 * Singleton facade instance.
 */
export const scoringFacade: ScoringFacade = createFacade();
