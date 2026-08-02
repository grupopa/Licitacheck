import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const logger = {
    child: vi.fn(),
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  };
  logger.child.mockReturnValue(logger);

  return {
    logger,
    requireCurrentUserForApi: vi.fn(),
    normalizeAppPlanKey: vi.fn(),
    canAccessToolSuiteFeature: vi.fn(),
    fetchJson: vi.fn()
  };
});

vi.mock("@/server/infra/logging/logger", () => ({
  logger: mocks.logger
}));

vi.mock("@/server/auth/session", () => ({
  requireCurrentUserForApi: mocks.requireCurrentUserForApi
}));

vi.mock("@/lib/tool-suite-access", () => ({
  normalizeAppPlanKey: mocks.normalizeAppPlanKey,
  canAccessToolSuiteFeature: mocks.canAccessToolSuiteFeature
}));

vi.mock("@/server/infra/providers/shared/http-client", () => ({
  fetchJson: mocks.fetchJson
}));

describe("GET /api/tools/homologated-processes", () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.logger.child.mockReturnValue(mocks.logger);
    mocks.logger.debug.mockReset();
    mocks.logger.info.mockReset();
    mocks.logger.warn.mockReset();
    mocks.logger.error.mockReset();
    mocks.requireCurrentUserForApi.mockReset();
    mocks.normalizeAppPlanKey.mockReset();
    mocks.canAccessToolSuiteFeature.mockReset();
    mocks.fetchJson.mockReset();

    mocks.requireCurrentUserForApi.mockResolvedValue({
      subscription: {
        plan: {
          key: "PRO"
        }
      }
    });
    mocks.normalizeAppPlanKey.mockReturnValue("PRO");
    mocks.canAccessToolSuiteFeature.mockReturnValue(true);
  });

  it("degrades gracefully when Compras.gov returns a non-array resultado", async () => {
    mocks.fetchJson
      .mockResolvedValueOnce({
        resultado: [
          {
            codigoItem: 150112,
            descricaoItem: "CADEIRA DE ESCRITORIO",
            statusItem: true
          }
        ]
      })
      .mockResolvedValueOnce({
        resultado: {
          mensagem: "shape inesperado"
        }
      })
      .mockResolvedValueOnce({
        resultado: {
          mensagem: "shape inesperado"
        }
      });

    const { GET } = await import("@/app/api/tools/homologated-processes/route");

    const response = await GET(
      new Request(
        "https://licitacheck.com.br/api/tools/homologated-processes?q=CADEIRA%20DE%20ESCRITORIO&limit=30"
      )
    );

    expect(response.status).toBe(200);

    const payload = await response.json();
    expect(payload.ok).toBe(true);
    expect(payload.catalogMatches).toHaveLength(1);
    expect(payload.prices).toEqual([]);
    expect(payload.homologatedAtas).toEqual([]);
    expect(payload.total).toBe(0);
    expect(payload.message).toContain("formato inesperado");
    expect(mocks.logger.warn).toHaveBeenCalledTimes(2);
  });
});
