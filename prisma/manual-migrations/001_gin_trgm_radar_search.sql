-- Manual migration: GIN trigram indexes for radar full-text search
-- These indexes enable efficient LIKE '%token%' queries (leading wildcard)
-- which B-tree indexes cannot support.
--
-- Prerequisites: pg_trgm extension must be enabled.
-- Run this script once against your PostgreSQL database after deploying.
--
-- IMPORTANT: CREATE INDEX CONCURRENTLY cannot run inside a transaction block.
-- Do NOT use psql --single-transaction flag when running this script.
-- Each statement must run in autocommit mode (the default for psql).
--
-- Usage:
--   psql $DATABASE_URL -f prisma/manual-migrations/001_gin_trgm_radar_search.sql

-- Enable pg_trgm extension (idempotent).
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- GIN index on queryTextNormalized for LIKE '%token%' radar text search.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "RadarOpportunityIndex_queryTextNormalized_trgm_idx"
  ON "RadarOpportunityIndex"
  USING gin ("queryTextNormalized" gin_trgm_ops);

-- GIN index on situacaoNormalized for LIKE '%token%' status exclusion filters.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "RadarOpportunityIndex_situacaoNormalized_trgm_idx"
  ON "RadarOpportunityIndex"
  USING gin ("situacaoNormalized" gin_trgm_ops);

-- GIN index on agencyNormalized for LIKE '%token%' agency name search.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "RadarOpportunityIndex_agencyNormalized_trgm_idx"
  ON "RadarOpportunityIndex"
  USING gin ("agencyNormalized" gin_trgm_ops);

-- GIN index on cityNormalized for LIKE '%token%' city search (complements existing B-tree).
CREATE INDEX CONCURRENTLY IF NOT EXISTS "RadarOpportunityIndex_cityNormalized_trgm_idx"
  ON "RadarOpportunityIndex"
  USING gin ("cityNormalized" gin_trgm_ops);
