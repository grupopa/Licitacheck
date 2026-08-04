/**
 * Licitar Digital Client — HTTP Client
 *
 * Centralized HTTP client with:
 * - Automatic Bearer token injection
 * - Retry with exponential backoff
 * - Token refresh on 401
 * - Rate limiting
 * - Timeout handling
 */

import { logger } from "@/server/infra/logging/logger";
import { getLdConfig } from "./config";
import { getAccessToken, clearTokenCache } from "./auth";

const log = logger.child({ scope: "licitar-digital-client" });

// ---------------------------------------------------------------------------
// Error types
// ---------------------------------------------------------------------------

export class LdApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly url: string,
    public readonly responseBody: string
  ) {
    super(message);
    this.name = "LdApiError";
  }
}

// ---------------------------------------------------------------------------
// Request helpers
// ---------------------------------------------------------------------------

interface LdRequestOptions {
  method: "GET" | "POST";
  path: string;
  body?: unknown;
  /** Skip auth header (for public endpoints). */
  skipAuth?: boolean;
  /** Custom timeout override. */
  timeoutMs?: number;
  /** Custom API base URL override. */
  apiBaseUrl?: string;
}

let lastRequestTime = 0;

async function rateLimit(): Promise<void> {
  const config = getLdConfig();
  const now = Date.now();
  const elapsed = now - lastRequestTime;
  if (elapsed < config.rateLimitMs) {
    await new Promise((r) =>
      setTimeout(r, config.rateLimitMs - elapsed)
    );
  }
  lastRequestTime = Date.now();
}

/**
 * Make an authenticated request to the Licitar Digital API.
 *
 * Automatically injects Bearer token, handles retries on transient
 * failures, and refreshes the token on 401 responses.
 */
export async function ldRequest<T>(options: LdRequestOptions): Promise<T> {
  const config = getLdConfig();
  const apiBaseUrl = options.apiBaseUrl ?? config.apiBaseUrl;
  const url = `${apiBaseUrl}${options.path}`;
  const maxRetries = config.maxRetries;

  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    await rateLimit();

    const headers: Record<string, string> = {
      Accept: "application/json, text/plain, */*",
      "Content-Type": "application/json",
      Origin: config.frontendUrl,
      Referer: `${config.frontendUrl}/`,
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36",
    };

    if (!options.skipAuth) {
      const token = await getAccessToken();
      headers["Authorization"] = `Bearer ${token}`;
    }

    try {
      const response = await fetch(url, {
        method: options.method,
        headers,
        body: options.body ? JSON.stringify(options.body) : undefined,
        signal: AbortSignal.timeout(options.timeoutMs ?? config.timeoutMs),
      });

      // Handle 401 — token expired, clear cache and retry
      if (response.status === 401 && !options.skipAuth) {
        log.warn("Received 401, clearing token cache and retrying", {
          url,
          attempt,
        });
        clearTokenCache();
        continue;
      }

      if (!response.ok) {
        const body = await response.text().catch(() => "");
        const error = new LdApiError(
          `HTTP ${response.status} for ${options.path}`,
          response.status,
          url,
          body.slice(0, 300)
        );

        // Don't retry client errors (4xx except 401/429)
        if (
          response.status >= 400 &&
          response.status < 500 &&
          response.status !== 429
        ) {
          throw error;
        }

        // Retry on 429 (rate limit) or 5xx
        lastError = error;

        const retryAfter = response.headers.get("retry-after");
        const retryMs = retryAfter
          ? Math.max(Number(retryAfter) * 1000, 1000)
          : Math.min(1000 * 2 ** (attempt - 1), 10_000);

        log.warn("Retrying after error", {
          status: response.status,
          attempt,
          retryMs,
          url,
        });
        await new Promise((r) => setTimeout(r, retryMs));
        continue;
      }

      const text = await response.text();
      if (!text || !text.trim()) {
        return [] as unknown as T;
      }
      return JSON.parse(text) as T;
    } catch (error) {
      if (error instanceof LdApiError) {
        throw error;
      }

      lastError = error instanceof Error ? error : new Error(String(error));

      // Don't retry abort/timeout on last attempt
      if (attempt === maxRetries) break;

      const retryMs = Math.min(1000 * 2 ** (attempt - 1), 10_000);
      log.warn("Retrying after network error", {
        error: String(error),
        attempt,
        retryMs,
      });
      await new Promise((r) => setTimeout(r, retryMs));
    }
  }

  throw lastError ?? new Error("Request failed after all retries");
}

/**
 * Make a request to the PriceBase API (different base URL, no auth).
 */
export async function ldPriceBaseRequest<T>(
  path: string
): Promise<T> {
  const config = getLdConfig();
  return ldRequest<T>({
    method: "GET",
    path,
    skipAuth: true,
    apiBaseUrl: config.priceBaseApiUrl,
  });
}
