-- Module 4: Company profile adherence engine
-- Stores the user's business profile as a vector embedding for cosine similarity
-- against radar opportunity embeddings.

ALTER TABLE "UserBusinessProfile"
  ADD COLUMN IF NOT EXISTS "profileEmbedding" vector(1536),
  ADD COLUMN IF NOT EXISTS "profileEmbeddingUpdatedAt" TIMESTAMPTZ;
