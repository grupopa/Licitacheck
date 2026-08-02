import { Prisma } from "@prisma/client";
import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { embeddingToSql, generateEmbedding } from "./embedding-service";

const pipelineLogger = logger.child({ scope: "radar-embedding-pipeline" });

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

      await prisma.$executeRaw(
        Prisma.sql`UPDATE "RadarOpportunityIndex" SET "embedding" = ${vectorLiteral}::vector WHERE "numeroControlePncp" = ${item.numeroControlePncp}`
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
    const conditions: Prisma.Sql[] = [
      Prisma.sql`"embedding" IS NOT NULL`
    ];

    if (input.uf) {
      conditions.push(Prisma.sql`"uf" = ${input.uf}`);
    }

    if (input.modalidadeNormalized) {
      conditions.push(Prisma.sql`"modalidadeNormalized" ILIKE ${`%${input.modalidadeNormalized}%`}`);
    }

    const whereClause = Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`;

    const rows = await prisma.$queryRaw<Array<{ numeroControlePncp: string }>>(
      Prisma.sql`SELECT "numeroControlePncp"
       FROM "RadarOpportunityIndex"
       ${whereClause}
       ORDER BY "embedding" <=> ${vectorLiteral}::vector
       LIMIT ${limit}`
    );

    return rows.map((row) => row.numeroControlePncp);
  } catch (error) {
    pipelineLogger.warn("Semantic radar search failed (pgvector may not be installed).", { error });
    return [];
  }
}
