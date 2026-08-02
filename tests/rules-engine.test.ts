import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  opportunityFindManyMock,
  agendaFindManyMock,
  ruleActionLogCreateMock,
  createUserNotificationMock,
  loggerInfoMock,
  loggerErrorMock,
} = vi.hoisted(() => ({
  opportunityFindManyMock: vi.fn(),
  agendaFindManyMock: vi.fn(),
  ruleActionLogCreateMock: vi.fn(),
  createUserNotificationMock: vi.fn(),
  loggerInfoMock: vi.fn(),
  loggerErrorMock: vi.fn(),
}));

vi.mock("@/server/infra/database/db", () => ({
  prisma: {
    radarOpportunityIndex: {
      findMany: opportunityFindManyMock,
    },
    opportunityAgendaItem: {
      findMany: agendaFindManyMock,
    },
    ruleActionLog: {
      create: ruleActionLogCreateMock,
    },
  },
}));

vi.mock("@/server/services/notifications/user-notification-service", () => ({
  createUserNotification: createUserNotificationMock,
}));

vi.mock("@/server/infra/logging/logger", () => ({
  logger: {
    info: loggerInfoMock,
    error: loggerErrorMock,
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

describe("rules-engine", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    opportunityFindManyMock.mockResolvedValue([
      {
        numeroControlePncp: "PNCP-123",
        objetoCompra: "Fornecimento de notebooks educacionais",
        dataEncerramentoProposta: new Date(Date.now() + 24 * 60 * 60 * 1000),
        dataAberturaProposta: new Date(),
        agency: "Prefeitura de São Paulo",
        cnpj: "12345678000190",
        valorTotalEstimado: 120000,
        situacaoNormalized: "recebendo_propostas",
        source: "PNCP",
      },
    ]);

    agendaFindManyMock.mockResolvedValue([
      {
        id: "agenda-1",
        createdAt: new Date(),
        status: "PROPOSAL",
        user: {
          id: "user-1",
        },
      },
    ]);

    ruleActionLogCreateMock.mockResolvedValue({ id: "log-1" });
    createUserNotificationMock.mockResolvedValue({ id: "notification-1" });
  });

  it("cria notificação persistida para regra crítica", async () => {
    const { executeAllRules } = await import("@/server/services/rules/rules-engine");

    await executeAllRules();

    expect(createUserNotificationMock).toHaveBeenCalledTimes(1);
    expect(createUserNotificationMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user-1",
        type: "SYSTEM",
        title: "Alerta de prazo crítico",
        linkUrl: "/opportunities/PNCP-123",
      })
    );
    expect(ruleActionLogCreateMock).toHaveBeenCalled();
    expect(loggerErrorMock).not.toHaveBeenCalled();
  });
});
