import { Prisma } from "@prisma/client";

import { prisma } from "@/server/infra/database/db";

const mentionWhere = {
  isHighPriority: true,
  OR: [
    {
      AND: [
        { matchedClientCnpj: { not: null } },
        { matchedClientCnpj: { not: "" } },
      ],
    },
    {
      AND: [
        { matchedClientName: { not: null } },
        { matchedClientName: { not: "" } },
      ],
    },
  ],
} satisfies Prisma.MonitoredMessageWhereInput;

function getArg(prefix: string) {
  const arg = process.argv.find((item) => item.startsWith(prefix));
  return arg ? arg.slice(prefix.length).trim() : undefined;
}

async function main() {
  const apply = process.argv.includes("--apply");
  const userId = getArg("--user-id=");

  const userWhere: Prisma.MonitoredMessageWhereInput = userId ? { userId } : {};
  const removableWhere: Prisma.MonitoredMessageWhereInput = {
    AND: [
      userWhere,
      { NOT: mentionWhere },
    ],
  };
  const mentionScopedWhere: Prisma.MonitoredMessageWhereInput = {
    AND: [
      userWhere,
      mentionWhere,
    ],
  };

  const [total, mentionCount, removableCount] = await Promise.all([
    prisma.monitoredMessage.count({ where: userWhere }),
    prisma.monitoredMessage.count({ where: mentionScopedWhere }),
    prisma.monitoredMessage.count({ where: removableWhere }),
  ]);

  const summary = {
    mode: apply ? "apply" : "dry-run",
    userId: userId || "all",
    total,
    mentionCount,
    removableCount,
  };

  if (!apply) {
    console.info("[monitored-messages:cleanup] dry-run", summary);
    console.info("[monitored-messages:cleanup] re-run with --apply to delete removable messages");
    return;
  }

  const deleted = await prisma.monitoredMessage.deleteMany({ where: removableWhere });
  console.info("[monitored-messages:cleanup] completed", {
    ...summary,
    deleted: deleted.count,
  });
}

main()
  .catch((error) => {
    console.error("[monitored-messages:cleanup] failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
