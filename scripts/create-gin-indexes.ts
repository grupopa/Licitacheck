import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function run() {
  console.log("Connecting to production database...");

  await prisma.$executeRawUnsafe("CREATE EXTENSION IF NOT EXISTS pg_trgm");
  console.log("pg_trgm extension ready.");

  // ── RadarOpportunityIndex GIN indexes (existing) ──────────────────

  await prisma.$executeRawUnsafe(
    `CREATE INDEX CONCURRENTLY IF NOT EXISTS "RadarOpportunityIndex_queryTextNormalized_trgm_idx" ON "RadarOpportunityIndex" USING gin ("queryTextNormalized" gin_trgm_ops)`
  );
  console.log("1/7 — queryTextNormalized GIN index created.");

  await prisma.$executeRawUnsafe(
    `CREATE INDEX CONCURRENTLY IF NOT EXISTS "RadarOpportunityIndex_situacaoNormalized_trgm_idx" ON "RadarOpportunityIndex" USING gin ("situacaoNormalized" gin_trgm_ops)`
  );
  console.log("2/7 — situacaoNormalized GIN index created.");

  await prisma.$executeRawUnsafe(
    `CREATE INDEX CONCURRENTLY IF NOT EXISTS "RadarOpportunityIndex_agencyNormalized_trgm_idx" ON "RadarOpportunityIndex" USING gin ("agencyNormalized" gin_trgm_ops)`
  );
  console.log("3/7 — agencyNormalized GIN index created.");

  await prisma.$executeRawUnsafe(
    `CREATE INDEX CONCURRENTLY IF NOT EXISTS "RadarOpportunityIndex_cityNormalized_trgm_idx" ON "RadarOpportunityIndex" USING gin ("cityNormalized" gin_trgm_ops)`
  );
  console.log("4/7 — cityNormalized GIN index created.");

  // ── RadarOpportunityItem indexes (NEW — CATMAT/CATSER + keyword) ──

  await prisma.$executeRawUnsafe(
    `CREATE INDEX CONCURRENTLY IF NOT EXISTS "radar_opportunity_item_catmat_code_idx" ON "radar_opportunity_items" ("catmatCode")`
  );
  console.log("5/7 — RadarOpportunityItem.catmatCode B-tree index created.");

  await prisma.$executeRawUnsafe(
    `CREATE INDEX CONCURRENTLY IF NOT EXISTS "radar_opportunity_item_catser_code_idx" ON "radar_opportunity_items" ("catserCode")`
  );
  console.log("6/7 — RadarOpportunityItem.catserCode B-tree index created.");

  await prisma.$executeRawUnsafe(
    `CREATE INDEX CONCURRENTLY IF NOT EXISTS "radar_opportunity_item_normalized_desc_trgm_idx" ON "radar_opportunity_items" USING GIN ("normalizedDescription" gin_trgm_ops)`
  );
  console.log("7/7 — RadarOpportunityItem.normalizedDescription GIN trigram index created.");

  await prisma.$disconnect();
  console.log("All GIN trigram indexes created successfully.");
}

run().catch((e) => {
  console.error("Failed:", e);
  process.exit(1);
});
