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
  }
): Promise<T> {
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

      if (shouldLog) {
        httpLogger.warn("Official provider request returned a non-success status.", {
          provider: init?.provider,
          url,
          status: response.status,
          body: body.slice(0, 300),
          retryAfterMs
        });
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
  } finally {
    clearTimeout(timeout);
  }
}
