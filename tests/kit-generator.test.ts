import { beforeEach, describe, expect, it, vi } from "vitest";
import AdmZip from "adm-zip";

const {
  userFindUniqueMock,
  opportunityFindUniqueMock,
  documentFindManyMock,
  documentFindUniqueMock,
  proposalFindFirstMock,
  kitHistoryCreateMock,
  fileReadMock,
  loggerInfoMock,
  loggerErrorMock,
} = vi.hoisted(() => ({
  userFindUniqueMock: vi.fn(),
  opportunityFindUniqueMock: vi.fn(),
  documentFindManyMock: vi.fn(),
  documentFindUniqueMock: vi.fn(),
  proposalFindFirstMock: vi.fn(),
  kitHistoryCreateMock: vi.fn(),
  fileReadMock: vi.fn(),
  loggerInfoMock: vi.fn(),
  loggerErrorMock: vi.fn(),
}));

vi.mock("@/server/infra/database/db", () => ({
  prisma: {
    user: {
      findUnique: userFindUniqueMock,
    },
    radarOpportunityIndex: {
      findUnique: opportunityFindUniqueMock,
    },
    companyQualificationDocument: {
      findMany: documentFindManyMock,
      findUnique: documentFindUniqueMock,
    },
    proposal: {
      findFirst: proposalFindFirstMock,
      update: vi.fn(),
    },
    kitHistory: {
      create: kitHistoryCreateMock,
    },
  },
}));

vi.mock("@/server/services/storage/file-storage", () => ({
  fileStorage: {
    read: fileReadMock,
  },
}));

vi.mock("@/server/infra/logging/logger", () => ({
  logger: {
    info: loggerInfoMock,
    error: loggerErrorMock,
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

describe("kit-generator", () => {
  beforeEach(() => {
    vi.clearAllMocks();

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
      id: "opp-1",
      numeroControlePncp: "PNCP-123",
      procurementNumber: "123/2026",
      pncpVisibleTitle: "Aquisição de notebooks",
      objetoCompra: "Aquisição de notebooks",
      agency: "Prefeitura de São Paulo",
      dataEncerramentoProposta: new Date("2026-06-30T00:00:00.000Z"),
      modalidadeNormalized: "pregao",
    });

    documentFindManyMock.mockResolvedValue([
      {
        id: "doc-1",
        category: "CNPJ",
        originalName: "CNPJ.pdf",
        storagePath: "/storage/doc-1.pdf",
        mimeType: "application/pdf",
        expiryDate: null,
      },
    ]);

    documentFindUniqueMock.mockResolvedValue({
      storagePath: "/storage/doc-1.pdf",
      originalName: "CNPJ.pdf",
      mimeType: "application/pdf",
    });

    proposalFindFirstMock.mockResolvedValue({
      id: "proposal-1",
      proposalNumber: "PROP-001",
      pdfUrl: "data:application/pdf;base64,UEZG",
      status: "SENT",
      variantName: null,
      updatedAt: new Date("2026-06-20T12:00:00.000Z"),
    });

    fileReadMock.mockResolvedValue(Buffer.from("document-bytes"));
    kitHistoryCreateMock.mockResolvedValue({ id: "kit-history-1" });
  });

  it("gera kit com manifesto assinado e arquivos reais", async () => {
    const { generateParticipationKit } = await import("@/server/services/kit/kit-generator");

    const result = await generateParticipationKit({
      oportunidadeId: "PNCP-123",
      usuarioId: "user-1",
      incluirDocumentos: true,
    });

    expect(result.sucesso).toBe(true);
    expect(result.buffer).toBeInstanceOf(Buffer);
    expect(fileReadMock).toHaveBeenCalledWith("/storage/doc-1.pdf");
    expect(kitHistoryCreateMock).toHaveBeenCalledTimes(1);

    const zip = new (AdmZip as unknown as new (buffer: Buffer) => {
      getEntries(): Array<{ entryName: string }>;
      readAsText(name: string): string;
    })(result.buffer!);
    const entries = zip.getEntries().map((entry) => entry.entryName).sort();
    expect(entries).toContain("00_KIT_MANIFEST.json");
    expect(entries).toContain("01_PROPOSTA.pdf");
    expect(entries).toContain("02_DOCS/CNPJ_CNPJ.pdf");

    const manifest = JSON.parse(zip.readAsText("00_KIT_MANIFEST.json"));
    expect(manifest.empresa.id).toBe("12345678000190");
    expect(manifest.assinatura).toEqual(expect.any(String));
    expect(manifest.assinatura.length).toBeGreaterThan(0);
  });
});
