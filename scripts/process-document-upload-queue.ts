import { prisma } from "@/server/infra/database/db";
import { processDocumentIngestionQueue } from "@/server/services/analysis-service";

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
  const maxJobs = parseIntegerArg("--max-jobs=");
  const concurrency = parseIntegerArg("--concurrency=");

  const result = await processDocumentIngestionQueue({
    maxJobs,
    concurrency
  });

  console.info("[document-upload-queue] completed", result);
}

main()
  .catch((error) => {
    console.error("[document-upload-queue] failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
