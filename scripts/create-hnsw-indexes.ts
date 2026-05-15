import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function run() {
  console.log("Connecting to database...");

  await prisma.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS vector`);
  console.log("pgvector extension ready.");

  console.log("1/2 — Creating IVFFlat index on RadarOpportunityIndex.embedding...");
  await prisma.$executeRawUnsafe(
    `CREATE INDEX CONCURRENTLY IF NOT EXISTS "RadarOpportunityIndex_embedding_idx"
     ON "RadarOpportunityIndex"
     USING ivfflat ("embedding" vector_cosine_ops)
     WITH (lists = 50)`
  );
  console.log("1/2 — RadarOpportunityIndex IVFFlat index created.");

  console.log("2/2 — Creating IVFFlat index on UserBusinessProfile.profileEmbedding...");
  await prisma.$executeRawUnsafe(
    `CREATE INDEX CONCURRENTLY IF NOT EXISTS "UserBusinessProfile_profileEmbedding_idx"
     ON "UserBusinessProfile"
     USING ivfflat ("profileEmbedding" vector_cosine_ops)
     WITH (lists = 10)`
  );
  console.log("2/2 — UserBusinessProfile IVFFlat index created.");

  await prisma.$disconnect();
  console.log("Done. IVFFlat indexes are active.");
}

run().catch((e) => {
  console.error("Failed:", e);
  process.exit(1);
});
