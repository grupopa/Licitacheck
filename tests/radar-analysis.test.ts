import { describe, expect, it } from "vitest";

import {
  extractRadarAnalysisDocumentBundle,
  extractRadarAnalysisRunId,
  hasCompleteRadarAiLabReport,
  parsePncpAnalysisPayload,
  resolveRadarAnalysisLifecycleStatus,
  resolveRadarAnalysisReportSource,
  resolveRadarAnalysisPipelineStatus,
  shouldTreatRadarAnalysisAsCompleted
} from "@/lib/radar-analysis";

describe("radar-analysis", () => {
  it("monta o payload PNCP do processamento completo sem sequencialArquivo", () => {
    expect(parsePncpAnalysisPayload("18468041000172-1-19/2026")).toEqual({
      numeroControlePNCP: "18468041000172-1-19/2026",
      pncpId: "18468041000172",
      sequencialCompra: 19,
      ano: 2026
    });
  });

  it("preserva sequencialArquivo no processamento individual", () => {
    expect(parsePncpAnalysisPayload("18468041000172-1-19/2026", 7)).toEqual({
      numeroControlePNCP: "18468041000172-1-19/2026",
      pncpId: "18468041000172",
      sequencialCompra: 19,
      ano: 2026,
      sequencialArquivo: 7
    });
  });

  it("normaliza o pipeline status do start assíncrono", () => {
    expect(resolveRadarAnalysisPipelineStatus({ status: "processing", pipelineStatus: "PROCESSING" })).toBe("PROCESSING");
    expect(resolveRadarAnalysisLifecycleStatus({ status: "processing", pipelineStatus: "PROCESSING" })).toBe("processing");
  });

  it("normaliza a conclusão do status route para analyzed/completed", () => {
    expect(resolveRadarAnalysisPipelineStatus({ status: "completed" })).toBe("ANALYZED");
    expect(resolveRadarAnalysisLifecycleStatus({ status: "completed" })).toBe("completed");
  });

  it("não trata relatório preliminar local como conclusão final do AI Lab", () => {
    expect(
      shouldTreatRadarAnalysisAsCompleted({
        pipelineStatus: "PROCESSING",
        hasGeneratedReport: true,
      })
    ).toBe(false);
    expect(
      resolveRadarAnalysisReportSource({
        pipelineStatus: "PROCESSING",
        hasGeneratedReport: true,
      })
    ).toBe("local_preliminary");
    expect(
      resolveRadarAnalysisLifecycleStatus({
        pipelineStatus: "PROCESSING",
        hasGeneratedReport: true,
      })
    ).toBe("completed_preliminary");
  });

  it("trata metadados terminais do AI Lab como conclusão completa", () => {
    expect(
      shouldTreatRadarAnalysisAsCompleted({
        pipelineStatus: "PROCESSING",
        analysisDocumentBundle: {
          analyzedDocuments: [{ name: "termo.pdf" }]
        }
      })
    ).toBe(true);
    expect(
      resolveRadarAnalysisReportSource({
        pipelineStatus: "PROCESSING",
        analysisDocumentBundle: {
          analyzedDocuments: [{ name: "termo.pdf" }]
        }
      })
    ).toBe("ai_lab");
    expect(
      resolveRadarAnalysisLifecycleStatus({
        pipelineStatus: "PROCESSING",
        analysisDocumentBundle: {
          analyzedDocuments: [{ name: "termo.pdf" }]
        }
      })
    ).toBe("completed");
  });

  it("recupera aiLabAnalysisRunId do raw response quando o campo principal não veio preenchido", () => {
    expect(
      extractRadarAnalysisRunId({
        aiLabRawResponse: {
          analysisRunId: "run_123"
        }
      })
    ).toBe("run_123");

    expect(
      extractRadarAnalysisRunId({
        aiLabRawResponse: {
          result: {
            analysisRunId: "run_nested"
          }
        }
      })
    ).toBe("run_nested");
  });

  it("extrai analysisDocumentBundle do professionalReport quando o raw top-level não traz o bundle", () => {
    expect(
      extractRadarAnalysisDocumentBundle({
        professionalReport: {
          analysisDocumentBundle: {
            documents: [{ fileName: "TR.pdf" }]
          }
        }
      })
    ).toEqual({
      documents: [{ fileName: "TR.pdf" }]
    });
  });

  it("marca PDF como disponível quando já existe runId ou relatório profissional persistido", () => {
    expect(
      hasCompleteRadarAiLabReport({
        analysisRunId: "run_abc"
      })
    ).toBe(true);

    expect(
      hasCompleteRadarAiLabReport({
        professionalReport: {
          titulo_relatorio: "Relatório"
        }
      })
    ).toBe(true);
  });
});