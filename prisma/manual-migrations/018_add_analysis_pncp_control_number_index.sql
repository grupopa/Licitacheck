-- Add index on pncpControlNumber for fast radar analysis state lookups.
-- This supports the findRadarAnalysisStateCandidates query used by
-- resolveRadarAnalysisStatesForControls when the radar list loads.

CREATE INDEX CONCURRENTLY IF NOT EXISTS "Analysis_userId_kind_pncpControlNumber_idx"
  ON "Analysis" ("userId", "kind", "pncpControlNumber");
