import { beforeEach, describe, expect, it, vi } from "vitest";

const { calculateFeaturesMock, scoreHistoryCreateMock, loggerInfoMock } = vi.hoisted(() => ({
  calculateFeaturesMock: vi.fn(),
  scoreHistoryCreateMock: vi.fn(),
  loggerInfoMock: vi.fn(),
}));

vi.mock("@/server/services/scoring/feature-engine", () => ({
  calculateFeatures: calculateFeaturesMock,
}));

vi.mock("@/server/infra/database/db", () => ({
  prisma: {
    scoreHistory: {
      create: scoreHistoryCreateMock,
    },
  },
}));

vi.mock("@/server/infra/logging/logger", () => ({
  logger: {
    info: loggerInfoMock,
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

describe("scoring-service cache", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    calculateFeaturesMock.mockResolvedValue({
      riscoPolitico: 0.2,
      diasParaEncerrar: 20,
      complexidadeEdital: 0.4,
      concorrentesEstimado: 5,
      taxaSucessoEmpresa: 0.8,
      taxaSucessoSetor: 0.7,
      fitTecnologico: 0.9,
      fitSetorial: 0.6,
    });

    scoreHistoryCreateMock.mockResolvedValue({ id: "history-1" });
  });

  it("reaproveita o score em chamadas subsequentes", async () => {
    const { calculateScore } = await import("@/server/services/scoring/scoring-service");

    const first = await calculateScore("op-1", "user-1");
    const second = await calculateScore("op-1", "user-1");

    expect(first.score).toBeGreaterThan(0);
    expect(second).toEqual(first);
    expect(calculateFeaturesMock).toHaveBeenCalledTimes(1);
    expect(scoreHistoryCreateMock).toHaveBeenCalledTimes(1);
    expect(loggerInfoMock).toHaveBeenCalledWith(
      "Score recuperado do cache",
      expect.objectContaining({
        oportunidadeId: "op-1",
        usuarioId: "user-1",
      })
    );
  });
});
