import { describe, expect, it } from "vitest";

import { buildCanonicalFinalDecisionFromAssessment } from "@/lib/final-decision";
import { buildAnalysisSnapshot } from "@/server/services/analysis-snapshot-service";
import type { AnalysisDetail } from "@/types/domain";

function baseOpportunityAnalysis(overrides: Partial<AnalysisDetail> = {}) {
  return {
    id: "analysis-1",
    userId: "user-1",
    kind: "OPPORTUNITY_SCOUT",
    caseName: "Pregao PNCP",
    agency: "Prefeitura Teste",
    editalNumber: "001/2026",
    sessionDate: new Date("2026-05-01T12:00:00.000Z"),
    competitorCnpj: null,
    notes: null,
    sourceReferences: [],
    status: "OPEN",
    overallRisk: "MEDIUM",
    companyCheck: null,
    opportunityAssessment: {
      id: "assessment-1",
      analysisId: "analysis-1",
      procurementObject: "Aquisicao de notebooks",
      procurementContext: "Pre-analise PNCP",
      competitionLevel: "MANUAL_REVIEW",
      competitionSummary: "Concorrencia pendente de validacao documental.",
      executiveStatus: "PRIORIZAR",
      commercialScore: 82,
      commercialRecommendation: "Participar com base nos dados estruturados.",
      pricingPositioningSummary: "Valor estimado disponivel.",
      marketSourceSummary: "Fonte primaria PNCP.",
      estimatedTotalValueCents: 10000000,
      itemsSnapshot: [],
      pricingInsights: [],
      clarificationPoints: [],
      impugnationPoints: [],
      strategyActions: [
        "analysis_stage:failed_enrichment",
        "Edital não enriquecido.",
        "Decisão preservada com base nos dados estruturados."
      ],
      requiredDocumentHighlights: [],
      technicalQualificationNote: "Documento pendente.",
      submissionMethod: "UNKNOWN",
      submissionUrl: null,
      submissionEmail: null,
      submissionInstructions: null,
      createdAt: new Date("2026-04-26T12:00:00.000Z"),
      updatedAt: new Date("2026-04-26T12:00:00.000Z")
    },
    publicSourceChecks: [],
    uploadedDocuments: [],
    editalFiles: [],
    extractedRequirements: [],
    analysisSnapshots: [],
    editalRawExtractions: [],
    editalParsedDocuments: [],
    editalAnalysisRuns: [],
    documentIngestionJobs: [],
    assistantMessages: [],
    chatSessions: [],
    createdAt: new Date("2026-04-26T12:00:00.000Z"),
    updatedAt: new Date("2026-04-26T12:00:00.000Z"),
    user: null,
    ...overrides
  } as unknown as AnalysisDetail;
}

describe("canonical final decision", () => {
  it("builds the public decision from OpportunityAssessment", () => {
    const decision = buildCanonicalFinalDecisionFromAssessment(
      baseOpportunityAnalysis().opportunityAssessment,
      {
        agency: "Prefeitura Teste",
        sessionDate: "2026-05-01T12:00:00.000Z"
      }
    );

    expect(decision.decision).toBe("PARTICIPAR");
    expect(decision.summary).toBe("Participar com base nos dados estruturados.");
    expect(decision.attentionPoints).toContain("Edital não enriquecido.");
    expect(decision.attentionPoints).not.toContain("analysis_stage:failed_enrichment");
  });

  it("uses NAO_PARTICIPAR instead of leaving an implicit analysis limbo when no assessment exists", () => {
    const decision = buildCanonicalFinalDecisionFromAssessment(null);

    expect(decision.decision).toBe("NAO_PARTICIPAR");
  });

  it("keeps the OpportunityAssessment decision in report snapshots during partial document enrichment", () => {
    const snapshot = buildAnalysisSnapshot(baseOpportunityAnalysis());

    expect(snapshot.opportunity?.finalDecision?.decision).toBe("PARTICIPAR");
    expect(snapshot.opportunity?.finalDecision?.attentionPoints).toContain(
      "Decisão preservada com base nos dados estruturados."
    );
  });

  it("derives a conservative deterministic fallback when report snapshot has no OpportunityAssessment", () => {
    const snapshot = buildAnalysisSnapshot(
      baseOpportunityAnalysis({
        opportunityAssessment: null
      })
    );

    expect(snapshot.opportunity?.finalDecision?.decision).toBe("NAO_PARTICIPAR");
  });
});
