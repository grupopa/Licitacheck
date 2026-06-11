/**
 * client.ts
 *
 * HTTP client focado para comunicação com o AI Lab.
 * Este módulo só lida com requisições HTTP, sem lógica de negócio.
 */

import { logger } from "@/server/logging/logger";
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

// ---------------------------------------------------------------------------
// Core HTTP Request
// ---------------------------------------------------------------------------

export async function aiLabRequest<T>(input: {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  body?: unknown;
  apiKey: string;
  timeoutMs?: number;
}): Promise<T> {
  const url = `${aiLabConfig.baseUrl()}${input.path}`;
  const timeoutMs = input.timeoutMs ?? 30_000;

  try {
    const response = await fetch(url, {
      method: input.method,
      headers: aiLabConfig.defaultHeaders(input.apiKey),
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

    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof AiLabError) {
      throw error;
    }
    throw createAiLabErrorFromException(error, `AI Lab request to ${input.path} failed`);
  }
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
}): Promise<T> {
  const url = `${aiLabConfig.baseUrl()}${input.path}`;
  const timeoutMs = input.timeoutMs ?? aiLabConfig.analysisTimeoutMs();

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
