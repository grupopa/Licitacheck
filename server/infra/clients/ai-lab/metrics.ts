/**
 * ai-lab-metrics.ts
 *
 * Métricas e logging para a integração com o AI Lab.
 * Rastreia chamadas, latência, erros e uso por capacidade.
 */

import { randomUUID } from "node:crypto";

import { logger } from "@/server/infra/logging/logger";

const metricsLogger = logger.child({ scope: "ai-lab-metrics" });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type AiLabOperation = "edital" | "recurso" | "chat" | "search" | "pncp" | "knowledge-stats";

export type AiLabMetricEvent =
  | "call_started"
  | "call_completed"
  | "call_failed"
  | "job_poll_started"
  | "job_poll_completed"
  | "job_poll_timeout"
  | "fallback_triggered";

export interface AiLabMetricEntry {
  operation: AiLabOperation;
  event: AiLabMetricEvent;
  latencyMs?: number;
  error?: string;
  retryable?: boolean;
  metadata?: Record<string, unknown>;
  timestamp: string;
}

// ---------------------------------------------------------------------------
// In-memory metrics (reseta a cada deploy, suficiente para observabilidade básica)
// ---------------------------------------------------------------------------

interface OperationMetrics {
  totalCalls: number;
  successfulCalls: number;
  failedCalls: number;
  totalLatencyMs: number;
  maxLatencyMs: number;
  minLatencyMs: number;
  lastCallAt: string | null;
}

const metrics: Record<AiLabOperation, OperationMetrics> = {
  edital: createEmptyMetrics(),
  recurso: createEmptyMetrics(),
  chat: createEmptyMetrics(),
  search: createEmptyMetrics(),
  pncp: createEmptyMetrics(),
  "knowledge-stats": createEmptyMetrics(),
};

