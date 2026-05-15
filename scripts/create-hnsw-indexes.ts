import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function run() {
  console.log("Connecting to database...");

  await prisma.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS vector`);
  console.log("pgvector extension ready.");

  // HNSW uses maintenance_work_mem during build — 256MB is safe on Railway Pro.
  // Using CREATE INDEX without CONCURRENTLY to avoid Docker /dev/shm shared memory
  // limits (64MB per container). This locks the table for the duration of the build
  // (typically 1–3 minutes for 33k rows × 1536 dims).
  await prisma.$executeRawUnsafe(`ALTER SYSTEM SET maintenance_work_mem = '256MB'`);
  await prisma.$executeRawUnsafe(`SELECT pg_reload_conf()`);
  console.log("maintenance_work_mem set to 256MB.");

  await prisma.$executeRawUnsafe(
    `DROP INDEX IF EXISTS "RadarOpportunityIndex_embedding_idx"`
  );
  await prisma.$executeRawUnsafe(
    `DROP INDEX IF EXISTS "UserBusinessProfile_profileEmbedding_idx"`
  );
  console.log("Old IVFFlat indexes dropped (if existed).");

  console.log("1/2 — Creating HNSW index on RadarOpportunityIndex.embedding...");
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "RadarOpportunityIndex_embedding_hnsw_idx"
     ON "RadarOpportunityIndex"
     USING hnsw ("embedding" vector_cosine_ops)
     WITH (m = 16, ef_construction = 64)`
  );
  console.log("1/2 — RadarOpportunityIndex HNSW index created.");

  console.log("2/2 — Creating HNSW index on UserBusinessProfile.profileEmbedding...");
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "UserBusinessProfile_profileEmbedding_hnsw_idx"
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
