import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function run() {
  console.log("Connecting to database...");

  await prisma.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS vector`);
  console.log("pgvector extension ready.");

  console.log("1/2 — Creating HNSW index on RadarOpportunityIndex.embedding (may take a few minutes)...");
  await prisma.$executeRawUnsafe(
    `CREATE INDEX CONCURRENTLY IF NOT EXISTS "RadarOpportunityIndex_embedding_hnsw_idx"
     ON "RadarOpportunityIndex"
     USING hnsw ("embedding" vector_cosine_ops)
     WITH (m = 16, ef_construction = 64)`
  );
  console.log("1/2 — RadarOpportunityIndex HNSW index created.");

  console.log("2/2 — Creating HNSW index on UserBusinessProfile.profileEmbedding...");
  await prisma.$executeRawUnsafe(
    `CREATE INDEX CONCURRENTLY IF NOT EXISTS "UserBusinessProfile_profileEmbedding_hnsw_idx"
     ON "UserBusinessProfile"
     USING hnsw ("profileEmbedding" vector_cosine_ops)
     WITH (m = 16, ef_construction = 64)`
  );
  console.log("2/2 — UserBusinessProfile HNSW index created.");

  await prisma.$disconnect();
  console.log("Done. HNSW indexes are active.");
}

run().catch((e) => {
  console.error("Failed:", e);
  process.exit(1);
});
