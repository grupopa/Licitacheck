import { prisma } from "@/server/infra/database/db";
import { dispatchOpportunityBidAutomation } from "@/server/services/opportunity/opportunity-bid-automation-service";

function parseIntegerArg(prefix: string) {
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

  const userId = userIdArg ? userIdArg.slice("--user-id=".length).trim() : undefined;
  const maxProfiles = parseIntegerArg("--max-profiles=");

  const result = await dispatchOpportunityBidAutomation({
    userId: userId || undefined,
    maxProfiles,
    force,
    dryRun
  });

  console.info("[bidding:automation] completed", result);
}

main()
  .catch((error) => {
    console.error("[bidding:automation] failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
