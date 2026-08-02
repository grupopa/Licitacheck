import { prisma } from "@/server/infra/database/db";
import { verificarVencimentoCertidoes } from "@/server/services/certidoes/certidoes-engine";

async function main() {
  const result = await verificarVencimentoCertidoes();
  console.info("[certidoes:expirations] completed", result);
}

main()
  .catch((error) => {
    console.error("[certidoes:expirations] failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
