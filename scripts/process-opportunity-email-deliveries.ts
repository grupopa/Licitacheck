import { prisma } from "@/server/infra/database/db";
import {
  dispatchOpportunityEmailScheduler,
  dispatchOpportunityEmails,
  processOpportunityEmailQueue
} from "@/server/services/radar/radar-opportunity-email-service";

function readArg(name: string) {
  const prefix = `--${name}=`;
  return process.argv.find((argument) => argument.startsWith(prefix))?.slice(prefix.length);
}

async function main() {
  const mode = readArg("mode") ?? "all";
  const userId = readArg("user-id")?.trim() || undefined;
  const maxUsersRaw = Number(readArg("max-users"));
  const maxUsers = Number.isFinite(maxUsersRaw) ? Math.trunc(maxUsersRaw) : undefined;
  const dryRun = process.argv.includes("--dry-run");
  const force = process.argv.includes("--force");
  const queueOnly = process.argv.includes("--queue-only");

  if (queueOnly) {
    const result = await processOpportunityEmailQueue();
    console.info("[opportunity-email] queue completed", result);
    return;
  }

  if (userId && (mode === "immediate" || mode === "daily" || mode === "weekly")) {
    const result = await dispatchOpportunityEmails({
      mode,
      userId,
      maxUsers,
      dryRun,
      force
    });
    console.info("[opportunity-email] user dispatch completed", result);
    return;
  }

  const result = await dispatchOpportunityEmailScheduler({
    mode: mode === "immediate" || mode === "daily" || mode === "weekly" ? mode : "all",
    dryRun,
    maxUsers
  });
  console.info("[opportunity-email] scheduler completed", result);
}

main()
  .catch((error) => {
    console.error("[opportunity-email] failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
