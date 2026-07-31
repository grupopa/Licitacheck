import { PrismaClient } from "@prisma/client";

import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/infra/logging/logger";

declare global {
  var prisma: PrismaClient | undefined;
}

function normalizePrismaEngineForDatasource() {
  const datasourceUrl = process.env.DATABASE_URL?.trim() ?? "";
  const configuredEngineType = process.env.PRISMA_CLIENT_ENGINE_TYPE?.trim().toLowerCase();
  const usesPrismaProxyProtocol =
    datasourceUrl.startsWith("prisma://") || datasourceUrl.startsWith("prisma+postgres://");
  const shouldForceLibraryEngine = datasourceUrl.length > 0 && !usesPrismaProxyProtocol;

  if (shouldForceLibraryEngine && configuredEngineType !== "library") {
    process.env.PRISMA_CLIENT_ENGINE_TYPE = "library";

    logger.warn("Forcing Prisma engine type to library for non-proxy datasource URL.", {
      scope: "prisma",
      from: configuredEngineType ?? "auto",
      to: "library"
    });
  }
}

function createPrismaClient() {
  normalizePrismaEngineForDatasource();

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
