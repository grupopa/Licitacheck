import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function run() {
  const [totalRows] = await prisma.$queryRaw<Array<{ total: bigint }>>`
    SELECT COUNT(*) as total FROM "RadarOpportunityIndex"
  `;
  const [withEmbedding] = await prisma.$queryRaw<Array<{ total: bigint }>>`
    SELECT COUNT(*) as total FROM "RadarOpportunityIndex" WHERE embedding IS NOT NULL
  `;
  console.log(`RadarOpportunityIndex: ${totalRows.total} total, ${withEmbedding.total} com embedding`);

  const indexes = await prisma.$queryRaw<Array<{ indexname: string; indexdef: string }>>`
    SELECT indexname, indexdef
    FROM pg_indexes
    WHERE tablename IN ('RadarOpportunityIndex', 'UserBusinessProfile')
      AND (indexname LIKE '%embedding%' OR indexname LIKE '%hnsw%' OR indexname LIKE '%ivfflat%')
    ORDER BY tablename, indexname
  `;

  if (indexes.length === 0) {
    console.log("Nenhum índice de embedding encontrado.");
  } else {
    for (const row of indexes) {
      const type = row.indexdef.includes("hnsw") ? "HNSW ✓" : row.indexdef.includes("ivfflat") ? "IVFFlat ✓" : "outro";
      console.log(`[${type}] ${row.indexname}`);
    }
  }

  await prisma.$disconnect();
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
