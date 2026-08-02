import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const mocks = vi.hoisted(() => {
  const logger = {
    child: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  };
  const securityThrottle = {
    findUnique: vi.fn(),
    upsert: vi.fn(),
  };

  logger.child.mockReturnValue(logger);

  return {
    logger,
    randomUUID: vi.fn(() => "corr-123"),
    securityThrottle,
  };
});

vi.mock("@/server/infra/logging/logger", () => ({
  logger: mocks.logger,
}));

vi.mock("@/server/config/env", () => ({
  serverEnv: {
    AI_LAB_BASE_URL: "https://ai-lab.example.test",
  },
}));

vi.mock("@/server/infra/database/db", () => ({
  prisma: {
    securityThrottle: mocks.securityThrottle,
  },
}));

vi.mock("node:crypto", () => ({
  randomUUID: mocks.randomUUID,
}));

describe("aiLabRequest", () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.logger.child.mockReturnValue(mocks.logger);
    mocks.logger.warn.mockReset();
    mocks.logger.error.mockReset();
    mocks.logger.info.mockReset();
    mocks.randomUUID.mockClear();
    mocks.securityThrottle.findUnique.mockReset();
    mocks.securityThrottle.upsert.mockReset();
    mocks.securityThrottle.findUnique.mockResolvedValue(null);
    mocks.securityThrottle.upsert.mockResolvedValue({});
    vi.unstubAllGlobals();
  });

  it("retries retryable GET requests and injects a correlation id", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response("Service Unavailable", {
          status: 503,
          statusText: "Service Unavailable",
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: {
            "content-type": "application/json",
          },
        }),
      );

    vi.stubGlobal("fetch", fetchMock);

    const { aiLabRequest } =
      await import("@/server/infra/clients/ai-lab/client");

    await expect(
      aiLabRequest<{
        ok: boolean;
      }>({
        method: "GET",
        path: "/api/test",
        apiKey: "secret-key",
        retry: {
          enabled: true,
          attempts: 3,
          initialDelayMs: 0,
          maxDelayMs: 0,
        },
      }),
    ).resolves.toEqual({ ok: true });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(mocks.randomUUID).toHaveBeenCalledTimes(1);

    const firstCall = fetchMock.mock.calls[0];
    expect(firstCall?.[0]).toBe("https://ai-lab.example.test/api/test");
    expect(firstCall?.[1]).toMatchObject({
      method: "GET",
      headers: expect.objectContaining({
        "X-API-Key": "secret-key",
        "X-Correlation-Id": "corr-123",
        "Content-Type": "application/json",
      }),
    });
  });

  it("does not retry POST requests unless explicitly enabled", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("Service Unavailable", {
        status: 503,
        statusText: "Service Unavailable",
      }),
    );

    vi.stubGlobal("fetch", fetchMock);

    const { aiLabRequest } =
      await import("@/server/infra/clients/ai-lab/client");

    await expect(
      aiLabRequest({
        method: "POST",
        path: "/api/v1/analyze-pncp",
        apiKey: "secret-key",
        body: { foo: "bar" },
      }),
    ).rejects.toMatchObject({
      type: "SERVICE_UNAVAILABLE",
      retryable: true,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid JSON payloads when a schema is provided", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: "nope" }), {
        status: 200,
        headers: {
          "content-type": "application/json",
        },
      }),
    );

    vi.stubGlobal("fetch", fetchMock);

    const { aiLabRequest } =
      await import("@/server/infra/clients/ai-lab/client");

    await expect(
      aiLabRequest({
        method: "GET",
        path: "/api/test",
        apiKey: "secret-key",
        schema: z.object({
          ok: z.boolean(),
        }),
      }),
    ).rejects.toMatchObject({
      type: "INVALID_RESPONSE",
      retryable: false,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("opens the circuit after repeated retryable failures", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("Service Unavailable", {
        status: 503,
        statusText: "Service Unavailable",
      }),
    );

    vi.stubGlobal("fetch", fetchMock);

    const { aiLabRequest } =
      await import("@/server/infra/clients/ai-lab/client");

    const request = () =>
      aiLabRequest({
        method: "GET",
        path: "/api/test",
        apiKey: "secret-key",
        retry: {
          enabled: false,
          attempts: 1,
        },
      });

    await expect(request()).rejects.toMatchObject({
      type: "SERVICE_UNAVAILABLE",
    });
    await expect(request()).rejects.toMatchObject({
      type: "SERVICE_UNAVAILABLE",
    });
    await expect(request()).rejects.toMatchObject({
      type: "SERVICE_UNAVAILABLE",
    });
    await expect(request()).rejects.toMatchObject({
      type: "SERVICE_UNAVAILABLE",
      message: "AI Lab circuit breaker is open.",
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(mocks.securityThrottle.upsert).toHaveBeenCalled();
  });

  it("blocks requests from the persistent breaker state before calling fetch", async () => {
    mocks.securityThrottle.findUnique.mockResolvedValue({
      failures: 3,
      blockedUntil: new Date(Date.now() + 60_000),
      lastAttemptAt: new Date(),
    });

    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const { aiLabRequest } =
      await import("@/server/infra/clients/ai-lab/client");

    await expect(
      aiLabRequest({
        method: "GET",
        path: "/api/test",
        apiKey: "secret-key",
      }),
    ).rejects.toMatchObject({
      type: "SERVICE_UNAVAILABLE",
      message: "AI Lab circuit breaker is open.",
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
