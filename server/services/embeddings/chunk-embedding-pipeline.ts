import { Prisma } from "@prisma/client";
import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { embeddingToSql, generateEmbedding } from "./embedding-service";

const pipelineLogger = logger.child({ scope: "chunk-embedding-pipeline" });

export async function generateChunkEmbeddings(input: {
  analysisId: string;
  uploadedDocumentId: string;
}): Promise<void> {
  const chunks = await prisma.$queryRaw<Array<{ id: string; content: string }>>(
    Prisma.sql`SELECT "id", "content" FROM "DocumentChunk"
     WHERE "uploadedDocumentId" = ${input.uploadedDocumentId}
       AND "embedding" IS NULL
     LIMIT 300`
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

      await prisma.$executeRaw(
        Prisma.sql`UPDATE "DocumentChunk" SET "embedding" = ${vectorLiteral}::vector WHERE "id" = ${chunk.id}`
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
    const rows = await prisma.$queryRaw<
      Array<{
        id: string;
        uploadedDocumentId: string;
        chunkIndex: number;
        content: string;
        section: string | null;
        similarity: number;
      }>
    >(
      Prisma.sql`SELECT
         "id",
         "uploadedDocumentId",
         "chunkIndex",
         "content",
         "section",
         1 - ("embedding" <=> ${vectorLiteral}::vector) AS "similarity"
       FROM "DocumentChunk"
       WHERE "analysisId" = ${input.analysisId}
         AND "embedding" IS NOT NULL
       ORDER BY "embedding" <=> ${vectorLiteral}::vector
       LIMIT ${limit}`
    );

    return rows;
  } catch (error) {
    pipelineLogger.warn("Vector chunk search failed (pgvector may not be installed).", { error });
    return [];
  }
}
