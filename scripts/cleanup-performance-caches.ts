import { prisma } from "@/server/infra/database/db";

async function main() {
  const now = new Date();
  const retentionDaysRaw = Number(process.env.PERFORMANCE_CACHE_RETENTION_DAYS ?? "");
  const retentionDays =
    Number.isFinite(retentionDaysRaw) && retentionDaysRaw >= 1 && retentionDaysRaw <= 30
      ? Math.trunc(retentionDaysRaw)
      : 7;
  const staleLogDaysRaw = Number(process.env.RADAR_SEARCH_LOG_RETENTION_DAYS ?? "");
  const staleLogDays =
    Number.isFinite(staleLogDaysRaw) && staleLogDaysRaw >= 7 && staleLogDaysRaw <= 365
      ? Math.trunc(staleLogDaysRaw)
      : 90;

  const expiredCacheResult = await prisma.radarSearchCache.deleteMany({
    where: {
      expiresAt: {
        lt: now
      }
    }
  });

  const oldCacheResult = await prisma.radarSearchCache.deleteMany({
    where: {
      updatedAt: {
        lt: new Date(now.getTime() - retentionDays * 24 * 60 * 60 * 1000)
      }
    }
  });

  const oldLogResult = await prisma.radarSearchLog.deleteMany({
    where: {
      createdAt: {
        lt: new Date(now.getTime() - staleLogDays * 24 * 60 * 60 * 1000)
      }
    }
  });

  console.log(
    [
      "[PERFORMANCE CACHE CLEANUP] done",
      `expiredCaches=${expiredCacheResult.count}`,
      `oldCaches=${oldCacheResult.count}`,
      `oldRadarLogs=${oldLogResult.count}`,
      `at=${now.toISOString()}`
    ].join(" ")
  );
}

main()
  .catch((error) => {
    console.error("[PERFORMANCE CACHE CLEANUP] fatal", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
