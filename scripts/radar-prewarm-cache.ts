import { prisma } from "@/server/db";
import {
  getRadarOpportunityIndexStatus,
  syncRadarOpportunityIndex
} from "@/server/services/radar/radar-opportunity-service";

async function main() {
  const maxPagesRaw = Number(process.env.RADAR_INDEX_SYNC_MAX_PAGES ?? "");
  const maxPages =
    Number.isFinite(maxPagesRaw) && maxPagesRaw >= 10 && maxPagesRaw <= 3_000
      ? Math.trunc(maxPagesRaw)
      : undefined;

  console.log(
    `[RADAR PREWARM] start maxPages=${maxPages ?? "default"} at=${new Date().toISOString()}`
  );

  await syncRadarOpportunityIndex({
    force: true,
    reason: "prewarm-script",
    maxPages
  });

  const expiredCacheResult = await prisma.radarSearchCache.deleteMany({
    where: {
      expiresAt: {
        lt: new Date()
      }
    }
  });

  const status = await getRadarOpportunityIndexStatus();
  console.log(
    `[RADAR PREWARM] done totalRows=${status.totalRows} fresh=${status.isFresh} expiredCaches=${expiredCacheResult.count} lastSuccessAt=${status.lastSuccessAt}`
  );
}

main()
  .catch((error) => {
    console.error("[RADAR PREWARM] fatal", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
