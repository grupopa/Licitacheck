import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = {
  analysis: {
    findFirst: vi.fn()
  },
  companyQualificationDocument: {
    findMany: vi.fn(),
    create: vi.fn()
  }
};

const saveMock = vi.fn();
const syncCertidaoEmpresaFromCompanyDocumentMock = vi.fn();
const extractTextFromFileMock = vi.fn();

vi.mock("@/server/infra/database/db", () => ({
  prisma: prismaMock
}));

vi.mock("@/server/services/storage/file-storage", () => ({
  fileStorage: {
    save: saveMock
  }
}));

vi.mock("@/server/services/certidoes/certidoes-engine", () => ({
  syncCertidaoEmpresaFromCompanyDocument: syncCertidaoEmpresaFromCompanyDocumentMock
}));

vi.mock("@/server/services/extraction/pdf-text-extractor", async () => {
  const actual = await vi.importActual<typeof import("@/server/services/extraction/pdf-text-extractor")>(
    "@/server/services/extraction/pdf-text-extractor"
  );

  return {
    ...actual,
    extractTextFromFile: extractTextFromFileMock
  };
});

describe("qualification readiness service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.analysis.findFirst.mockResolvedValue({
      id: "analysis-1",
      extractedRequirements: []
    });
    prismaMock.companyQualificationDocument.findMany.mockResolvedValue([]);
    prismaMock.companyQualificationDocument.create.mockResolvedValue({
      id: "doc-created"
    });
    saveMock.mockResolvedValue({
      storagePath: "qualification/test.pdf"
    });
    syncCertidaoEmpresaFromCompanyDocumentMock.mockResolvedValue(undefined);
    extractTextFromFileMock.mockResolvedValue({
      text: "Certidão negativa de débitos trabalhistas válida até 20/05/2026.",
      extractionStatus: "EXTRACTED",
      unreadable: false,
      warnings: []
    });
  });

  it("mantem documento pendente em atencao mesmo com vencimento futuro", async () => {
    const { getQualificationReadinessByAnalysis } = await import(
      "@/server/services/compliance/qualification-readiness-service"
    );

    prismaMock.analysis.findFirst.mockResolvedValue({
      id: "analysis-1",
      extractedRequirements: [
        {
          category: "REGULARIDADE_FISCAL_TRABALHISTA",
          title: "Regularidade trabalhista",
          description: "Apresentar CNDT válida para a sessão."
        }
      ]
    });
    prismaMock.companyQualificationDocument.findMany.mockResolvedValue([
      {
        id: "doc-cndt-pendente",
        category: "CNDT",
        originalName: "cndt.pdf",
        extractedText: "Certidão Negativa de Débitos Trabalhistas emitida pela Justiça do Trabalho.",
        issueDate: null,
        expiryDate: new Date("2026-06-10T00:00:00.000Z"),
        uploadedAt: new Date("2026-04-24T10:00:00.000Z"),
        validationStatus: "PENDENTE",
        internalNote: null,
        notes: null
      }
    ]);

    const result = await getQualificationReadinessByAnalysis({
      userId: "user-1",
      analysisId: "analysis-1"
    });

    expect(result).not.toBeNull();
    expect(result?.okCount).toBe(0);
    expect(result?.attentionCount).toBe(1);
    const cndtRow = result?.rows.find((row) => row.category === "CNDT");

    expect(cndtRow).toMatchObject({
      category: "CNDT",
      status: "ATENCAO",
      validationStatus: "PENDENTE"
    });
    expect(cndtRow?.reason).toContain("ainda nao validado");
  });

  it("prefere o documento validado ao mais novo que ainda esta pendente", async () => {
    const { getQualificationReadinessByAnalysis } = await import(
      "@/server/services/compliance/qualification-readiness-service"
    );

    prismaMock.analysis.findFirst.mockResolvedValue({
      id: "analysis-1",
      extractedRequirements: [
        {
          category: "REGULARIDADE_FISCAL_TRABALHISTA",
          title: "Regularidade fiscal federal",
          description: "Apresentar certidão conjunta da Receita Federal e PGFN."
        }
      ]
    });
    prismaMock.companyQualificationDocument.findMany.mockResolvedValue([
      {
        id: "doc-federal-pendente",
        category: "CERTIDAO_FEDERAL",
        originalName: "federal-pendente.pdf",
        extractedText: "Receita Federal PGFN certidão conjunta.",
        issueDate: null,
        expiryDate: new Date("2026-07-10T00:00:00.000Z"),
        uploadedAt: new Date("2026-04-24T15:00:00.000Z"),
        validationStatus: "PENDENTE",
        internalNote: null,
        notes: null
      },
      {
        id: "doc-federal-validado",
        category: "CERTIDAO_FEDERAL",
        originalName: "federal-validado.pdf",
        extractedText: "Receita Federal PGFN dívida ativa da união certidão conjunta.",
        issueDate: null,
        expiryDate: new Date("2026-06-20T00:00:00.000Z"),
        uploadedAt: new Date("2026-04-20T09:00:00.000Z"),
        validationStatus: "VALIDADO",
        internalNote: null,
        notes: null
      }
    ]);

    const result = await getQualificationReadinessByAnalysis({
      userId: "user-1",
      analysisId: "analysis-1"
    });

    const federalRow = result?.rows.find((row) => row.category === "CERTIDAO_FEDERAL");

    expect(federalRow).toMatchObject({
      category: "CERTIDAO_FEDERAL",
      documentId: "doc-federal-validado",
      documentName: "federal-validado.pdf",
      status: "OK"
    });
  });

  it("rebaixa para atencao quando o documento nao confirma o requisito do edital", async () => {
    const { getQualificationReadinessByAnalysis } = await import(
      "@/server/services/compliance/qualification-readiness-service"
    );

    prismaMock.analysis.findFirst.mockResolvedValue({
      id: "analysis-1",
      extractedRequirements: [
        {
          category: "HABILITACAO_JURIDICA",
          title: "Ato constitutivo ou contrato social",
          description: "Apresentar contrato social atualizado e registrado na junta comercial."
        }
      ]
    });
    prismaMock.companyQualificationDocument.findMany.mockResolvedValue([
      {
        id: "doc-contrato-fraco",
        category: "CONTRATO_SOCIAL",
        originalName: "documento-societario.pdf",
        extractedText: "Síntese operacional interna sobre fluxo financeiro e controle administrativo do trimestre.",
        issueDate: null,
        expiryDate: new Date("2026-12-31T00:00:00.000Z"),
        uploadedAt: new Date("2026-04-24T10:00:00.000Z"),
        validationStatus: "VALIDADO",
        internalNote: null,
        notes: null
      }
    ]);

    const result = await getQualificationReadinessByAnalysis({
      userId: "user-1",
      analysisId: "analysis-1"
    });

    const contractRow = result?.rows.find((row) => row.category === "CONTRATO_SOCIAL");

    expect(contractRow).toMatchObject({
      category: "CONTRATO_SOCIAL",
      status: "ATENCAO",
      validationStatus: "VALIDADO"
    });
    expect(contractRow?.reason).toContain("sinais textuais");
  });
});

describe("qualification upload extraction fallback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    saveMock.mockResolvedValue({
      storagePath: "qualification/test.pdf"
    });
    prismaMock.companyQualificationDocument.create.mockResolvedValue({
      id: "doc-created"
    });
    syncCertidaoEmpresaFromCompanyDocumentMock.mockResolvedValue(undefined);
  });

  it("salva o documento mesmo quando a extração textual falha", async () => {
    const { uploadCompanyQualificationDocument } = await import(
      "@/server/services/compliance/qualification-center-service"
    );

    extractTextFromFileMock.mockRejectedValue(new Error("ocr timeout"));

    const result = await uploadCompanyQualificationDocument({
      userId: "user-1",
      category: "CNDT",
      originalName: "cndt.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("fake pdf")
    });

    expect(result).toEqual({
      id: "doc-created"
    });
    expect(prismaMock.companyQualificationDocument.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          extractedText: null,
          validationStatus: "PENDENTE",
          notes: expect.stringContaining("extração textual automática")
        })
      })
    );
  });
});
