-- Manual migration: adds goNoGoScore JSON column to OpportunityAssessment.
-- Stores the 5-dimension Go/No-Go breakdown produced by buildGoNoGoScore.
--
-- Run once after deploying:
--   psql $DATABASE_URL -f prisma/manual-migrations/011_go_no_go_score.sql

ALTER TABLE "OpportunityAssessment"
  ADD COLUMN IF NOT EXISTS "goNoGoScore" JSONB;
