import { logger } from "@/server/infra/logging/logger";
import type { AiProviderName, AiMetricsSnapshot } from "./types";

const metricsLogger = logger.child({ scope: "ai-metrics" });

type MetricEntry = {
  provider: AiProviderName;
  tokensIn: number;
  tokensOut: number;
  costCents: number;
  durationMs: number;
  cacheHit: boolean;
  error: boolean;
  timestamp: number;
};

const metrics: MetricEntry[] = [];
const MAX_METRICS = 10_000;

export function recordMetric(entry: MetricEntry): void {
  metrics.push(entry);

  if (metrics.length > MAX_METRICS) {
    metrics.splice(0, metrics.length - MAX_METRICS);
  }

  metricsLogger.debug("AI metric recorded", {
    provider: entry.provider,
    tokensIn: entry.tokensIn,
    tokensOut: entry.tokensOut,
    costCents: entry.costCents,
    durationMs: entry.durationMs,
    cacheHit: entry.cacheHit,
  });
}

export function getMetricsSnapshot(sinceMs?: number): AiMetricsSnapshot {
  const cutoff = sinceMs ?? Date.now() - 24 * 60 * 60 * 1000;
  const recent = metrics.filter((m) => m.timestamp >= cutoff);

  const totalCalls = recent.length;
  const totalTokensIn = recent.reduce((sum, m) => sum + m.tokensIn, 0);
  const totalTokensOut = recent.reduce((sum, m) => sum + m.tokensOut, 0);
  const totalCostCents = recent.reduce((sum, m) => sum + m.costCents, 0);
  const cacheHits = recent.filter((m) => m.cacheHit).length;
  const cacheHitRate = totalCalls > 0 ? cacheHits / totalCalls : 0;
  const avgDurationMs = totalCalls > 0
    ? recent.reduce((sum, m) => sum + m.durationMs, 0) / totalCalls
    : 0;

  const providerBreakdown: Record<string, { calls: number; errors: number; avgDurationMs: number }> = {};

  for (const m of recent) {
    if (!providerBreakdown[m.provider]) {
      providerBreakdown[m.provider] = { calls: 0, errors: 0, avgDurationMs: 0 };
    }
    providerBreakdown[m.provider].calls++;
    if (m.error) providerBreakdown[m.provider].errors++;
  }

  for (const p of Object.values(providerBreakdown)) {
    const providerMetrics = recent.filter((m) => m.provider === Object.keys(providerBreakdown).find(k => providerBreakdown[k] === p));
    p.avgDurationMs = p.calls > 0
      ? recent.filter((m) => m.provider === Object.keys(providerBreakdown).find(k => providerBreakdown[k] === p)).reduce((s, m) => s + m.durationMs, 0) / p.calls
      : 0;
  }

  return {
    totalCalls,
    totalTokensIn,
    totalTokensOut,
    totalCostCents,
    cacheHitRate,
    avgDurationMs,
    providerBreakdown: providerBreakdown as AiMetricsSnapshot["providerBreakdown"],
  };
}

export function getCostByTenant(tenantId: string, sinceMs?: number): number {
  const cutoff = sinceMs ?? Date.now() - 30 * 24 * 60 * 60 * 1000;
  return metrics
    .filter((m) => m.timestamp >= cutoff)
    .reduce((sum, m) => sum + m.costCents, 0);
}
