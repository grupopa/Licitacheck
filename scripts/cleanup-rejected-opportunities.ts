import { prisma } from "@/server/db";
import { cleanupExpiredRejectedOpportunities } from "@/server/services/analysis-service";

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const userIdArg = process.argv.find((argument) => argument.startsWith("--user-id="));
  const userId = userIdArg ? userIdArg.slice("--user-id=".length).trim() : undefined;

  const result = await cleanupExpiredRejectedOpportunities({
    userId: userId || undefined,
    dryRun
  });

  console.info("[opportunities:cleanup] completed", result);
}

main()
  .catch((error) => {
    console.error("[opportunities:cleanup] failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
