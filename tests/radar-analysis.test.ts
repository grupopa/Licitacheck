import { describe, expect, it } from "vitest";

import {
  extractRadarAnalysisDocumentBundle,
  extractRadarAnalysisRunId,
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

  it("trata análise preliminar local como conclusão parcial do pipeline", () => {
    expect(
      shouldTreatRadarAnalysisAsCompleted({
        pipelineStatus: "PROCESSING",
        hasAnalysisSnapshot: true,
      })
    ).toBe(true);
    expect(
      resolveRadarAnalysisReportSource({
        pipelineStatus: "PROCESSING",
        hasAnalysisSnapshot: true,
      })
    ).toBe("local_preliminary");
    expect(
      resolveRadarAnalysisLifecycleStatus({
        pipelineStatus: "PROCESSING",
        hasAnalysisSnapshot: true,
      })
    ).toBe("completed_preliminary");
  });

  it("trata metadados terminais do AI Lab como conclusão completa", () => {
    expect(
      shouldTreatRadarAnalysisAsCompleted({
        pipelineStatus: "PROCESSING",
        hasAnalysisSnapshot: true,
      })
    ).toBe(true);
    expect(
      resolveRadarAnalysisReportSource({
        pipelineStatus: "PROCESSING",
        hasAnalysisSnapshot: true,
      })
    ).toBe("local_preliminary");
    expect(
      resolveRadarAnalysisLifecycleStatus({
        pipelineStatus: "PROCESSING",
        hasAnalysisSnapshot: true,
      })
    ).toBe("completed_preliminary");
  });

  it("recupera aiLabAnalysisRunId do raw response quando o campo principal não veio preenchido", () => {
    expect(
      extractRadarAnalysisRunId({
        analysisRunId: "run_123"
      })
    ).toBe("run_123");

    expect(
      extractRadarAnalysisRunId({
        analysisRunId: "run_nested"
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
});