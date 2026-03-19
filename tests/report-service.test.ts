import { describe, expect, it } from "vitest";

import { buildReportSnapshot } from "@/server/services/report-service";

describe("buildReportSnapshot", () => {
  it("does not classify expired matched documents as missing documents", () => {
    const snapshot = buildReportSnapshot({
      id: "analysis-1",
      userId: "user-1",
      kind: "COMPETITOR_REVIEW",
      caseName: "Caso teste",
      agency: "Órgão teste",
      editalNumber: "PE 001/2026",
      sessionDate: new Date("2026-03-28T14:00:00.000Z"),
      competitorCnpj: "12345678000195",
      notes: null,
      status: "PENDING_REVIEW",
      overallRisk: "HIGH",
      createdAt: new Date(),
      updatedAt: new Date(),
      companyCheck: null,
      opportunityAssessment: null,
      publicSourceChecks: [],
      uploadedDocuments: [],
      generatedReports: [],
      extractedRequirements: [
        {
          id: "req-1",
          analysisId: "analysis-1",
          category: "REGULARIDADE_FISCAL_TRABALHISTA",
          title: "FGTS",
          description: "FGTS válido",
          sourceSection: "8.2.2",
          sourceExcerpt: "FGTS",
          isRequired: true,
          confidence: 0.9,
          manualEdited: false,
          status: "REVIEWED",
          createdAt: new Date(),
          updatedAt: new Date(),
          requirementMatch: {
            id: "match-1",
            analysisId: "analysis-1",
            requirementId: "req-1",
            status: "NON_COMPLIANT",
            matchedDocumentIds: ["doc-1"],
            explanation: "Documento vencido.",
            confidenceScore: 0.9,
            warnings: ["Possible expired document relative to session date."],
            lastEvaluatedAt: new Date(),
            createdAt: new Date(),
            updatedAt: new Date()
          }
        }
      ]
    });

    expect(snapshot.reportKind).toBe("COMPETITOR_REVIEW");
    expect(snapshot.missingDocuments).toEqual([]);
    expect(snapshot.expiredItems).toEqual(["FGTS"]);
    expect(snapshot.summary).toContain("possível inconsistência documental");
  });

  it("builds an opportunity snapshot when the analysis is an opportunity scout", () => {
    const snapshot = buildReportSnapshot({
      id: "analysis-2",
      userId: "user-1",
      kind: "OPPORTUNITY_SCOUT",
      caseName: "Leitura PE notebooks",
      agency: "Órgão teste",
      editalNumber: "PE 014/2026",
      sessionDate: new Date("2026-03-28T14:00:00.000Z"),
      competitorCnpj: null,
      notes: null,
      status: "PENDING_REVIEW",
      overallRisk: "MEDIUM",
      createdAt: new Date(),
      updatedAt: new Date(),
      companyCheck: null,
      opportunityAssessment: {
        id: "opp-1",
        analysisId: "analysis-2",
        procurementObject: "Aquisição de notebooks corporativos",
        procurementContext: "Entrega em até 15 dias.",
        competitionLevel: "HIGH",
        competitionSummary: "Histórico local sugere disputa forte.",
        estimatedTotalValueCents: 1560000,
        itemsSnapshot: [
          {
            itemLabel: "Notebook corporativo",
            quantity: 4,
            unit: "unidades",
            confidence: 0.8,
            notes: ["Quantidade identificada."]
          }
        ],
        pricingInsights: [
          {
            itemTitle: "Notebook corporativo",
            familyKey: "notebooks_corporativos",
            familyLabel: "Notebooks corporativos",
            competitionLevel: "HIGH",
            averagePublishedSuppliers: 8,
            averageUnitPriceCents: 390000,
            priceRangeMinCents: 350000,
            priceRangeMaxCents: 420000,
            estimatedTotalPriceCents: 1560000,
            referenceCount: 3,
            matchedItemLabel: "Notebook corporativo",
            lastReferenceDate: "2026-03-18",
            officialSourceUrl: "https://pncp.gov.br/app/editais/123/2026/1",
            recentReferences: ["Ata similar com disputa nacional."],
            summary: "Disputa forte e alta sensibilidade a preço.",
            confidence: 0.84,
            source: "mock_catalog"
          }
        ],
        clarificationPoints: [
          {
            title: "Marca sem equivalência clara",
            description: "O texto menciona marca e modelo.",
            severity: "attention",
            suggestedAction: "Pedir critério objetivo de equivalência.",
            legalBasis: "Competitividade e isonomia."
          }
        ],
        impugnationPoints: [
          {
            title: "Exigência potencialmente restritiva",
            description: "A marca aparece sem abertura técnica.",
            severity: "critical",
            suggestedAction: "Avaliar impugnação.",
            legalBasis: "Especificação sem direcionamento indevido."
          }
        ],
        strategyActions: ["Validar margem e estoque antes da proposta."],
        requiredDocumentHighlights: ["Atestado de capacidade técnica"],
        technicalQualificationNote: "Atestado merece atenção.",
        createdAt: new Date(),
        updatedAt: new Date()
      },
      publicSourceChecks: [],
      uploadedDocuments: [],
      generatedReports: [],
      extractedRequirements: []
    });

    expect(snapshot.reportKind).toBe("OPPORTUNITY_SCOUT");
    expect(snapshot.opportunity?.procurementObject).toContain("notebooks");
    expect(snapshot.criticalFindings).toContain("Exigência potencialmente restritiva");
    expect(snapshot.summary).toContain("pedido de esclarecimento");
  });
});
