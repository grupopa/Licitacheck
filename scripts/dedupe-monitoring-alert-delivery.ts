import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

type DuplicateStatsRow = {
  duplicate_groups: bigint | number;
  duplicate_rows: bigint | number;
};

function toNumber(value: bigint | number): number {
  return typeof value === "bigint" ? Number(value) : value;
}

async function hasMonitoringAlertDeliveryTable() {
  const result = await prisma.$queryRaw<Array<{ table_name: string | null }>>`
    SELECT to_regclass('public."MonitoringAlertDelivery"')::text AS table_name
  `;

  return Boolean(result[0]?.table_name);
}

async function readDuplicateStats(): Promise<{ groups: number; rows: number }> {
  const rows = await prisma.$queryRaw<DuplicateStatsRow[]>`
    SELECT
      COUNT(*)::bigint AS duplicate_groups,
      COALESCE(SUM(group_count - 1), 0)::bigint AS duplicate_rows
    FROM (
      SELECT COUNT(*)::bigint AS group_count
      FROM "MonitoringAlertDelivery"
      GROUP BY "monitoringEventId", channel
      HAVING COUNT(*) > 1
    ) grouped
  `;

  const stats = rows[0];

  return {
    groups: stats ? toNumber(stats.duplicate_groups) : 0,
    rows: stats ? toNumber(stats.duplicate_rows) : 0
  };
}

async function deleteDuplicateRows() {
  return prisma.$executeRaw`
    WITH ranked AS (
      SELECT
        id,
        ROW_NUMBER() OVER (
          PARTITION BY "monitoringEventId", channel
          ORDER BY
            CASE status
              WHEN 'SENT' THEN 0
              WHEN 'QUEUED' THEN 1
              ELSE 2
            END,
            COALESCE("sentAt", "createdAt") DESC,
            "createdAt" DESC,
            id DESC
        ) AS row_num
      FROM "MonitoringAlertDelivery"
    )
    DELETE FROM "MonitoringAlertDelivery" target
    USING ranked
    WHERE target.id = ranked.id
      AND ranked.row_num > 1
  `;
}

async function main() {
  const tableExists = await hasMonitoringAlertDeliveryTable();

  if (!tableExists) {
    console.log(
      "[dedupe-monitoring-alert-delivery] MonitoringAlertDelivery table not found. Skipping dedupe."
    );
    return;
  }

  const before = await readDuplicateStats();

  if (before.rows === 0) {
    console.log("[dedupe-monitoring-alert-delivery] No duplicate deliveries found.");
    return;
  }

  const deletedRows = await deleteDuplicateRows();
  const after = await readDuplicateStats();

  console.log(
    `[dedupe-monitoring-alert-delivery] Deleted ${deletedRows} duplicate row(s). groupsBefore=${before.groups} rowsBefore=${before.rows} groupsAfter=${after.groups} rowsAfter=${after.rows}`
  );
}

main()
  .catch((error) => {
    console.error("[dedupe-monitoring-alert-delivery] Failed to dedupe deliveries.", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
