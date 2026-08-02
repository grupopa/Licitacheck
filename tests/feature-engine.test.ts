import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  opportunityFindUniqueMock,
  userFindUniqueMock,
  businessProfileFindUniqueMock,
  feedbackFindManyMock,
  loggerErrorMock,
  loggerWarnMock,
} = vi.hoisted(() => ({
  opportunityFindUniqueMock: vi.fn(),
  userFindUniqueMock: vi.fn(),
  businessProfileFindUniqueMock: vi.fn(),
  feedbackFindManyMock: vi.fn(),
  loggerErrorMock: vi.fn(),
  loggerWarnMock: vi.fn(),
}));

vi.mock("@/server/infra/database/db", () => ({
  prisma: {
    radarOpportunityIndex: {
      findUnique: opportunityFindUniqueMock,
    },
    user: {
      findUnique: userFindUniqueMock,
    },
    userBusinessProfile: {
      findUnique: businessProfileFindUniqueMock,
    },
    tenderDecisionFeedback: {
      findMany: feedbackFindManyMock,
    },
  },
}));

vi.mock("@/server/infra/logging/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: loggerWarnMock,
    error: loggerErrorMock,
    debug: vi.fn(),
  },
}));

describe("feature-engine", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    opportunityFindUniqueMock.mockResolvedValue({
      numeroControlePncp: "PNCP-001",
      cnpj: "12345678000190",
      agency: "Prefeitura de São Paulo",
      agencyNormalized: "prefeitura de sao paulo",
      modalidadeNome: "Pregão",
      valorTotalEstimado: 120000,
      dataEncerramentoProposta: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
      normalizedItemCount: 12,
      objetoCompra: "Fornecimento de notebooks educacionais",
    });

    userFindUniqueMock.mockResolvedValue({
      id: "user-1",
      businessProfile: {
        cnpj: "12345678000190",
        areasOfExpertise: ["notebooks", "educacionais"],
        primaryCnaeCode: "6201500",
      },
    });

    businessProfileFindUniqueMock.mockResolvedValue({
      cnpj: "12345678000190",
      areasOfExpertise: ["notebooks", "educacionais"],
      primaryCnaeCode: "6201500",
    });

    feedbackFindManyMock.mockResolvedValue([
      {
        objectSummary: "Fornecimento de notebooks educacionais para escolas públicas",
        agency: "Prefeitura de São Paulo",
        participated: true,
        result: "PERDEU",
        scoreAtDecision: 6.5,
      },
      {
        objectSummary: "Aquisição de notebooks educacionais e acessórios",
        agency: "Prefeitura de São Paulo",
        participated: true,
        result: "PERDEU",
        scoreAtDecision: 7.1,
      },
      {
        objectSummary: "Fornecimento de notebooks educacionais para escolas públicas",
        agency: "Prefeitura de São Paulo",
        participated: true,
        result: "GANHOU",
        scoreAtDecision: 8.2,
      },
    ]);
  });

  it("usa histórico real para ajustar a estimativa de concorrentes", async () => {
    const { calculateFeatures } = await import("@/server/services/scoring/feature-engine");

    const result = await calculateFeatures("PNCP-001", "user-1");

    expect(result.concorrentesEstimado).toBeGreaterThan(8);
    expect(result.taxaSucessoEmpresa).toBeLessThan(1);
    expect(result.fitTecnologico).toBeGreaterThan(0.5);
  });
});
