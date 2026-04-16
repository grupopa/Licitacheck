import { describe, expect, it } from "vitest";

import { buildReportSnapshot } from "@/server/services/report-service";

describe("buildReportSnapshot", () => {
  it("does not classify expired matched documents as missing documents", () => {
    const snapshot = buildReportSnapshot({
      id: "analysis-1",
      userId: "user-1",
      kind: "COMPETITOR_REVIEW",
      caseName: "Caso teste",
      agency: "Orgao teste",
      editalNumber: "PE 001/2026",
      sessionDate: new Date("2026-03-28T14:00:00.000Z"),
      opportunityPipelineStage: null,
      opportunityRejectedAt: null,
      competitorCnpj: "12345678000195",
      sourceReferences: [],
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
          description: "FGTS valido",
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
    expect(snapshot.summary).toContain("possivel inconsistencia documental");
  });

  it("builds an opportunity snapshot when the analysis is an opportunity scout", () => {
    const snapshot = buildReportSnapshot({
      id: "analysis-2",
      userId: "user-1",
      kind: "OPPORTUNITY_SCOUT",
      caseName: "Leitura PE notebooks",
      agency: "Orgao teste",
      editalNumber: "PE 014/2026",
      sessionDate: new Date("2026-03-28T14:00:00.000Z"),
      opportunityPipelineStage: "EM_TRIAGEM",
      opportunityRejectedAt: null,
      competitorCnpj: null,
      sourceReferences: [],
      notes: null,
      status: "PENDING_REVIEW",
      overallRisk: "MEDIUM",
      createdAt: new Date(),
      updatedAt: new Date(),
      companyCheck: null,
      opportunityAssessment: {
        id: "opp-1",
        analysisId: "analysis-2",
        procurementObject: "Aquisicao de notebooks corporativos",
        procurementContext: "Entrega em ate 15 dias.",
        competitionLevel: "HIGH",
        competitionSummary: "Historico local sugere disputa forte.",
        executiveStatus: "ENTRAR_COM_CAUTELA",
        commercialScore: 61,
        commercialRecommendation:
          "Entrada viavel com disciplina comercial, desde que a documentacao critica seja fechada cedo.",
        pricingPositioningSummary:
          "A melhor amostra atual sugere faixa unitaria entre R$ 3.500,00 e R$ 4.200,00.",
        marketSourceSummary:
          "A leitura usa amostras reais recentes do PNCP e fallback local apenas onde a base oficial ainda e insuficiente.",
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
            familyKey: "notebooks_e_computadores",
            familyLabel: "Notebooks e computadores corporativos",
            familyAliases: ["hardware de escritorio"],
            familyConfidence: 0.84,
            competitionLevel: "HIGH",
            averagePublishedSuppliers: 8,
            averageUnitPriceCents: 390000,
            priceRangeMinCents: 350000,
            priceRangeMaxCents: 420000,
            estimatedTotalPriceCents: 1560000,
            referenceCount: 3,
            homologatedReferenceCount: 2,
            ataReferenceCount: 1,
            contractReferenceCount: 2,
            matchedItemLabel: "Notebook corporativo",
            lastReferenceDate: "2026-03-18",
            officialSourceUrl: "https://pncp.gov.br/app/editais/123/2026/1",
            recentReferences: ["Ata similar com disputa nacional."],
            summary: "Disputa forte e alta sensibilidade a preco.",
            confidence: 0.84,
            source: "mock_catalog"
          }
        ],
        clarificationPoints: [
          {
            title: "Marca sem equivalencia clara",
            description: "O texto menciona marca e modelo.",
            severity: "attention",
            suggestedAction: "Pedir criterio objetivo de equivalencia.",
            legalBasis: "Competitividade e isonomia."
          }
        ],
        impugnationPoints: [
          {
            title: "Exigencia potencialmente restritiva",
            description: "A marca aparece sem abertura tecnica.",
            severity: "critical",
            suggestedAction: "Avaliar impugnacao.",
            legalBasis: "Especificacao sem direcionamento indevido."
          }
        ],
        strategyActions: ["Validar margem e estoque antes da proposta."],
        requiredDocumentHighlights: ["Atestado de capacidade tecnica"],
        technicalQualificationNote: "Atestado merece atencao.",
        createdAt: new Date(),
        updatedAt: new Date()
      },
      publicSourceChecks: [],
      uploadedDocuments: [
        {
          id: "doc-edital",
          analysisId: "analysis-2",
          originalName: "edital.pdf",
          storagePath: "/tmp/edital.pdf",
          mimeType: "application/pdf",
          bucket: "EDITAL",
          category: "EDITAL",
          extractionStatus: "EXTRACTED",
          classificationConfidence: 0.9,
          extractedText:
            "OBJETO: Aquisicao de notebooks corporativos. Data de abertura 28/03/2026 14:00. Prazo de entrega em ate 15 dias.",
          parsedIssueDate: null,
          parsedExpiryDate: null,
          unreadable: false,
          fileSizeBytes: 1024,
          notes: null,
          uploadedAt: new Date(),
          updatedAt: new Date()
        },
        {
          id: "doc-tr",
          analysisId: "analysis-2",
          originalName: "termo.pdf",
          storagePath: "/tmp/termo.pdf",
          mimeType: "application/pdf",
          bucket: "TERMO_REFERENCIA",
          category: "TERMO_REFERENCIA",
          extractionStatus: "EXTRACTED",
          classificationConfidence: 0.92,
          extractedText:
            "Item 1 - Notebook corporativo. Quantidade: 4 unidades. Prazo de entrega em ate 15 dias.",
          parsedIssueDate: null,
          parsedExpiryDate: null,
          unreadable: false,
          fileSizeBytes: 2048,
          notes: null,
          uploadedAt: new Date(),
          updatedAt: new Date()
        }
      ],
      generatedReports: [],
      extractedRequirements: []
    });

    expect(snapshot.reportKind).toBe("OPPORTUNITY_SCOUT");
    expect(snapshot.opportunity?.procurementObject).toContain("notebooks");
    expect(snapshot.opportunity?.executiveStatus).toBe("ENTRAR_COM_CAUTELA");
    expect(snapshot.opportunity?.commercialScore).toBe(61);
    expect(snapshot.opportunity?.commercialRecommendation).toContain("Entrada viavel");
    expect(snapshot.opportunity?.marketSourceSummary).toContain("PNCP");
    expect(snapshot.opportunity?.objectDiagnostics?.clarityScore).toBeGreaterThan(50);
    expect(snapshot.opportunity?.sectionAnalyses?.some((item) => item.section === "Objeto")).toBe(
      true
    );
    expect(snapshot.criticalFindings).toContain("Exigencia potencialmente restritiva");
    expect(snapshot.summary).toContain("Score comercial preliminar 61/100");
  });
});
