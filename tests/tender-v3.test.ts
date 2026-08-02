import { beforeEach, describe, expect, it, vi } from "vitest";

const operationLoggerWarnMock = vi.fn();
const operationLoggerInfoMock = vi.fn();

vi.mock("@/server/infra/logging/logger", () => ({
  logger: {
    child: () => ({
      warn: operationLoggerWarnMock,
      info: operationLoggerInfoMock,
      error: vi.fn(),
      debug: vi.fn(),
    }),
  },
}));

describe("tender-v3", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("monta um relatório profissional com blocos executivos, técnicos e alertas de qualidade", async () => {
    const { buildTenderV3ProfessionalReport } = await import("@/server/infra/clients/ai-lab/operations/tender-v3");

    const report = buildTenderV3ProfessionalReport({
      documentName: "edital.pdf",
      sourceUrl: "https://example.com/edital.pdf",
      extraction: {
        method: "hybrid",
        quality: "poor",
        score: 48,
        warnings: ["Texto extraído com ruído"],
      },
      metadata: {
        orgao: "Prefeitura de Teste",
        objeto: "Aquisição de notebooks",
      },
      summary: {
        decisao: "PARTICIPAR_COM_ATENCAO",
        confianca_final: "alta",
        objeto: "Aquisição de notebooks",
        orgao: "Prefeitura de Teste",
        principais_riscos: ["Prazo apertado"],
        acoes_necessarias: ["Validar documentos de habilitação"],
        pontos_validacao_manual: ["Conferir datas e critérios"],
      },
    }) as any;

    expect(report.conclusao_executiva.veredito_comercial).toBe("PARTICIPAR_COM_ATENCAO");
    expect(report.resumo_decisao_30s.decisao_recomendada).toBe("PARTICIPAR_COM_ATENCAO");
    expect(report.conclusao_final.decisao).toBe("PARTICIPAR_COM_ATENCAO");
    expect(report.alertas_de_qualidade.warnings).toEqual(
      expect.arrayContaining([
        "Texto extraído com ruído",
        expect.stringContaining("Qualidade de extração abaixo do ideal"),
      ])
    );
    expect(operationLoggerWarnMock).toHaveBeenCalled();
  });

  it("detecta quando o relatório não tem as seções mínimas esperadas", async () => {
    const { validateTenderV3ProfessionalReport } = await import("@/server/infra/clients/ai-lab/operations/tender-v3");

    const validation = validateTenderV3ProfessionalReport({
      conclusao_executiva: {
        veredito_comercial: "PARTICIPAR",
      },
      alertas_de_qualidade: {
        warnings: [],
      },
    } as any);

    expect(validation.valid).toBe(false);
    expect(validation.issues.length).toBeGreaterThan(0);
    expect(validation.warnings[0]).toContain("Estrutura do relatório V3");
  });
});
