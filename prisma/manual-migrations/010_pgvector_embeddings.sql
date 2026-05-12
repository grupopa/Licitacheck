-- Manual migration: pgvector embeddings for semantic search
-- Adds vector(1536) columns to RadarOpportunityIndex and DocumentChunk.
-- Enables cosine similarity search (semantic radar search + RAG chat).
--
-- Prerequisites: pgvector extension must be available on the PostgreSQL server.
-- Railway PostgreSQL supports pgvector out of the box.
--
-- Run once against your database after deploying:
--   psql $DATABASE_URL -f prisma/manual-migrations/010_pgvector_embeddings.sql
--
-- IMPORTANT: CREATE INDEX CONCURRENTLY cannot run inside a transaction block.
-- Do NOT use psql --single-transaction flag when running this script.

-- Enable pgvector extension (idempotent).
CREATE EXTENSION IF NOT EXISTS vector;

-- Add embedding column to RadarOpportunityIndex.
-- Nullable — filled asynchronously by the embedding pipeline.
ALTER TABLE "RadarOpportunityIndex"
  ADD COLUMN IF NOT EXISTS "embedding" vector(1536);

-- IVFFlat index for approximate nearest-neighbor search on radar opportunities.
-- lists=100 is suitable for up to ~1M rows; increase to 200 for larger datasets.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "RadarOpportunityIndex_embedding_idx"
  ON "RadarOpportunityIndex"
  USING ivfflat ("embedding" vector_cosine_ops) WITH (lists = 100);

-- Add embedding column to DocumentChunk (for RAG chat).
ALTER TABLE "DocumentChunk"
  ADD COLUMN IF NOT EXISTS "embedding" vector(1536);

-- Add section column to DocumentChunk to identify which part of the edital it came from.
ALTER TABLE "DocumentChunk"
  ADD COLUMN IF NOT EXISTS "section" TEXT;

-- IVFFlat index for RAG chunk retrieval.
-- lists=50 is appropriate since chunk volume per deployment is lower.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "DocumentChunk_embedding_idx"
  ON "DocumentChunk"
  USING ivfflat ("embedding" vector_cosine_ops) WITH (lists = 50);
