-- Upgrade vector indexes from IVFFlat to HNSW for better query performance.
-- HNSW is faster than IVFFlat for semantic KNN searches and handles growing
-- datasets better (no need to pre-specify number of clusters).
--
-- Run against your database after deploying:
--   psql $DATABASE_URL -f prisma/manual-migrations/015_hnsw_embedding_index.sql
--
-- IMPORTANT: CREATE INDEX CONCURRENTLY and DROP INDEX CONCURRENTLY cannot run
-- inside a transaction block. Do NOT use psql --single-transaction when running this.
-- On Railway: run via psql using DATABASE_PUBLIC_URL.

-- HNSW index for semantic KNN search on RadarOpportunityIndex.
-- m=16 (connections per layer) and ef_construction=64 are good defaults for
-- 1536-dimensional vectors with cosine similarity.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "RadarOpportunityIndex_embedding_hnsw_idx"
  ON "RadarOpportunityIndex"
  USING hnsw ("embedding" vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

-- HNSW index for profile similarity queries on UserBusinessProfile.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "UserBusinessProfile_profileEmbedding_hnsw_idx"
  ON "UserBusinessProfile"
  USING hnsw ("profileEmbedding" vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

-- After confirming HNSW indexes are working, the old IVFFlat indexes can be dropped:
-- DROP INDEX CONCURRENTLY IF EXISTS "RadarOpportunityIndex_embedding_idx";
-- DROP INDEX CONCURRENTLY IF EXISTS "DocumentChunk_embedding_idx";
-- (kept commented out — run manually after validating HNSW performance)
