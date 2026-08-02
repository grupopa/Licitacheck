/**
 * client.ts
 *
 * HTTP client focado para comunicação com o AI Lab.
 * Este módulo só lida com requisições HTTP, sem lógica de negócio.
 *
 * Recursos de resiliência:
 * - Correlation ID propagado em todas as requisições (gerado uma vez por chamada).
 * - Retry com backoff exponencial para falhas retryable (opt-in).
 * - Circuit breaker (memória + persistência) para evitar martelar o serviço fora do ar.
 * - Validação opcional de payload de resposta via schema Zod.
 */

import { randomUUID } from "node:crypto";

import { SecurityThrottleScope } from "@prisma/client";
import type { ZodType } from "zod";

import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { aiLabConfig } from "./config";
import {
  AiLabError,
  AiLabErrorType,
  createAiLabErrorFromHttp,
  createAiLabErrorFromException,
} from "./errors";

const clientLogger = logger.child({ scope: "ai-lab-client" });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface AiLabJobResponse {
  jobId: string;
  status: "queued" | "active" | "completed" | "failed" | "delayed" | "waiting";
  progress?: { stage?: string; percent?: number; message?: string };
  result?: Record<string, unknown>;
  error?: string;
  createdAt?: number;
}

export interface AiLabRetryPolicy {
  enabled: boolean;
  attempts: number;
  initialDelayMs?: number;
  maxDelayMs?: number;
}

// ---------------------------------------------------------------------------
// Circuit Breaker
// ---------------------------------------------------------------------------

const BREAKER_SCOPE = SecurityThrottleScope.REGISTER_IP;
const BREAKER_KEY = "ai-lab:circuit-breaker";
const BREAKER_FAILURE_THRESHOLD = 3;
const BREAKER_BLOCK_DURATION_MS = 30_000;

// Estado em memória (por processo). Complementa a persistência: a memória
// reage instantaneamente dentro do mesmo runtime, a persistência cobre cold
// starts e múltiplas instâncias.
let breakerMemFailures = 0;
let breakerMemBlockedUntil: number | null = null;

function breakerOpenError(): AiLabError {
  return new AiLabError(
    AiLabErrorType.SERVICE_UNAVAILABLE,
    "AI Lab circuit breaker is open.",
    true
  );
}

/**
 * Verifica se o circuito está aberto (memória primeiro, depois persistência).
 * Retorna true quando a requisição deve ser bloqueada antes do fetch.
 */
async function isCircuitOpen(): Promise<boolean> {
  const now = Date.now();

  if (breakerMemBlockedUntil && breakerMemBlockedUntil > now) {
    return true;
  }

  try {
    const record = await prisma.securityThrottle.findUnique({
      where: { scope_key: { scope: BREAKER_SCOPE, key: BREAKER_KEY } },
      select: { failures: true, blockedUntil: true },
    });

    if (record?.blockedUntil && record.blockedUntil.getTime() > now) {
      // Sincroniza memória para curto-circuitar próximas chamadas.
      breakerMemBlockedUntil = record.blockedUntil.getTime();
      breakerMemFailures = record.failures;
      return true;
    }
  } catch (error) {
    // Persistência indisponível não pode derrubar a requisição: cai para
    // o estado em memória.
    clientLogger.warn("Circuit breaker state unavailable (read).", { error });
  }

  return false;
}

/**
 * Registra uma falha retryable e abre o circuito ao atingir o threshold.
 */
async function recordBreakerFailure(): Promise<void> {
  breakerMemFailures += 1;
  const now = Date.now();

  let blockedUntil: Date | null = null;
  if (breakerMemFailures >= BREAKER_FAILURE_THRESHOLD) {
    blockedUntil = new Date(now + BREAKER_BLOCK_DURATION_MS);
    breakerMemBlockedUntil = blockedUntil.getTime();
  }

  try {
    await prisma.securityThrottle.upsert({
      where: { scope_key: { scope: BREAKER_SCOPE, key: BREAKER_KEY } },
      update: {
        failures: breakerMemFailures,
        blockedUntil,
        lastAttemptAt: new Date(now),
      },
      create: {
        scope: BREAKER_SCOPE,
        key: BREAKER_KEY,
        failures: breakerMemFailures,
        blockedUntil,
        lastAttemptAt: new Date(now),
      },
    });
  } catch (error) {
    clientLogger.warn("Circuit breaker state unavailable (write).", { error });
  }
}

