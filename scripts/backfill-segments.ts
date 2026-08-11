import { detectSegmentsInText } from "../server/services/account/cnae-segment-catalog";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  let updated = 0;
  let batch = 0;

  while (true) {
    const rows = await prisma.$queryRawUnsafe<Array<{ id: string; objetoCompra: string }>>(
      `SELECT id, "objetoCompra"
       FROM "RadarOpportunityIndex"
       WHERE array_length(segments, 1) IS NULL
          OR array_length(segments, 1) = 0
       LIMIT 500`
    );

    if (rows.length === 0) break;
    batch++;
    console.error(`Batch ${batch}: ${rows.length} rows`);

    for (const row of rows) {
      const segments = detectSegmentsInText(row.objetoCompra);
      const segArray = segments.length > 0 ? segments : ["__empty__"];
      await prisma.$executeRawUnsafe(
        `UPDATE "RadarOpportunityIndex" SET segments = $1::text[] WHERE id = $2`,
        segArray,
        row.id
      );
      updated++;
    }

    console.error(`  Progress: ${updated} total`);
  }

  console.log(`Done. Total updated: ${updated}`);
}

main().catch(console.error).finally(() => prisma.$disconnect());
