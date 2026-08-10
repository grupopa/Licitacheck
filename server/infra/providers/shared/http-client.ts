import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/infra/logging/logger";

const httpLogger = logger.child({
  scope: "provider-http"
});

export class HttpProviderError extends Error {
  readonly provider?: string;
  readonly status: number;
  readonly url: string;
  readonly responseBodySnippet: string;
  readonly retryAfterMs: number | null;

  constructor(input: {
    message: string;
    provider?: string;
    status: number;
    url: string;
    responseBodySnippet?: string;
    retryAfterMs?: number | null;
  }) {
    super(input.message);
    this.name = "HttpProviderError";
    this.provider = input.provider;
    this.status = input.status;
    this.url = input.url;
    this.responseBodySnippet = input.responseBodySnippet ?? "";
    this.retryAfterMs = input.retryAfterMs ?? null;
  }
}

export function isHttpProviderError(error: unknown): error is HttpProviderError {
  return error instanceof HttpProviderError;
}

function parseRetryAfterMs(value: string | null): number | null {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) {
    return null;
  }

  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.round(seconds * 1000);
  }

  const retryAt = Date.parse(trimmed);
  if (Number.isNaN(retryAt)) {
    return null;
  }

  return Math.max(0, retryAt - Date.now());
}

export async function fetchJson<T>(
  url: string,
  init?: RequestInit & {
    timeoutMs?: number;
    provider?: string;
    silentStatusCodes?: number[];
    retryAttempts?: number;
    retryBackoffMs?: number;
    retryBackoffMaxMs?: number;
  }
): Promise<T> {
  const retryAttempts = init?.retryAttempts ?? 3;
  const retryBackoffMs = init?.retryBackoffMs ?? 1_000;
  const retryBackoffMaxMs = init?.retryBackoffMaxMs ?? 10_000;

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= retryAttempts; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      controller.abort();
    }, init?.timeoutMs ?? serverEnv.PROCUREMENT_HTTP_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        ...init,
        cache: "no-store",
        signal: controller.signal
      });

      if (!response.ok) {
        const body = await response.text().catch(() => "");
        const retryAfterMs = parseRetryAfterMs(response.headers.get("retry-after"));
        const shouldLog = !(init?.silentStatusCodes ?? []).includes(response.status);

        // Retry on 429 (rate limit) or 5xx errors
        const isRetryableStatus = response.status === 429 || (response.status >= 500 && response.status < 600);

        if (shouldLog) {
          httpLogger.warn("Official provider request returned a non-success status.", {
            provider: init?.provider,
            url,
            status: response.status,
            body: body.slice(0, 300),
            retryAfterMs
          });
        }

        // Retry on rate limit or server errors
        if (isRetryableStatus && attempt < retryAttempts) {
          const backoffMs = Math.min(
            retryBackoffMs * Math.pow(2, attempt) + Math.random() * 1000,
            retryBackoffMaxMs
          );
          httpLogger.info("Retrying request after backoff.", {
            provider: init?.provider,
            url,
            status: response.status,
            attempt: attempt + 1,
            backoffMs
          });
          await new Promise(resolve => setTimeout(resolve, backoffMs));
          continue;
        }

        throw new HttpProviderError({
          message: `HTTP ${response.status}`,
          provider: init?.provider,
          status: response.status,
          url,
          responseBodySnippet: body.slice(0, 300),
          retryAfterMs
        });
      }

      const text = await response.text();
      if (!text || !text.trim()) {
        return ([] as unknown as T);
      }
      return JSON.parse(text) as T;
    } catch (error: unknown) {
      lastError = error instanceof Error ? error : new Error(String(error));

      // Retry on network errors
      if (attempt < retryAttempts) {
        const backoffMs = Math.min(
          retryBackoffMs * Math.pow(2, attempt) + Math.random() * 1000,
          retryBackoffMaxMs
        );
        httpLogger.info("Retrying request after error.", {
          provider: init?.provider,
          url,
          attempt: attempt + 1,
          backoffMs,
          error: error instanceof Error ? error.message : String(error)
        });
        await new Promise(resolve => setTimeout(resolve, backoffMs));
        continue;
      }

      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  throw lastError ?? new Error("fetchJson failed after retries");
}