/**
 * Reseta o circuito após uma chamada bem-sucedida.
 */
function recordBreakerSuccess(): void {
  if (breakerMemFailures === 0 && breakerMemBlockedUntil === null) {
    return;
  }
  breakerMemFailures = 0;
  breakerMemBlockedUntil = null;
}

// ---------------------------------------------------------------------------
// Core HTTP Request
// ---------------------------------------------------------------------------

export async function aiLabRequest<T>(input: {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  body?: unknown;
  apiKey: string;
  timeoutMs?: number;
  /** Reusa um correlation id existente (propagação ponta a ponta). */
  correlationId?: string;
  /** Política de retry. Desabilitada por padrão. */
  retry?: AiLabRetryPolicy;
  /** Schema Zod opcional para validar o payload de resposta. */
  schema?: ZodType<T>;
}): Promise<T> {
  const url = `${aiLabConfig.baseUrl()}${input.path}`;
  const timeoutMs = input.timeoutMs ?? 10_000; // 10s para radar (era 30s)
  const correlationId = input.correlationId ?? randomUUID();

  const retryEnabled = input.retry?.enabled ?? false;
  const maxAttempts = retryEnabled ? Math.max(1, input.retry?.attempts ?? 1) : 1;
  const initialDelayMs = input.retry?.initialDelayMs ?? 250;
  const maxDelayMs = input.retry?.maxDelayMs ?? 2_000;

  // Bloqueia cedo se o circuito estiver aberto.
  if (await isCircuitOpen()) {
    throw breakerOpenError();
  }

  let lastError: AiLabError | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: input.method,
        headers: {
          ...aiLabConfig.defaultHeaders(input.apiKey),
          "X-Correlation-Id": correlationId,
        },
        body: input.body ? JSON.stringify(input.body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => "Unknown error");
        throw createAiLabErrorFromHttp(
          response.status,
          `AI Lab request failed: ${response.status} ${response.statusText} - ${errorText}`
        );
      }

      const json = (await response.json()) as T;

      if (input.schema) {
        const parsed = input.schema.safeParse(json);
        if (!parsed.success) {
          throw new AiLabError(
            AiLabErrorType.INVALID_RESPONSE,
            `AI Lab response failed schema validation: ${parsed.error.message}`,
            false
          );
        }
        recordBreakerSuccess();
        return parsed.data;
      }

      recordBreakerSuccess();
      return json;
    } catch (error) {
      const aiLabError =
        error instanceof AiLabError
          ? error
          : createAiLabErrorFromException(error, `AI Lab request to ${input.path} failed`);

      lastError = aiLabError;

      // Erros não retryable abortam imediatamente, sem alimentar o breaker.
      if (!aiLabError.retryable) {
        throw aiLabError;
      }

      const hasAttemptsLeft = attempt < maxAttempts;
      if (hasAttemptsLeft) {
        clientLogger.warn("Retrying AI Lab request.", {
          path: input.path,
          attempt,
          maxAttempts,
          correlationId,
          type: aiLabError.type,
        });
        const delay = Math.min(initialDelayMs * 2 ** (attempt - 1), maxDelayMs);
        await sleep(delay);
        continue;
      }

      // Esgotou as tentativas em falha retryable: alimenta o circuit breaker.
      await recordBreakerFailure();
      throw aiLabError;
    }
  }

  // Inalcançável, mas mantém o type-checker satisfeito.
  throw lastError ?? new AiLabError(AiLabErrorType.UNKNOWN, "AI Lab request failed", false);
}

// ---------------------------------------------------------------------------
// File Upload
// ---------------------------------------------------------------------------

