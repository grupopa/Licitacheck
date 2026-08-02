import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const logger = {
    child: vi.fn(),
    warn: vi.fn()
  };
  logger.child.mockReturnValue(logger);

  return {
    logger
  };
});

vi.mock("@/server/infra/logging/logger", () => ({
  logger: mocks.logger
}));

vi.mock("@/server/config/env", () => ({
  serverEnv: {
    PROCUREMENT_HTTP_TIMEOUT_MS: 2_000
  }
}));

describe("fetchJson", () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.logger.child.mockReturnValue(mocks.logger);
    mocks.logger.warn.mockReset();
    vi.unstubAllGlobals();
  });

  it("throws HttpProviderError with retry-after metadata on 429", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("Too Many Requests", {
          status: 429,
          headers: {
            "retry-after": "2"
          }
        })
      )
    );

    const { fetchJson, isHttpProviderError } = await import(
      "@/server/infra/providers/shared/http-client"
    );

    const result = fetchJson("https://pncp.gov.br/api/test", {
      provider: "pncp-radar"
    });

    await expect(result).rejects.toSatisfy((error: unknown) => {
      expect(isHttpProviderError(error)).toBe(true);
      expect(error).toMatchObject({
        status: 429,
        provider: "pncp-radar"
      });
      expect((error as { retryAfterMs?: number }).retryAfterMs).toBe(2000);
      return true;
    });

    expect(mocks.logger.warn).toHaveBeenCalledWith(
      "Official provider request returned a non-success status.",
      expect.objectContaining({
        provider: "pncp-radar",
        status: 429,
        retryAfterMs: 2000
      })
    );
  });

  it("skips warning logs for explicitly silenced provider statuses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("Forbidden", {
          status: 403
        })
      )
    );

    const { fetchJson, isHttpProviderError } = await import(
      "@/server/infra/providers/shared/http-client"
    );

    const result = fetchJson("https://brasilapi.com.br/api/cnpj/v1/27044495000107", {
      provider: "brasilapi-cnpj",
      silentStatusCodes: [403]
    });

    await expect(result).rejects.toSatisfy((error: unknown) => {
      expect(isHttpProviderError(error)).toBe(true);
      expect(error).toMatchObject({
        status: 403,
        provider: "brasilapi-cnpj"
      });
      return true;
    });

    expect(mocks.logger.warn).not.toHaveBeenCalled();
  });
});
