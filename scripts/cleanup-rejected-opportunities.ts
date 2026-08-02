import { prisma } from "@/server/infra/database/db";
import { cleanupExpiredRejectedOpportunities } from "@/server/services/analysis-service";
import { cleanupExpiredPrivacyRecords } from "@/server/services/privacy/privacy-service";

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const userIdArg = process.argv.find((argument) => argument.startsWith("--user-id="));
  const userId = userIdArg ? userIdArg.slice("--user-id=".length).trim() : undefined;

  const [result, lgpd] = await Promise.all([
    cleanupExpiredRejectedOpportunities({
      userId: userId || undefined,
      dryRun
    }),
    cleanupExpiredPrivacyRecords({
      dryRun
    })
  ]);

  console.info("[opportunities:cleanup] completed", {
    opportunities: result,
    lgpd
  });
}

main()
  .catch((error) => {
    console.error("[opportunities:cleanup] failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
