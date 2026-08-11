import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();
async function check() {
  const cols = await prisma.$queryRawUnsafe<Array<{column_name:string}>>(
    "SELECT column_name FROM information_schema.columns WHERE table_name = 'RadarSyncState' ORDER BY ordinal_position"
  );
  console.log("Columns:", cols.map(c => c.column_name).join(", "));

  const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
    "SELECT * FROM \"RadarSyncState\" ORDER BY 1"
  );
  rows.forEach(r => console.log(JSON.stringify(r)));
  await prisma.$disconnect();
}
check().catch(e => { console.error(e); process.exit(1); });
