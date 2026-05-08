import { describe, expect, it } from "vitest";

import {
  buildRadarOpportunityCardPresentation,
  normalizeOpportunityObject
} from "@/components/radar/radar-utils";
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
  it("normalizes weak and vague portal object titles before card display", () => {
    expect(normalizeOpportunityObject({ rawObject: "a" })).toMatchObject({
      displayTitle: "Objeto não identificado",
      displaySubtitle: 'Termo original: "a"',
      isWeakObjectTitle: true
    });
    expect(normalizeOpportunityObject({ rawObject: "alcool" })).toMatchObject({
      displayTitle: "Material de consumo — álcool",
      displaySubtitle: "Item identificado no portal",
      normalizedObjectCategory: "material_consumo",
      isWeakObjectTitle: true
    });
    expect(normalizeOpportunityObject({ rawObject: "diversos" })).toMatchObject({
      displayTitle: "Aquisição de materiais diversos",
      displaySubtitle: "Objeto genérico informado no portal",
      normalizedObjectCategory: "materiais_diversos"
    });
    expect(normalizeOpportunityObject({ rawObject: "sabonete" }).displayTitle).toBe("Material de higiene — sabonete");
    expect(normalizeOpportunityObject({ rawObject: "caneta cor azul" }).displayTitle).toBe("Material de expediente — caneta azul");
    expect(normalizeOpportunityObject({ rawObject: "giz de cera com varias cores atoxico" }).displayTitle).toBe("Material escolar — giz de cera atóxico");
    expect(normalizeOpportunityObject({ rawObject: "pneu caminhonete/suv radial - smcc" }).displayTitle).toBe("Pneu para caminhonete/SUV");
    expect(normalizeOpportunityObject({ rawObject: "fita alta fusão" }).displayTitle).toBe("Material elétrico — fita alta fusão");
  });

  it("rejects generic one-word titles when a better description is available", () => {
    const display = normalizeOpportunityObject({
      rawObject: "material",
      itemDescription: "caneta cor azul"
    });

    expect(display.displayTitle).toBe("Material de expediente — caneta azul");
    expect(display.isWeakObjectTitle).toBe(true);
  });

  it("turns a raw opportunity into a commercial decision summary", () => {
    const presentation = buildRadarOpportunityCardPresentation(buildOpportunity());
    const internalLabels = ["Alta confiança", "Enriquecendo dados do portal", "Básico", "Edital disponível"];

    expect(["Alta prioridade", "Avaliar restrições"]).toContain(presentation.decisionLabel);
    expect(presentation.decisionReason).toContain("% de aderência ao objeto");
    expect(presentation.totalScore).toBeGreaterThanOrEqual(75);
    expect(presentation.licitaScore).toBe(presentation.totalScore);
    expect(presentation.quickScore.recommendationLabel).toBe(presentation.decisionLabel);
    expect(presentation.confidenceLabel).toMatch(/confiança/i);
    expect(presentation.scoreBreakdownTooltip).toContain("Aderência");
    expect(presentation.shortObject).toContain("Licenças SmartSheet");
    expect(presentation.displayTitle).toBe(presentation.shortObject);
    expect(presentation.commercialTags).toEqual(expect.arrayContaining(["Análise pendente"]));
    expect(presentation.commercialTags).not.toEqual(expect.arrayContaining(["SaaS", "Software", "Licença"]));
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
    expect(["Monitorar", "Fora do perfil", "Avaliar restrições"]).toContain(presentation.decisionLabel);
    expect(presentation.decisionReason).toContain("% de aderência ao objeto");
    expect(presentation.editalStatusLabel).toBe("Edital ainda não analisado");
  });

  it("does not expose raw weak portal text as the card title", () => {
    const presentation = buildRadarOpportunityCardPresentation(
      buildOpportunity({
        caseName: "a",
        objectSummary: "a",
        sourceRawText: "a"
      })
    );

    expect(presentation.displayTitle).toBe("Objeto não identificado");
    expect(presentation.displaySubtitle).toBe('Termo original: "a"');
    expect(presentation.shortObject).not.toBe("a");
    expect(presentation.decisionLabel).toBe("Monitorar");
  });
});
