-- Module 5: Deal-breaker detector
-- Stores per-analysis deal-breaker flags computed from extracted requirements
-- evaluated against the user's business profile.

ALTER TABLE "OpportunityAssessment"
  ADD COLUMN IF NOT EXISTS "dealBreakerFlags" JSONB;
