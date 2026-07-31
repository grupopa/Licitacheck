/**
 * Score Cache — In-memory cache for scoring results.
 * Extracted from server/services/scoring/scoring-service.ts (Engine A).
 * Reset on deploy. TTL defined by CACHE_TTL_SECONDS.
 */

import type { OpportunityQuickScore } from "./scoring-types";

const CACHE_TTL_SECONDS = 300; // 5 minutes

const scoreCache = new Map<string, { result: OpportunityQuickScore; expiresAt: number }>();

function buildCacheKey(opportunityId: string, userProfileHash?: string): string {
  const profilePart = userProfileHash ? `:${userProfileHash}` : "";
  return `score:${opportunityId}${profilePart}`;
}

/**
 * Get a cached score. Returns null if missing or expired.
 */
export function getCachedScore(
  opportunityId: string,
  userProfileHash?: string
): OpportunityQuickScore | null {
  const key = buildCacheKey(opportunityId, userProfileHash);
  const entry = scoreCache.get(key);

  if (!entry) return null;

  if (entry.expiresAt <= Date.now()) {
    scoreCache.delete(key);
    return null;
  }

  return entry.result;
}

/**
 * Store a score in cache with TTL.
 */
export function cacheScore(
  opportunityId: string,
  score: OpportunityQuickScore,
  userProfileHash?: string
): void {
  const key = buildCacheKey(opportunityId, userProfileHash);
  scoreCache.set(key, {
    result: score,
    expiresAt: Date.now() + CACHE_TTL_SECONDS * 1000,
  });
}

/**
 * Invalidate a specific cached score.
 */
export function invalidateScore(opportunityId: string, userProfileHash?: string): void {
  const key = buildCacheKey(opportunityId, userProfileHash);
  scoreCache.delete(key);
}

/**
 * Clear all cached scores.
 */
export function clearScoreCache(): void {
  scoreCache.clear();
}
