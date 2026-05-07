import { describe, expect, it } from "vitest";

import { buildRadarOpportunityCardPresentation } from "@/components/radar/radar-utils";
import type { RadarOpportunity } from "@/components/radar/radar-types";

function buildOpportunity(overrides: Partial<RadarOpportunity> = {}): RadarOpportunity {
  return {
    numeroControlePncp: "123",
    source: "PNCP",
    confidence: "HIGH",
    procurementNumber: null,
    publicBiddingLabel: null,
    publicBiddingNumber: null,
    publicBiddingYear: null,
    publicBiddingModality: "Dispensa Eletronica",
    publicBiddingType: null,
    publicBiddingIdentitySource: null,
    publicBiddingIdentityConfidence: null,
    pncpControlNumber: null,
    pncpVisibleTitle: null,
    caseName: "Licenças SmartSheet SaaS",
    agency: "Prefeitura",
    uf: "GO",
    city: "Goiânia",
    profileFitScore: 91,
    profileFitTier: "HIGH",
    profileFitReasons: ["Objeto aderente ao perfil informado."],
    aiRelevanceScore: null,
    aiRelevanceJustification: null,
    historySignalScore: null,
    historySignalReasons: null,
    decisionConfidence: 0.91,
    decisionAction: "PRIORIZAR",
    decisionReasons: ["Boa aderência e prazo confortável."],
    decisionAudit: null,
    modality: "Dispensa",
    objectSummary:
      "Contratação de empresa especializada para disponibilização de licenças de uso da plataforma SmartSheet, em modelo SaaS, pelo período de 12 meses.",
    estimatedValue: 29719.4,
    publishedAt: null,
    openingAt: null,
    closingAt: "2099-05-10T11:00:00.000Z",
    status: null,
    pncpUrl: "https://pncp.gov.br",
    sourceUrl: null,
    sourceRawText: null,
    externalProcessNumber: null,
    externalPortalName: null,
    editalAvailable: true,
    possibleDuplicateOf: null,
    duplicateCandidate: false,
    duplicateReason: null,
    duplicateScore: null,
    portalStatus: "PENDING",
    portalSourceName: null,
    portalSourceUrl: null,
    portalRawMetadata: null,
    portalEnrichedAt: null,
    enrichmentCandidate: null,
    enrichmentError: null,
    normalizedItemCount: 0,
    normalizedItemsEstimatedTotalValue: null,
    normalizedItemsQuality: null,
    processingStage: "BASIC",
    lastProcessedAt: null,
    processUrl: null,
    analysisStatus: "NOT_ANALYZED",
    analysisId: null,
    ...overrides
  };
}

describe("radar opportunity card presentation", () => {
  it("turns a raw opportunity into a commercial decision summary", () => {
    const presentation = buildRadarOpportunityCardPresentation(buildOpportunity());
    const internalLabels = ["Alta confiança", "Enriquecendo dados do portal", "Básico", "Edital disponível"];

    expect(presentation.decisionLabel).toBe("PARTICIPAR");
    expect(presentation.decisionReason).toContain("91% aderente");
    expect(presentation.shortObject).toContain("Licenças SmartSheet");
    expect(presentation.commercialTags).toEqual(expect.arrayContaining(["SaaS", "Software", "Licença"]));
    expect([...presentation.commercialTags, ...presentation.hiddenCommercialTags]).not.toEqual(
      expect.arrayContaining(internalLabels)
    );
  });

  it("uses safe fallbacks when commercial data is incomplete", () => {
    const presentation = buildRadarOpportunityCardPresentation(
      buildOpportunity({
        publicBiddingModality: null,
        modality: null,
        city: null,
        uf: null,
        estimatedValue: null,
        closingAt: null,
        profileFitScore: null,
        aiRelevanceScore: null,
        decisionConfidence: null,
        decisionAction: null,
        objectSummary: ""
      })
    );

    expect(presentation.opportunityTypeLabel).toBe("Tipo não identificado");
    expect(presentation.locationLabel).toBe("Local não informado");
    expect(presentation.deadlineLabel).toBe("Prazo não identificado");
    expect(presentation.decisionLabel).toBe("ANALISAR");
    expect(presentation.decisionReason).toContain("Aderência pendente");
  });
});
