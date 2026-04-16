import { getEmailIntegrationStatus } from "@/server/config/integrations";
import { dispatchWeeklyOpportunityDigests } from "@/server/services/radar/radar-opportunity-digest-service";
import { prisma } from "@/server/db";

async function main() {
  const force = process.argv.includes("--force");
  const dryRun = process.argv.includes("--dry-run");
  const userIdArg = process.argv.find((argument) => argument.startsWith("--user-id="));
  const maxUsersArg = process.argv.find((argument) => argument.startsWith("--max-users="));

  const userId = userIdArg ? userIdArg.slice("--user-id=".length).trim() : undefined;
  const maxUsersRaw = maxUsersArg ? Number(maxUsersArg.slice("--max-users=".length)) : undefined;
  const maxUsers = Number.isFinite(maxUsersRaw) ? Math.trunc(maxUsersRaw as number) : undefined;
  const email = getEmailIntegrationStatus();

  if (!dryRun && !email.configured) {
    throw new Error(
      email.reason ?? "Entrega de e-mail nao configurada para envio do digest semanal."
    );
  }

  const result = await dispatchWeeklyOpportunityDigests({
    userId: userId || undefined,
    force,
    dryRun,
    maxUsers
  });

  console.info("[radar:digest] completed", result);
}

main().catch((error) => {
  console.error("[radar:digest] failed", error);
  process.exitCode = 1;
}).finally(async () => {
  await prisma.$disconnect();
});
