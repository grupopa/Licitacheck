import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  userFindUniqueMock,
  opportunityFindUniqueMock,
  subscriptionFindManyMock,
  subscriptionCreateMock,
  webhookLogCreateMock,
  subscriptionUpdateMock,
} = vi.hoisted(() => ({
  userFindUniqueMock: vi.fn(),
  opportunityFindUniqueMock: vi.fn(),
  subscriptionFindManyMock: vi.fn(),
  subscriptionCreateMock: vi.fn(),
  webhookLogCreateMock: vi.fn(),
  subscriptionUpdateMock: vi.fn(),
}));

vi.mock("@/server/infra/database/db", () => ({
  prisma: {
    user: {
      findUnique: userFindUniqueMock,
    },
    radarOpportunityIndex: {
      findUnique: opportunityFindUniqueMock,
    },
    webhookSubscription: {
      findMany: subscriptionFindManyMock,
      create: subscriptionCreateMock,
      update: subscriptionUpdateMock,
    },
    webhookLog: {
      create: webhookLogCreateMock,
    },
  },
}));

vi.mock("@/server/infra/logging/logger", () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

describe("webhook-manager", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: vi.fn().mockResolvedValue("ok"),
      })
    );

    userFindUniqueMock.mockResolvedValue({
      id: "user-1",
      name: "Usuário Teste",
      email: "user@example.com",
      companyName: "ACME",
      businessProfile: {
        cnpj: "12345678000190",
        companyName: "ACME LTDA",
      },
    });

    opportunityFindUniqueMock.mockResolvedValue({
      numeroControlePncp: "PNCP-123",
      procurementNumber: "123/2026",
      pncpVisibleTitle: "Aquisição de notebooks",
      objetoCompra: "Aquisição de notebooks",
      agency: "Prefeitura de São Paulo",
      valorTotalEstimado: 150000,
      dataEncerramentoProposta: new Date(),
    });

    subscriptionFindManyMock.mockResolvedValue([
      {
        id: "sub-1",
        empresaId: "12345678000190",
        userId: "user-1",
        url: "https://hooks.example.com/webhook",
        eventosInscritos: ["test"],
        ativo: true,
        testedEm: null,
        ultimoEnvioEm: null,
        criadoEm: new Date(),
      },
    ]);

    subscriptionCreateMock.mockResolvedValue({
      id: "sub-1",
      empresaId: "12345678000190",
      userId: "user-1",
      url: "https://hooks.example.com/webhook",
      eventosInscritos: ["test"],
      ativo: true,
      testedEm: new Date(),
      ultimoEnvioEm: null,
      criadoEm: new Date(),
    });

    webhookLogCreateMock.mockResolvedValue({ id: "log-1" });
    subscriptionUpdateMock.mockResolvedValue({ id: "sub-1" });
  });

  it("assina webhooks com segredo derivado da empresa", async () => {
    const { dispatchWebhookEvent } = await import("@/server/services/webhooks/webhook-manager");

    await dispatchWebhookEvent("test", "PNCP-123", "user-1", { source: "test" });

    expect(subscriptionFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          empresaId: "12345678000190",
        }),
      })
    );

    expect(fetch).toHaveBeenCalledTimes(1);
    const [, options] = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(options.headers).toEqual(
      expect.objectContaining({
        "X-Signature": expect.any(String),
        "X-Delivery-ID": expect.stringMatching(/^evt_/),
      })
    );

    const body = JSON.parse(String(options.body));
    expect(body.empresa.id).toBe("12345678000190");
    expect(body.signature).toEqual(expect.any(String));
    expect(body.signature.length).toBeGreaterThan(0);
  });

  it("testa subscriptions com evento assinado", async () => {
    const { createWebhookSubscription } = await import("@/server/services/webhooks/webhook-manager");

    await createWebhookSubscription(
      "12345678000190",
      "user-1",
      "https://hooks.example.com/webhook",
      ["test"]
    );

    expect(fetch).toHaveBeenCalledTimes(1);
    const [, options] = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(options.body));

    expect(body.empresa.id).toBe("12345678000190");
    expect(body.signature).toEqual(expect.any(String));
    expect(options.headers).toEqual(
      expect.objectContaining({
        "X-Signature": expect.any(String),
        "X-Delivery-ID": expect.stringMatching(/^test-/),
      })
    );
    expect(subscriptionCreateMock).toHaveBeenCalledTimes(1);
  });
});
