/**
 * Cleanup SC Radar Opportunities
 * 
 * Removes old SC portal opportunities from RadarOpportunityIndex
 * to force a fresh fetch from the new API.
 * 
 * Usage:
 *   npx tsx scripts/cleanup-sc-radar.ts [--dry-run] [--days=30]
 */

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const daysArg = args.find((a) => a.startsWith("--days="));
  const days = daysArg ? parseInt(daysArg.split("=")[1]!, 10) : 30;

  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);

  console.log(`\n🔍 SC Radar Cleanup`);
  console.log(`   Mode: ${dryRun ? "DRY RUN (no changes)" : "LIVE"}`);
  console.log(`   Cutoff: ${cutoff.toISOString()} (older than ${days} days)\n`);

  // Count SC opportunities
  const totalCount = await prisma.radarOpportunityIndex.count({
    where: {
      OR: [
        { uf: "SC" },
        { sourceKind: "portal:sc" },
        { externalPortalName: { contains: "Santa Catarina", mode: "insensitive" } }
      ]
    }
  });

  console.log(`📊 Total SC opportunities in database: ${totalCount}`);

  // Count old SC opportunities
  const oldCount = await prisma.radarOpportunityIndex.count({
    where: {
      OR: [
        { uf: "SC" },
        { sourceKind: "portal:sc" },
        { externalPortalName: { contains: "Santa Catarina", mode: "insensitive" } }
      ],
      dataPublicacaoPncp: { lt: cutoff }
    }
  });

  console.log(`🗑️  SC opportunities older than ${days} days: ${oldCount}`);

  if (oldCount === 0) {
    console.log(`\n✅ No old SC opportunities to clean up.`);
    await prisma.$disconnect();
    return;
  }

  // Show sample of what will be deleted
  const sample = await prisma.radarOpportunityIndex.findMany({
    where: {
      OR: [
        { uf: "SC" },
        { sourceKind: "portal:sc" },
        { externalPortalName: { contains: "Santa Catarina", mode: "insensitive" } }
      ],
      dataPublicacaoPncp: { lt: cutoff }
    },
    select: {
      id: true,
      pncpVisibleTitle: true,
      source: true,
      sourceKind: true,
      uf: true,
      dataPublicacaoPncp: true,
      pncpEstimatedValue: true
    },
    take: 5,
    orderBy: { dataPublicacaoPncp: "desc" }
  });

  console.log(`\n📋 Sample opportunities to delete:`);
  for (const item of sample) {
    const date = item.dataPublicacaoPncp?.toISOString().slice(0, 10) || "data desconhecida";
    console.log(`   - ${(item.pncpVisibleTitle || "sem titulo").slice(0, 60)}... (${item.sourceKind || item.source}, ${date})`);
  }

  if (dryRun) {
    console.log(`\n⚠️  DRY RUN — No changes made. Remove --dry-run to execute.`);
    await prisma.$disconnect();
    return;
  }

  // Delete old SC opportunities
  console.log(`\n🗑️  Deleting old SC opportunities...`);
  const result = await prisma.radarOpportunityIndex.deleteMany({
    where: {
      OR: [
        { uf: "SC" },
        { sourceKind: "portal:sc" },
        { externalPortalName: { contains: "Santa Catarina", mode: "insensitive" } }
      ],
      dataPublicacaoPncp: { lt: cutoff }
    }
  });

  console.log(`✅ Deleted ${result.count} old SC opportunities.`);

  // Also clean search cache for SC
  const cacheResult = await prisma.radarSearchCache.deleteMany({
    where: {
      OR: [
        { ufScope: { contains: "SC" } },
        { cacheKey: { contains: "sc" } }
      ]
    }
  });

  console.log(`✅ Cleaned ${cacheResult.count} SC search cache entries.`);

  // Show remaining count
  const remainingCount = await prisma.radarOpportunityIndex.count({
    where: {
      OR: [
        { uf: "SC" },
        { sourceKind: "portal:sc" },
        { externalPortalName: { contains: "Santa Catarina", mode: "insensitive" } }
      ]
    }
  });

  console.log(`\n📊 SC opportunities remaining: ${remainingCount}`);
  console.log(`\n💡 Next sync will fetch fresh data from https://compras.sc.gov.br/api/editais`);

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error("❌ Error:", err);
  process.exit(1);
});
