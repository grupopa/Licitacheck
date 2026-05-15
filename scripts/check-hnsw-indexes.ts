import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function run() {
  const rows = await prisma.$queryRaw<Array<{ indexname: string; indexdef: string }>>`
    SELECT indexname, indexdef
    FROM pg_indexes
    WHERE tablename IN ('RadarOpportunityIndex', 'UserBusinessProfile')
      AND (indexname LIKE '%embedding%' OR indexname LIKE '%hnsw%')
    ORDER BY tablename, indexname
  `;

  if (rows.length === 0) {
    console.log("Nenhum índice de embedding encontrado.");
  } else {
    for (const row of rows) {
      const type = row.indexdef.includes("hnsw") ? "HNSW ✓" : row.indexdef.includes("ivfflat") ? "IVFFlat" : "outro";
      console.log(`[${type}] ${row.indexname}`);
    }
  }

  await prisma.$disconnect();
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
