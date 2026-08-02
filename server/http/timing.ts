import { logger } from "@/server/infra/logging/logger";

export function logSlowApiRoute(route: string, startedAt: number, context?: Record<string, unknown>) {
  const durationMs = Date.now() - startedAt;

  if (
    (process.env.NODE_ENV === "development" && durationMs > 500) ||
    durationMs > 1500
  ) {
    logger.warn("Slow API route.", {
      route,
      durationMs,
      ...context
    });
  }

  return durationMs;
}

export function createRouteTimer() {
  const startedAt = Date.now();
  let lastMarkAt = startedAt;
  const steps: Record<string, number> = {};

  return {
    startedAt,
    mark(step: string) {
      const now = Date.now();
      steps[step] = now - lastMarkAt;
      lastMarkAt = now;
    },
    snapshot() {
      return {
        totalMs: Date.now() - startedAt,
        steps: {
          ...steps
        }
      };
    }
  };
}