export async function aiLabUpload<T>(input: {
  path: string;
  files: Array<{ buffer: Buffer; filename: string; mimeType?: string | null }>;
  fileFieldName?: string;
  alsoAppendLegacyFilesField?: boolean;
  body?: Record<string, unknown>;
  apiKey: string;
  timeoutMs?: number;
  correlationId?: string;
}): Promise<T> {
  const url = `${aiLabConfig.baseUrl()}${input.path}`;
  const timeoutMs = input.timeoutMs ?? aiLabConfig.analysisTimeoutMs();
  const correlationId = input.correlationId ?? randomUUID();

  try {
    const formData = new FormData();
    const fileFieldName = input.fileFieldName ?? "files";

    // Adiciona arquivos
    for (const file of input.files) {
      const blob = new Blob([new Uint8Array(file.buffer)], {
        type: file.mimeType ?? "application/octet-stream",
      });
      formData.append(fileFieldName, blob, file.filename);
      if (input.alsoAppendLegacyFilesField && fileFieldName !== "files") {
        formData.append("files", blob, file.filename);
      }
    }

    // Adiciona campos extras
    if (input.body) {
      for (const [key, value] of Object.entries(input.body)) {
        if (value !== undefined && value !== null) {
          formData.append(key, typeof value === "string" ? value : JSON.stringify(value));
        }
      }
    }

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "X-API-Key": input.apiKey,
        "X-Correlation-Id": correlationId,
      },
      body: formData,
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "Unknown error");
      throw createAiLabErrorFromHttp(
        response.status,
        `AI Lab upload failed: ${response.status} ${response.statusText} - ${errorText}`
      );
    }

    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof AiLabError) {
      throw error;
    }
    throw createAiLabErrorFromException(error, `AI Lab upload to ${input.path} failed`);
  }
}

// ---------------------------------------------------------------------------
// Job Polling
// ---------------------------------------------------------------------------

export async function aiLabPollJob<T>(input: {
  jobId: string;
  endpoint: string;
  apiKey: string;
  maxWaitMs?: number;
  onProgress?: (progress: AiLabJobResponse["progress"]) => void;
}): Promise<T | null> {
  const startTime = Date.now();
  const maxWaitMs = input.maxWaitMs ?? aiLabConfig.jobMaxWaitMs;
  let currentDelayMs = 1_000;
  const maxDelayMs = 5_000;

  while (Date.now() - startTime < maxWaitMs) {
    try {
      const response = await fetch(
        `${aiLabConfig.baseUrl()}${input.endpoint}/${input.jobId}`,
        {
          headers: { "X-API-Key": input.apiKey },
          signal: AbortSignal.timeout(10_000),
        }
      );

      if (!response.ok) {
        clientLogger.warn("Erro ao consultar status do job.", {
          jobId: input.jobId,
          status: response.status,
        });
        await sleep(currentDelayMs);
        currentDelayMs = Math.min(currentDelayMs * 2, maxDelayMs);
        continue;
      }

      const data = (await response.json()) as AiLabJobResponse;

      if (data.progress && input.onProgress) {
        input.onProgress(data.progress);
      }

      if (data.status === "completed" && data.result) {
        clientLogger.info("Job do AI Lab concluído.", {
          jobId: input.jobId,
          elapsed: Date.now() - startTime,
        });
        return data.result as T;
      }

      if (data.status === "failed") {
        clientLogger.warn("Job do AI Lab falhou.", {
          jobId: input.jobId,
          error: data.error,
        });
        return null;
      }

      // Job ainda processando
      await sleep(currentDelayMs);
      currentDelayMs = Math.min(currentDelayMs * 2, maxDelayMs);
    } catch (error) {
      clientLogger.warn("Erro ao pollar job do AI Lab.", {
        jobId: input.jobId,
        error,
      });
      await sleep(currentDelayMs);
      currentDelayMs = Math.min(currentDelayMs * 2, maxDelayMs);
    }
  }

  clientLogger.warn("Timeout ao esperar job do AI Lab.", {
    jobId: input.jobId,
    maxWaitMs,
  });
  return null;
}

// ---------------------------------------------------------------------------
// Health Check
// ---------------------------------------------------------------------------

export async function aiLabHealthCheck(apiKey: string): Promise<boolean> {
  try {
    const response = await fetch(`${aiLabConfig.baseUrl()}/api/health`, {
      headers: { "X-API-Key": apiKey },
      signal: AbortSignal.timeout(5_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
