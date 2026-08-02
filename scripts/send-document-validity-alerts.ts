import { type PlanKey } from "@prisma/client";

import { prisma } from "@/server/infra/database/db";
import { dispatchDailyDocumentValidityAlerts } from "@/server/services/compliance/document-validity-alert-service";

const supportedPlanKeys: PlanKey[] = ["FREE_TRIAL", "STARTER", "PRO", "ENTERPRISE"];

function parsePlanKeyFromArg(value: string | undefined): PlanKey | undefined {
  if (!value) {
    return undefined;
  }

  const normalized = value.trim().toUpperCase();
  if (!normalized) {
    return undefined;
  }

  return supportedPlanKeys.find((planKey) => planKey === normalized);
}

function parseIntegerArg(prefix: string): number | undefined {
  const argument = process.argv.find((item) => item.startsWith(prefix));
  if (!argument) {
    return undefined;
  }

  const rawValue = Number(argument.slice(prefix.length));
  if (!Number.isFinite(rawValue)) {
    return undefined;
  }

  return Math.trunc(rawValue);
}

async function main() {
  const force = process.argv.includes("--force");
  const dryRun = process.argv.includes("--dry-run");
  const userIdArg = process.argv.find((argument) => argument.startsWith("--user-id="));
  const planKeyArg = process.argv.find((argument) => argument.startsWith("--plan-key="));

  const userId = userIdArg ? userIdArg.slice("--user-id=".length).trim() : undefined;
  const planKey = parsePlanKeyFromArg(
    planKeyArg ? planKeyArg.slice("--plan-key=".length).trim() : undefined
  );
  const maxUsers = parseIntegerArg("--max-users=");
  const windowDays = parseIntegerArg("--window-days=");

  const result = await dispatchDailyDocumentValidityAlerts({
    userId: userId || undefined,
    force,
    dryRun,
    maxUsers,
    windowDays,
    planKey
  });

  console.info("[document-validity:alerts] completed", result);
}

main()
  .catch((error) => {
    console.error("[document-validity:alerts] failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
