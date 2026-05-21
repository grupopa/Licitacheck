import { describe, expect, it } from "vitest";

import { parseReportSnapshot, readAiInsightFromSnapshot } from "@/lib/report-snapshot";

describe("report snapshot helpers", () => {
  it("reads AI insight from a persisted report snapshot", () => {
    const snapshot = {
      summary: "Resumo determinístico.",
      statusCounts: {
        COMPLIANT: 2,
        PARTIALLY_COMPLIANT: 1,
        NON_COMPLIANT: 1,
        MANUAL_REVIEW: 3
      },
      criticalFindings: ["Achado 1"],
      missingDocuments: ["FGTS"],
      manualReviewItems: ["Atestado técnico"],
      expiredItems: [],
      opportunity: {
        procurementObject: "Aquisicao de notebooks corporativos",
        procurementContext: "Entrega em ate 15 dias.",
        competitionLevel: "HIGH" as const,
        competitionSummary: "Historico forte de disputa.",
        pricingHighlights: [],
        clarificationTitles: [],
        impugnationTitles: [],
        strategyActions: [],
        requiredDocumentHighlights: [],
        objectDiagnostics: {
          readabilityLevel: "HIGH" as const,
          clarityScore: 82,
          summary: "Objeto com boa legibilidade comercial.",
          strengths: ["Verbo de contratacao identificado."],
          risks: [],
          recommendedActions: ["Usar o objeto como ancora de busca."]
        },
        sectionAnalyses: [
          {
            section: "Objeto",
            confidence: 0.88,
            summary: "Objeto bem delimitado.",
            evidence: ["Aquisicao de notebooks corporativos"]
          }
        ]
      },
      aiInsight: {
        provider: "ollama" as const,
        model: "qwen2.5:7b",
        generatedAt: "2026-03-18T18:00:00.000Z",
        executiveSummary: "Resumo assistido.",
        criticalFindings: ["Ponto 1"],
        manualReviewFocus: ["Ponto 2"],
        appealSupportPoints: ["Ponto 3"],
        nextSteps: ["Ponto 4"],
        cautionNote: "Saída assistiva."
      }
    };

    const parsed = parseReportSnapshot(snapshot);

    expect(parsed?.summary).toBe("Resumo determinístico.");
    expect(parsed?.opportunity?.objectDiagnostics?.readabilityLevel).toBe("HIGH");
    expect(readAiInsightFromSnapshot(snapshot)?.executiveSummary).toBe(
      "Resumo assistido."
    );
  });

  it("returns null for invalid snapshots", () => {
    expect(parseReportSnapshot({ foo: "bar" })).toBeNull();
    expect(readAiInsightFromSnapshot({ foo: "bar" })).toBeNull();
  });

  it("reads raw aiInsight when the outer snapshot is partially invalid", () => {
    const snapshot = {
      summary: "Resumo determinístico.",
      statusCounts: {
        COMPLIANT: 2,
        PARTIALLY_COMPLIANT: 1,
        NON_COMPLIANT: 1,
        MANUAL_REVIEW: 3
      },
      criticalFindings: ["Achado 1"],
      missingDocuments: ["FGTS"],
      manualReviewItems: ["Atestado técnico"],
      expiredItems: [],
      opportunity: {
        procurementObject: "Aquisicao de notebooks corporativos",
        procurementContext: "Entrega em ate 15 dias.",
        competitionLevel: "HIGH" as const,
        competitionSummary: "Historico forte de disputa.",
        pricingHighlights: [],
        clarificationTitles: [],
        impugnationTitles: [],
        strategyActions: [],
        requiredDocumentHighlights: [],
        objectDiagnostics: {
          readabilityLevel: "HIGH" as const,
          clarityScore: 82,
          summary: "Objeto com boa legibilidade comercial.",
          strengths: ["Verbo de contratacao identificado."],
          risks: [],
          recommendedActions: ["Usar o objeto como ancora de busca."]
        },
        sectionAnalyses: [
          {
            section: "Objeto",
            confidence: 0.88,
            summary: "Objeto bem delimitado.",
            evidence: ["Aquisicao de notebooks corporativos"]
          }
        ]
      },
      aiInsight: {
        provider: "openai" as const,
        model: "ai-lab",
        generatedAt: "2026-03-18T18:00:00.000Z",
        executiveSummary: "Resumo profissional do AI Lab.",
        criticalFindings: ["Ponto 1"],
        manualReviewFocus: ["Ponto 2"],
        appealSupportPoints: ["Ponto 3"],
        nextSteps: ["Ponto 4"],
        cautionNote: "Saída assistiva.",
        aiLabProfessionalReport: {
          titulo_relatorio: "Relatório profissional"
        }
      }
    } as const;

    const invalidOuterSnapshot = {
      ...snapshot,
      opportunity: {
        ...snapshot.opportunity,
        competitionLevel: "INVALID"
      }
    };

    expect(parseReportSnapshot(invalidOuterSnapshot)).toBeNull();
    expect(readAiInsightFromSnapshot(invalidOuterSnapshot)?.executiveSummary).toBe(
      "Resumo profissional do AI Lab."
    );
    expect(readAiInsightFromSnapshot(invalidOuterSnapshot)?.aiLabProfessionalReport).toEqual({
      titulo_relatorio: "Relatório profissional"
    });
  });

  it("accepts persisted aiInsight when fullReport was saved as an empty string", () => {
    const snapshot = {
      summary: "Resumo determinístico.",
      statusCounts: {
        COMPLIANT: 0,
        PARTIALLY_COMPLIANT: 0,
        NON_COMPLIANT: 0,
        MANUAL_REVIEW: 0
      },
      criticalFindings: [],
      missingDocuments: [],
      manualReviewItems: [],
      expiredItems: [],
      opportunity: null,
      aiInsight: {
        provider: "openai" as const,
        model: "ai-lab",
        generatedAt: "2026-03-18T18:00:00.000Z",
        executiveSummary: "Resumo profissional do AI Lab.",
        fullReport: "",
        criticalFindings: [],
        manualReviewFocus: [],
        appealSupportPoints: [],
        nextSteps: [],
        cautionNote: "Saída assistiva.",
        aiLabProfessionalReport: {
          titulo_relatorio: "Relatório profissional"
        }
      }
    };

    expect(readAiInsightFromSnapshot(snapshot)?.executiveSummary).toBe(
      "Resumo profissional do AI Lab."
    );
    expect(readAiInsightFromSnapshot(snapshot)?.fullReport).toBeUndefined();
    expect(readAiInsightFromSnapshot(snapshot)?.aiLabProfessionalReport).toEqual({
      titulo_relatorio: "Relatório profissional"
    });
  });
});
