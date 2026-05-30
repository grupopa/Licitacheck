import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const logger = {
    child: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
  logger.child.mockReturnValue(logger);

  return {
    logger,
  };
});

vi.mock("@/server/logging/logger", () => ({
  logger: mocks.logger,
}));

vi.mock("@/server/config/env", () => ({
  serverEnv: {
    AI_LAB_BASE_URL: "https://ai-lab.test",
    AI_LAB_ADMIN_KEY: "admin-key",
    AI_LAB_CHAT_TIMEOUT_MS: 30_000,
  },
}));

describe("ai-lab-client professional integration", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
    mocks.logger.child.mockReturnValue(mocks.logger);
    mocks.logger.info.mockReset();
    mocks.logger.warn.mockReset();
    mocks.logger.error.mockReset();
  });

  it("adapta professionalReport para AiReportInsight com decisão robusta", async () => {
    const { adaptAiLabToReportInsight } = await import("@/server/services/ai/ai-lab-client");

    const insight = adaptAiLabToReportInsight(
      {
        analysisRunId: "run-123",
        pdfAvailable: true,
        professionalReport: {
          conclusao_executiva: "Recomendamos não participar por cláusula restritiva impeditiva.",
          decisao_final: {
            decisao: "NAO_PARTICIPAR",
          },
          pontos_criticos: ["Exigência técnica incompatível com o objeto social."],
          proximos_passos: ["Avaliar impugnação administrativa."],
        },
      },
      "analysis-1"
    );

    expect(insight.model).toBe("ai-lab");
    expect(insight.finalDecision?.decision).toBe("NAO_PRIORIZAR");
    expect(insight.aiLabAnalysisRunId).toBe("run-123");
    expect(insight.aiLabPdfAvailable).toBe(true);
    expect(insight.nextSteps).toContain("Avaliar impugnação administrativa.");
  });

  it("mantém fallback legado quando resposta vem sem professionalReport", async () => {
    const { adaptAiLabToReportInsight } = await import("@/server/services/ai/ai-lab-client");

    const insight = adaptAiLabToReportInsight(
      {
        decision: "PARTICIPAR_COM_ATENCAO",
        confidence: 0.73,
        viabilityScore: 0.65,
        nivelRisco: "MODERADO",
        conclusaoExecutiva: "Participar com cautela.",
        condicaoCritica: "Exigência técnica pede revisão.",
        atratividade: "Mercado atrativo.",
        escopoReal: "Fornecimento parcelado.",
        riscoCentral: "Prazo reduzido.",
        descricaoRiscoCentral: "Prazo pode afetar documentação.",
        analiseComercial: "Margem moderada.",
        faixaRecomendadaProposta: "Abaixo da mediana do mercado.",
        parecerFinal: "Participar com cautela.",
      },
      "analysis-legacy"
    );

    expect(insight.finalDecision?.decision).toBe("PARTICIPAR_COM_ATENCAO");
    expect(insight.executiveSummary).toContain("Participar com cautela");
    expect(insight.aiLabRawResponse).toBeTruthy();
  });

  it("baixa PDF via GET por analysisRunId quando disponível", async () => {
    const pdfBytes = Buffer.from("%PDF-1.7\n%%EOF");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(pdfBytes, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const { downloadAiLabEditalReportPdf } = await import("@/server/services/ai/ai-lab-client");

    const result = await downloadAiLabEditalReportPdf({
      apiKey: "user-key",
      analysisId: "analysis-pdf",
      analysisRunId: "run-ok",
    });

    expect(result).not.toBeNull();
    expect(result?.content.byteLength).toBe(pdfBytes.byteLength);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/api/analyze-edital/history/run-ok/report.pdf");
    expect(options.method).toBe("GET");
  });

  it("faz fallback para POST com payload quando GET falha", async () => {
    const pdfBytes = Buffer.from("%PDF-1.7\n1 0 obj\n%%EOF");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("not found", { status: 404 }))
      .mockResolvedValueOnce(new Response(pdfBytes, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const { downloadAiLabEditalReportPdf } = await import("@/server/services/ai/ai-lab-client");

    const result = await downloadAiLabEditalReportPdf({
      apiKey: "user-key",
      analysisId: "analysis-post-fallback",
      analysisRunId: "run-missing",
      rawResponse: { professionalReport: { resumo: "ok" } },
    });

    expect(result).not.toBeNull();
    expect(result?.content.byteLength).toBe(pdfBytes.byteLength);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [firstUrl, firstOptions] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(firstUrl).toContain("/api/analyze-edital/history/run-missing/report.pdf");
    expect(firstOptions.method).toBe("GET");

    const [secondUrl, secondOptions] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(secondUrl).toContain("/api/analyze-edital/report.pdf");
    expect(secondOptions.method).toBe("POST");
  });
});
