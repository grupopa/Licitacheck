import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { processPricingJobQueue } from "@/server/services/pricing/pricing-engine";

function readNumberArg(name: string) {
  const prefix = `--${name}=`;
  const raw = process.argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

async function main() {
  const maxJobs = readNumberArg("max-jobs");
  const result = await processPricingJobQueue({
    maxJobs
  });

  logger.info("Pricing worker sweep completed.", {
    ...result
  });
}

main()
  .catch((error) => {
    logger.error("Pricing worker sweep failed.", {
      error
    });
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
