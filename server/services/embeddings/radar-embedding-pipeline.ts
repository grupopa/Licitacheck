import { prisma } from "@/server/db";
import { logger } from "@/server/logging/logger";
import { embeddingToSql, generateEmbedding } from "./embedding-service";

const pipelineLogger = logger.child({ scope: "radar-embedding-pipeline" });

/**
 * Generates and persists embeddings for a batch of radar opportunities.
 * Runs asynchronously — does not block the upsert flow.
 * Safe to call fire-and-forget: never throws.
 */
export async function generateRadarEmbeddingsBatch(
  items: Array<{
    numeroControlePncp: string;
    objetoCompra?: string | null;
    agency?: string | null;
    modalidadeNome?: string | null;
    uf?: string | null;
  }>
): Promise<void> {
  if (items.length === 0) {
    return;
  }

  let success = 0;
  let skipped = 0;

  for (const item of items) {
    try {
      const text = [
        item.objetoCompra,
        item.agency,
        item.modalidadeNome,
        item.uf
      ]
        .filter(Boolean)
        .join(" ")
        .trim();

      if (!text || text.length < 8) {
        skipped++;
        continue;
      }

      const embedding = await generateEmbedding(text);

      if (!embedding) {
        skipped++;
        continue;
      }

      const vectorLiteral = embeddingToSql(embedding);

      await prisma.$executeRawUnsafe(
        `UPDATE "RadarOpportunityIndex" SET "embedding" = $1::vector WHERE "numeroControlePncp" = $2`,
        vectorLiteral,
        item.numeroControlePncp
      );

      success++;
    } catch (error) {
      pipelineLogger.warn("Failed to generate radar embedding for item.", {
        numeroControlePncp: item.numeroControlePncp,
        error
      });
    }
  }

  pipelineLogger.info("Radar embedding batch complete.", {
    total: items.length,
    success,
    skipped
  });
}

/**
 * Semantic similarity search over RadarOpportunityIndex.
 * Returns matching control numbers ordered by cosine similarity.
 * Returns empty array when pgvector is unavailable or embedding fails.
 */
export async function semanticSearchRadarOpportunities(input: {
  query: string;
  uf?: string | null;
  modalidadeNormalized?: string | null;
  limit?: number;
}): Promise<string[]> {
  const limit = Math.min(Math.max(input.limit ?? 60, 10), 200);
  const embedding = await generateEmbedding(input.query);

  if (!embedding) {
    return [];
  }

  const vectorLiteral = embeddingToSql(embedding);

  try {
    const params: unknown[] = [vectorLiteral, limit];

    const ufFilter = input.uf
      ? `AND "uf" = $${params.push(input.uf)}`
      : "";
    const modalityFilter = input.modalidadeNormalized
      ? `AND "modalidadeNormalized" ILIKE $${params.push(`%${input.modalidadeNormalized}%`)}`
      : "";

    const rows = await prisma.$queryRawUnsafe<Array<{ numeroControlePncp: string }>>(
      `SELECT "numeroControlePncp"
       FROM "RadarOpportunityIndex"
       WHERE "embedding" IS NOT NULL
         ${ufFilter}
         ${modalityFilter}
       ORDER BY "embedding" <=> $1::vector
       LIMIT $2`,
      ...params
    );

    return rows.map((row) => row.numeroControlePncp);
  } catch (error) {
    pipelineLogger.warn("Semantic radar search failed (pgvector may not be installed).", { error });
    return [];
  }
}
