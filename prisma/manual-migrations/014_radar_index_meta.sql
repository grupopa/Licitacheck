-- Manual migration: RadarIndexMeta singleton table
-- Stores the total row count for RadarOpportunityIndex without requiring
-- COUNT(*) on every status check (which is a full table scan in Postgres).
-- The service updates this counter once at the end of each sync cycle.
--
-- Usage:
--   psql $DATABASE_URL -f prisma/manual-migrations/014_radar_index_meta.sql

CREATE TABLE IF NOT EXISTS "RadarIndexMeta" (
  "id"        TEXT         NOT NULL DEFAULT 'singleton',
  "totalRows" INTEGER      NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT NOW(),
  CONSTRAINT "RadarIndexMeta_pkey" PRIMARY KEY ("id")
);

-- Seed with current count so the first status check is accurate immediately.
INSERT INTO "RadarIndexMeta" ("id", "totalRows", "updatedAt")
VALUES (
  'singleton',
  (SELECT COUNT(*)::INTEGER FROM "RadarOpportunityIndex"),
  NOW()
)
ON CONFLICT ("id") DO UPDATE
  SET "totalRows" = EXCLUDED."totalRows",
      "updatedAt" = NOW();
