import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = {
  certidaoEmpresa: {
    findUnique: vi.fn(),
    upsert: vi.fn()
  },
  municipioCertidaoLink: {
    findUnique: vi.fn(),
    upsert: vi.fn()
  },
  uploadedDocument: {
    findFirst: vi.fn()
  },
  user: {
    findMany: vi.fn()
  },
  $transaction: vi.fn(async (operations: Array<Promise<unknown>>) => Promise.all(operations))
};

const requestSicafCrcMock = vi.fn();
const extractTextFromPdfMock = vi.fn();

vi.mock("@/server/infra/database/db", () => ({
  prisma: prismaMock
}));

vi.mock("@/server/infra/clients/sicaf", () => ({
  SICAF_CRC_URL: "https://www3.comprasnet.gov.br/sicaf-web/public/pages/consultas/consultarCRC.jsf",
  requestSicafCrc: requestSicafCrcMock
}));

vi.mock("@/server/services/pdf/extract-text", () => ({
  extractTextFromPDF: extractTextFromPdfMock
}));

vi.mock("@/server/services/storage/file-storage", () => ({
  fileStorage: {
    read: vi.fn()
  }
}));

vi.mock("@/server/services/notifications/user-notification-service", () => ({
  createUserNotification: vi.fn()
}));

vi.mock("@/server/infra/notifications/email/email-service", () => ({
  sendEmail: vi.fn()
}));

vi.mock("@/src/modules/monitoring-v2/services/whatsapp.service", () => ({
  sendWhatsappMonitoringAlert: vi.fn()
}));

vi.mock("@/src/modules/monitoring-v2/models/unified-event.model", () => ({
  buildUnifiedEvent: vi.fn((input) => input)
}));

describe("certidoes-engine", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    prismaMock.certidaoEmpresa.findUnique.mockResolvedValue(null);
    prismaMock.certidaoEmpresa.upsert.mockResolvedValue(null);
    prismaMock.municipioCertidaoLink.findUnique.mockResolvedValue(null);
    prismaMock.municipioCertidaoLink.upsert.mockResolvedValue(null);
    prismaMock.uploadedDocument.findFirst.mockResolvedValue(null);
    prismaMock.user.findMany.mockResolvedValue([]);
    requestSicafCrcMock.mockRejectedValue(new Error("sicaf offline"));
    extractTextFromPdfMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("usa fallback municipal assistido quando a prefeitura nao esta mapeada", async () => {
    const { consultarMunicipal } = await import("@/server/services/certidoes/certidoes-engine");

    const result = await consultarMunicipal("27044495000107", "Joao Pinheiro", "MG");

    expect(result.tipo).toBe("MUNICIPAL");
    expect(result.modo).toBe("ASSISTIDO");
    expect(result.acao).toBe("ENVIAR");
    expect(result.mensagem).toContain("portal da prefeitura");
    expect(result.instrucao).toContain("Acesse o site oficial da prefeitura");
  });

  it("usa URL oficial estadual quando a UF esta configurada", async () => {
    const { consultarEstadual } = await import("@/server/services/certidoes/certidoes-engine");

    const result = await consultarEstadual("27044495000107", "MG");

    expect(result.tipo).toBe("ESTADUAL");
    expect(result.acao).toBe("EMITIR");
    expect(result.url_emissao).toBe("https://www.fazenda.mg.gov.br/empresas/certidao_debitos/");
  });

  it("identifica tipo e validade em texto de certidao extraido do PDF", async () => {
    const { detectCertidaoTipo, extractValidityDate } = await import(
      "@/server/services/certidoes/certidoes-engine"
    );

    const text =
      "Certificado de Regularidade do FGTS. Emitida em 01/04/2026. Válido até 15/04/2026.";

    expect(detectCertidaoTipo(text)).toBe("FGTS");
    expect(extractValidityDate(text)?.toISOString()).toBe("2026-04-15T00:00:00.000Z");
  });

  it("calcula score medio de regularidade", async () => {
    const { calcularScoreRegularidade } = await import("@/server/services/certidoes/certidoes-engine");

    const score = calcularScoreRegularidade([
      {
        tipo: "FEDERAL",
        status: "OK",
        modo: "AUTOMATICO",
        validade: "2026-08-20",
        emissor: "Receita",
        url_emissao: "https://exemplo",
        mensagem: "ok",
        acao: "BAIXAR",
        fonte: "RECEITA_PGFN"
      },
      {
        tipo: "MUNICIPAL",
        status: "MANUAL",
        modo: "ASSISTIDO",
        validade: null,
        emissor: "Prefeitura",
        url_emissao: null,
        mensagem: "manual",
        acao: "ENVIAR",
        fonte: "MUNICIPAL_ASSISTIDO"
      },
      {
        tipo: "FGTS",
        status: "VENCIDA",
        modo: "UPLOAD",
        validade: "2024-01-01",
        emissor: "Caixa",
        url_emissao: null,
        mensagem: "vencida",
        acao: "VALIDAR",
        fonte: "UPLOAD_USUARIO"
      }
    ]);

    expect(score).toBe(50);
  });

  it("faz fallback de timeout sem propagar erro", async () => {
    const { safeCertidaoCall } = await import("@/server/services/certidoes/certidoes-engine");

    const result = await safeCertidaoCall(
      "FEDERAL",
      () => new Promise(() => undefined),
      10
    );

    expect(result.tipo).toBe("FEDERAL");
    expect(result.acao).toBe("ENVIAR");
    expect(result.mensagem).not.toMatch(/indispon[ií]vel|sem resultado|erro inesperado/i);
  });

  it("nao devolve linguagem de indisponibilidade ao usuario final", async () => {
    const { safeCertidaoCall } = await import("@/server/services/certidoes/certidoes-engine");

    const result = await safeCertidaoCall("FGTS", async () => {
      throw new Error("portal indisponível com erro inesperado e sem resultado");
    });

    expect(result.mensagem).not.toMatch(/indispon[ií]vel|sem resultado|erro inesperado/i);
    expect(result.instrucao).not.toMatch(/indispon[ií]vel|sem resultado|erro inesperado/i);
  });

  it("falha no SICAF nao bloqueia a consulta principal", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () => "",
        headers: {
          get: () => null
        }
      })
    );

    const { consultarFederal } = await import("@/server/services/certidoes/certidoes-engine");

    const result = await consultarFederal("27044495000107");

    expect(result.tipo).toBe("FEDERAL");
    expect(result.acao).toBe("EMITIR");
    expect(result.fonte).toBe("RECEITA_PGFN");
  });
});
