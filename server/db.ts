import { PrismaClient } from "@prisma/client";

import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/logging/logger";

declare global {
  var prisma: PrismaClient | undefined;
}

function createPrismaClient() {
  const client = new PrismaClient({
    log: serverEnv.NODE_ENV === "development" ? ["error", "warn"] : ["error"]
  });

  client.$on("error", (event) => {
    logger.error("Prisma emitted an error event.", {
      scope: "prisma",
      target: event.target,
      message: event.message
    });
  });

  client.$on("warn", (event) => {
    logger.warn("Prisma emitted a warning event.", {
      scope: "prisma",
      target: event.target,
      message: event.message
    });
  });

  return client;
}

export const prisma = global.prisma || createPrismaClient();

if (serverEnv.NODE_ENV !== "production") {
  global.prisma = prisma;
}
