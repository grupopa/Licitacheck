import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/logging/logger";

const httpLogger = logger.child({
  scope: "provider-http"
});

export async function fetchJson<T>(
  url: string,
  init?: RequestInit & {
    timeoutMs?: number;
    provider?: string;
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

      httpLogger.warn("Official provider request returned a non-success status.", {
        provider: init?.provider,
        url,
        status: response.status,
        body: body.slice(0, 300)
      });

      throw new Error(`HTTP ${response.status}`);
    }

    return (await response.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}
