import { prisma } from "@/server/infra/database/db";
import { runMonitoringOrchestrator } from "@/src/modules/monitoring-v2/services/monitoring-orchestrator.service";

type CliOptions = {
  userId?: string;
  portal?: string;
  maxEvents?: number;
  maxUsers: number;
};

function parseCliOptions(): CliOptions {
  const userIdArg = process.argv.find((argument) => argument.startsWith("--user-id="));
  const portalArg = process.argv.find((argument) => argument.startsWith("--portal="));
  const maxEventsArg = process.argv.find((argument) => argument.startsWith("--max-events="));
  const maxUsersArg = process.argv.find((argument) => argument.startsWith("--max-users="));

  const userId = userIdArg ? userIdArg.slice("--user-id=".length).trim() : undefined;
  const portalRaw = portalArg ? portalArg.slice("--portal=".length).trim().toLowerCase() : undefined;
  const maxEventsRaw = maxEventsArg ? Number(maxEventsArg.slice("--max-events=".length)) : undefined;
  const maxUsersRaw = maxUsersArg ? Number(maxUsersArg.slice("--max-users=".length)) : undefined;

  const maxEvents =
    Number.isFinite(maxEventsRaw) && (maxEventsRaw as number) >= 1 && (maxEventsRaw as number) <= 500
      ? Math.trunc(maxEventsRaw as number)
      : undefined;

  const maxUsers =
    Number.isFinite(maxUsersRaw) && (maxUsersRaw as number) >= 1 && (maxUsersRaw as number) <= 5_000
      ? Math.trunc(maxUsersRaw as number)
      : 200;

  return {
    userId: userId || undefined,
    portal: portalRaw || undefined,
    maxEvents,
    maxUsers
  };
}

async function resolveTargetUserIds(input: {
  userId?: string;
  portal?: string;
  maxUsers: number;
}) {
  if (input.userId) {
    return [input.userId];
  }

  const [items, connections] = await Promise.all([
    prisma.monitoringItem.findMany({
      where: {
        status: "ACTIVE",
        ...(input.portal ? { portal: input.portal } : {})
      },
      distinct: ["userId"],
      select: {
        userId: true
      },
      take: input.maxUsers
    }),
    prisma.monitoringConnection.findMany({
      where: {
        status: "ACTIVE",
        ...(input.portal ? { portal: input.portal } : {})
      },
      distinct: ["userId"],
      select: {
        userId: true
      },
      take: input.maxUsers
    })
  ]);

  const ids = new Set<string>();
  for (const row of items) {
    ids.add(row.userId);
  }
  for (const row of connections) {
    ids.add(row.userId);
  }

  return Array.from(ids).slice(0, input.maxUsers);
}

async function main() {
  const options = parseCliOptions();
  const startedAt = Date.now();
  const userIds = await resolveTargetUserIds({
    userId: options.userId,
    portal: options.portal,
    maxUsers: options.maxUsers
  });

  if (userIds.length === 0) {
    console.info("[monitoring:run] no active targets.");
    return;
  }

  console.info(
    `[monitoring:run] start users=${userIds.length} portal=${options.portal ?? "all"} maxEvents=${options.maxEvents ?? "default"}`
  );

  let success = 0;
  let failed = 0;
  let totalCreated = 0;
  let totalPolledEvents = 0;

  for (const userId of userIds) {
    try {
      const result = await runMonitoringOrchestrator({
        userId,
        portal: options.portal,
        maxEvents: options.maxEvents
      });

      success += 1;
      totalCreated += result.ingestResult.created + result.itemPollingResult.generatedEvents;
      totalPolledEvents += result.ingestResult.ingested;

      console.info(
        `[monitoring:run] ok user=${userId} providers(api=${result.providerStats.api},email=${result.providerStats.email},session=${result.providerStats.session}) created=${result.ingestResult.created} itemEvents=${result.itemPollingResult.generatedEvents}`
      );
    } catch (error) {
      failed += 1;
      console.error(
        `[monitoring:run] fail user=${userId} message=${error instanceof Error ? error.message : "UNKNOWN_ERROR"}`
      );
    }
  }

  const elapsedMs = Date.now() - startedAt;
  console.info(
    `[monitoring:run] done success=${success} failed=${failed} providerIngested=${totalPolledEvents} created=${totalCreated} elapsedMs=${elapsedMs}`
  );

  if (success === 0 && failed > 0) {
    process.exitCode = 1;
  }
}

main()
  .catch((error) => {
    console.error("[monitoring:run] fatal", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
