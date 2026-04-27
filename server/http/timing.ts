import { logger } from "@/server/logging/logger";

export function logSlowApiRoute(route: string, startedAt: number, context?: Record<string, unknown>) {
  const durationMs = Date.now() - startedAt;

  if (process.env.NODE_ENV === "development" && durationMs > 500) {
    logger.warn("Slow API route.", {
      route,
      durationMs,
      ...context
    });
  }

  return durationMs;
}
