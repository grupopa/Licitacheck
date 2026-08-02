import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  randomUUID: vi.fn(() => "generated-corr-id"),
}));

vi.mock("node:crypto", () => ({
  randomUUID: mocks.randomUUID,
}));

vi.mock("@/server/config/env", () => ({
  serverEnv: { NODE_ENV: "test" },
}));

vi.mock("@/server/infra/logging/logger", () => {
  const logger = {
    child: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  };
  logger.child.mockReturnValue(logger);
  return { logger };
});

describe("apiSuccess", () => {
  beforeEach(() => {
    mocks.randomUUID.mockClear();
  });

  it("wraps data in the standard envelope and generates a correlation id", async () => {
    const { apiSuccess } = await import("@/server/http/api-response");

    const response = apiSuccess({ value: 42 });
    const body = await response.json();

    expect(body.ok).toBe(true);
    expect(body.data).toEqual({ value: 42 });
    expect(body.meta.correlationId).toBe("generated-corr-id");
    expect(typeof body.meta.timestamp).toBe("string");
    expect(response.headers.get("X-Correlation-Id")).toBe("generated-corr-id");
    expect(response.status).toBe(200);
  });

  it("reuses an incoming X-Correlation-Id header", async () => {
    const { apiSuccess } = await import("@/server/http/api-response");

    const request = new Request("https://app.test/api/x", {
      headers: { "x-correlation-id": "incoming-123" },
    });

    const response = apiSuccess({ ok: 1 }, { request });
    const body = await response.json();

    expect(body.meta.correlationId).toBe("incoming-123");
    expect(response.headers.get("X-Correlation-Id")).toBe("incoming-123");
    expect(mocks.randomUUID).not.toHaveBeenCalled();
  });

  it("includes duration, cached flag and pagination when provided", async () => {
    const { apiSuccess } = await import("@/server/http/api-response");

    const response = apiSuccess([1, 2, 3], {
      correlationId: "fixed",
      startedAt: Date.now() - 5,
      cached: true,
      pagination: { page: 1, pageSize: 20, total: 100, hasMore: true },
      status: 201,
    });
    const body = await response.json();

    expect(body.meta.cached).toBe(true);
    expect(body.meta.durationMs).toBeGreaterThanOrEqual(0);
    expect(body.pagination).toEqual({
      page: 1,
      pageSize: 20,
      total: 100,
      hasMore: true,
    });
    expect(response.status).toBe(201);
  });
});
