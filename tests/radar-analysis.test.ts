import { describe, expect, it } from "vitest";

import {
  parsePncpAnalysisPayload,
  resolveRadarAnalysisLifecycleStatus,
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

  it("trata relatório salvo como estado terminal mesmo com pipeline ainda em processing", () => {
    expect(
      shouldTreatRadarAnalysisAsCompleted({
        pipelineStatus: "PROCESSING",
        hasGeneratedReport: true,
      })
    ).toBe(true);
  });

  it("trata metadados terminais do AI Lab como conclusão mesmo sem analysisRunId no campo principal", () => {
    expect(
      shouldTreatRadarAnalysisAsCompleted({
        pipelineStatus: "PROCESSING",
        analysisDocumentBundle: {
          analyzedDocuments: [{ name: "termo.pdf" }]
        }
      })
    ).toBe(true);
  });
});