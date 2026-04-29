import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function run() {
  console.log("Connecting to production database...");

  await prisma.$executeRawUnsafe("CREATE EXTENSION IF NOT EXISTS pg_trgm");
  console.log("pg_trgm extension ready.");

  await prisma.$executeRawUnsafe(
    `CREATE INDEX CONCURRENTLY IF NOT EXISTS "RadarOpportunityIndex_queryTextNormalized_trgm_idx" ON "RadarOpportunityIndex" USING gin ("queryTextNormalized" gin_trgm_ops)`
  );
  console.log("1/4 — queryTextNormalized GIN index created.");

  await prisma.$executeRawUnsafe(
    `CREATE INDEX CONCURRENTLY IF NOT EXISTS "RadarOpportunityIndex_situacaoNormalized_trgm_idx" ON "RadarOpportunityIndex" USING gin ("situacaoNormalized" gin_trgm_ops)`
  );
  console.log("2/4 — situacaoNormalized GIN index created.");

  await prisma.$executeRawUnsafe(
    `CREATE INDEX CONCURRENTLY IF NOT EXISTS "RadarOpportunityIndex_agencyNormalized_trgm_idx" ON "RadarOpportunityIndex" USING gin ("agencyNormalized" gin_trgm_ops)`
  );
  console.log("3/4 — agencyNormalized GIN index created.");

  await prisma.$executeRawUnsafe(
    `CREATE INDEX CONCURRENTLY IF NOT EXISTS "RadarOpportunityIndex_cityNormalized_trgm_idx" ON "RadarOpportunityIndex" USING gin ("cityNormalized" gin_trgm_ops)`
  );
  console.log("4/4 — cityNormalized GIN index created.");

  await prisma.$disconnect();
  console.log("All GIN trigram indexes created successfully.");
}

run().catch((e) => {
  console.error("Failed:", e);
  process.exit(1);
});
