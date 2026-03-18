import { describe, expect, it } from "vitest";

import { buildReportSnapshot } from "@/server/services/report-service";

describe("buildReportSnapshot", () => {
  it("does not classify expired matched documents as missing documents", () => {
    const snapshot = buildReportSnapshot({
      id: "analysis-1",
      userId: "user-1",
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

    expect(snapshot.missingDocuments).toEqual([]);
    expect(snapshot.expiredItems).toEqual(["FGTS"]);
    expect(snapshot.summary).toContain("possível inconsistência documental");
  });
});
