import { prisma } from "@/server/db";
import { logger } from "@/server/logging/logger";
import { embeddingToSql, generateEmbedding } from "./embedding-service";

const pipelineLogger = logger.child({ scope: "chunk-embedding-pipeline" });

/**
 * Generates and persists embeddings for all chunks of a given document.
 * Runs after upsertDocumentChunks — does not block chunk creation.
 * Safe to call fire-and-forget: never throws.
 */
export async function generateChunkEmbeddings(input: {
  analysisId: string;
  uploadedDocumentId: string;
}): Promise<void> {
  const chunks = await prisma.$queryRawUnsafe<Array<{ id: string; content: string }>>(
    `SELECT "id", "content" FROM "DocumentChunk"
     WHERE "uploadedDocumentId" = $1
       AND "embedding" IS NULL
     LIMIT 300`,
    input.uploadedDocumentId
  );

  if (chunks.length === 0) {
    return;
  }

  let success = 0;

  for (const chunk of chunks) {
    try {
      const embedding = await generateEmbedding(chunk.content);

      if (!embedding) {
        continue;
      }

      const vectorLiteral = embeddingToSql(embedding);

      await prisma.$executeRawUnsafe(
        `UPDATE "DocumentChunk" SET "embedding" = $1::vector WHERE "id" = $2`,
        vectorLiteral,
        chunk.id
      );

      success++;
    } catch (error) {
      pipelineLogger.warn("Failed to embed document chunk.", {
        chunkId: chunk.id,
        error
      });
    }
  }

  pipelineLogger.info("Document chunk embedding batch complete.", {
    analysisId: input.analysisId,
    uploadedDocumentId: input.uploadedDocumentId,
    total: chunks.length,
    success
  });
}

/**
 * Vector similarity search over DocumentChunk for a given analysis.
 * Returns chunks ordered by cosine distance to the query embedding.
 * Falls back to empty array if pgvector is unavailable.
 */
export async function vectorSearchDocumentChunks(input: {
  analysisId: string;
  query: string;
  limit?: number;
}): Promise<
  Array<{
    id: string;
    uploadedDocumentId: string;
    chunkIndex: number;
    content: string;
    section: string | null;
    similarity: number;
  }>
> {
  const limit = Math.min(Math.max(input.limit ?? 6, 2), 16);
  const embedding = await generateEmbedding(input.query);

  if (!embedding) {
    return [];
  }

  const vectorLiteral = embeddingToSql(embedding);

  try {
    const rows = await prisma.$queryRawUnsafe<
      Array<{
        id: string;
        uploadedDocumentId: string;
        chunkIndex: number;
        content: string;
        section: string | null;
        similarity: number;
      }>
    >(
      `SELECT
         "id",
         "uploadedDocumentId",
         "chunkIndex",
         "content",
         "section",
         1 - ("embedding" <=> $1::vector) AS "similarity"
       FROM "DocumentChunk"
       WHERE "analysisId" = $2
         AND "embedding" IS NOT NULL
       ORDER BY "embedding" <=> $1::vector
       LIMIT $3`,
      vectorLiteral,
      input.analysisId,
      limit
    );

    return rows;
  } catch (error) {
    pipelineLogger.warn("Vector chunk search failed (pgvector may not be installed).", { error });
    return [];
  }
}