function createEmptyMetrics(): OperationMetrics {
  return {
    totalCalls: 0,
    successfulCalls: 0,
    failedCalls: 0,
    totalLatencyMs: 0,
    maxLatencyMs: 0,
    minLatencyMs: Infinity,
    lastCallAt: null,
  };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Registra um evento de métrica para uma operação do AI Lab.
 */
export function recordAiLabMetric(entry: AiLabMetricEntry): void {
  const { operation, event, latencyMs, error, retryable, metadata } = entry;
  const m = metrics[operation];

  m.lastCallAt = entry.timestamp;

  if (event === "call_started") {
    m.totalCalls += 1;
  } else if (event === "call_completed" && typeof latencyMs === "number") {
    m.successfulCalls += 1;
    m.totalLatencyMs += latencyMs;
    m.maxLatencyMs = Math.max(m.maxLatencyMs, latencyMs);
    m.minLatencyMs = Math.min(m.minLatencyMs, latencyMs);
  } else if (event === "call_failed") {
    m.failedCalls += 1;
  }

  // Log estruturado para observabilidade
  metricsLogger.info("AI Lab metric recorded.", {
    operation,
    event,
    latencyMs,
    error,
    retryable,
    ...metadata,
  });
}

/**
 * Retorna métricas agregadas de uma operação específica.
 */
export function getAiLabMetrics(operation: AiLabOperation): Readonly<OperationMetrics> {
  return { ...metrics[operation] };
}

/**
 * Retorna métricas agregadas de todas as operações.
 */
export function getAllAiLabMetrics(): Record<AiLabOperation, Readonly<OperationMetrics>> {
  return {
    edital: { ...metrics.edital },
    recurso: { ...metrics.recurso },
    chat: { ...metrics.chat },
    search: { ...metrics.search },
    pncp: { ...metrics.pncp },
    "knowledge-stats": { ...metrics["knowledge-stats"] },
  };
}

/**
 * Calcula a latência média de uma operação.
 */
export function getAverageLatency(operation: AiLabOperation): number {
  const m = metrics[operation];
  if (m.successfulCalls === 0) return 0;
  return Math.round(m.totalLatencyMs / m.successfulCalls);
}

/**
 * Calcula a taxa de sucesso de uma operação.
 */
export function getSuccessRate(operation: AiLabOperation): number {
  const m = metrics[operation];
  if (m.totalCalls === 0) return 0;
  return Math.round((m.successfulCalls / m.totalCalls) * 100);
}

/**
 * Helper para medir a latência de uma operação async.
 *
 * @example
 * const result = await measureAiLabLatency("edital", async () => {
 *   return await analyzeEdital(input, apiKey);
 * });
 */
export async function measureAiLabLatency<T>(
  operation: AiLabOperation,
  fn: () => Promise<T>,
  metadata?: Record<string, unknown>,
): Promise<T> {
  const start = Date.now();

  recordAiLabMetric({
    operation,
    event: "call_started",
    timestamp: new Date().toISOString(),
    metadata,
  });

  try {
    const result = await fn();
    const latencyMs = Date.now() - start;

    recordAiLabMetric({
      operation,
      event: "call_completed",
      latencyMs,
      timestamp: new Date().toISOString(),
      metadata,
    });

    return result;
  } catch (error) {
    const latencyMs = Date.now() - start;
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    const isRetryable = error instanceof Error && "retryable" in error && (error as { retryable?: boolean }).retryable === true;

    recordAiLabMetric({
      operation,
      event: "call_failed",
      latencyMs,
      error: errorMessage,
      retryable: isRetryable,
      timestamp: new Date().toISOString(),
      metadata,
    });

    throw error;
  }
}

// ---------------------------------------------------------------------------
// Histórico de métricas (snapshots ao longo do tempo)
// ---------------------------------------------------------------------------

/**
 * Snapshot agregado de todas as operações em um instante.
 */
export type AiLabMetricsSnapshot = Record<AiLabOperation, Readonly<OperationMetrics>>;

/**
 * Entrada de histórico: um snapshot carimbado com id e timestamp.
 */
export interface AiLabMetricsHistoryEntry {
  instanceId: string;
  capturedAt: string;
  metrics: AiLabMetricsSnapshot;
}

/** Número máximo de entradas mantidas no histórico. */
export const AI_LAB_METRICS_HISTORY_LIMIT = 24;

/**
 * Cria uma entrada de histórico a partir de um snapshot de métricas.
 */
export function createHistoryEntry(snapshot: AiLabMetricsSnapshot): AiLabMetricsHistoryEntry {
  return {
    instanceId: randomUUID(),
    capturedAt: new Date().toISOString(),
    metrics: snapshot,
  };
}

/**
 * Normaliza uma lista de entradas (possivelmente vinda de storage não confiável),
 * descartando valores nulos ou malformados (sem instanceId ou sem métricas).
 */
export function normalizeHistoryEntries(entries: unknown[]): AiLabMetricsHistoryEntry[] {
  if (!Array.isArray(entries)) {
    return [];
  }

  return entries.filter((entry): entry is AiLabMetricsHistoryEntry => {
    if (!entry || typeof entry !== "object") {
      return false;
    }
    const candidate = entry as Partial<AiLabMetricsHistoryEntry>;
    return (
      typeof candidate.instanceId === "string" &&
      candidate.instanceId.length > 0 &&
      typeof candidate.metrics === "object" &&
      candidate.metrics !== null
    );
  });
}

/**
 * Anexa um novo snapshot ao histórico, mantendo apenas as entradas mais recentes
 * (até AI_LAB_METRICS_HISTORY_LIMIT).
 */
export function appendHistoryEntry(
  history: AiLabMetricsHistoryEntry[],
  snapshot: AiLabMetricsSnapshot
): AiLabMetricsHistoryEntry[] {
  const next = [...history, createHistoryEntry(snapshot)];
  return next.slice(-AI_LAB_METRICS_HISTORY_LIMIT);
}
