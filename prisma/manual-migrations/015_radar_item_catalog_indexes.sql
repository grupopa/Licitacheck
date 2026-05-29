-- Add indexes on RadarOpportunityItem for efficient CATMAT/CATSER lookups
-- and keyword search on normalized descriptions.
-- Required by: searchRadarItemsByCatalogCode, searchRadarItemsByKeywords
--
-- PREREQUISITES:
--   pg_trgm extension must be enabled (run this script first).
--
-- IMPORTANT: CREATE INDEX CONCURRENTLY cannot run inside a transaction block.
-- Do NOT use psql --single-transaction flag when running this script.
-- Each statement must run in autocommit mode (the default for psql).
-- If you use a migration tool that wraps everything in a transaction,
-- remove CONCURRENTLY from the statements below (expect table locks).
--
-- Usage:
--   psql $DATABASE_URL -f prisma/manual-migrations/015_radar_item_catalog_indexes.sql
--
-- Post-deploy validation:
--   SELECT indexname, indexdef FROM pg_indexes
--   WHERE tablename = 'radar_opportunity_items'
--   AND indexname LIKE 'radar_opportunity_item_%';

-- Enable pg_trgm extension (idempotent).
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- B-tree index for exact catalog code lookups (catmatCode).
-- Used by: searchRadarItemsByCatalogCode WHERE catmatCode = ?
CREATE INDEX CONCURRENTLY IF NOT EXISTS "radar_opportunity_item_catmat_code_idx"
  ON "radar_opportunity_items" ("catmatCode");

-- B-tree index for exact catalog code lookups (catserCode).
-- Used by: searchRadarItemsByCatalogCode WHERE catserCode = ?
CREATE INDEX CONCURRENTLY IF NOT EXISTS "radar_opportunity_item_catser_code_idx"
  ON "radar_opportunity_items" ("catserCode");

-- GIN trigram index for keyword search on item descriptions.
-- Used by: searchRadarItemsByKeywords WHERE normalizedDescription ILIKE '%token%'
-- WARNING: This index may take several minutes on large tables (> 500k rows).
CREATE INDEX CONCURRENTLY IF NOT EXISTS "radar_opportunity_item_normalized_desc_trgm_idx"
  ON "radar_opportunity_items" USING GIN ("normalizedDescription" gin_trgm_ops);
