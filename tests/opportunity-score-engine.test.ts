import { describe, expect, it } from "vitest";

import { normalizeOpportunityObject } from "@/components/radar/radar-utils";
import {
  buildOpportunityQuickScore,
  buildOpportunityScoreUserProfile
} from "@/src/lib/opportunities/scoring";
import type {
  OpportunityScoreInput,
  OpportunityScoreUserProfile
} from "@/src/lib/opportunities/scoring";

const now = new Date("2026-05-07T12:00:00.000Z");

const tiProfile = buildOpportunityScoreUserProfile({
  businessSegments: ["TI", "Software", "Hardware"],
  positiveKeywords: [
    "software",
    "sistema",
    "plataforma",
    "licença",
    "backup",
    "storage",
    "servidor",
    "firewall",
    "antivírus",
    "endpoint",
    "Microsoft",
    "Google Workspace",
    "suporte técnico",
    "infraestrutura",
    "rede"
  ],
  negativeKeywords: [
    "alimento",
    "medicamento",
    "limpeza",
    "obra",
    "pneu",
    "sabonete",
    "álcool",
    "papelaria",
    "caneta"
  ],
  preferredTicketMin: 10_000,
  preferredStates: ["GO", "SP", "MG"]
});

const cleaningProfile = buildOpportunityScoreUserProfile({
  businessSegments: ["Material de limpeza", "Higiene", "Consumo"],
  positiveKeywords: ["sabonete", "álcool", "papel higiênico", "limpeza", "higiene"],
  negativeKeywords: ["software", "servidor", "firewall", "licença"],
  preferredStates: ["GO"]
});

function buildScoreInput(
  rawObject: string,
  overrides: Partial<OpportunityScoreInput> = {}
): OpportunityScoreInput {
  const objectDisplay = normalizeOpportunityObject({
    rawObject,
    fullObject: overrides.fullObject,
    itemDescription: overrides.itemDescription,
    lotDescription: overrides.lotDescription,
    portalSummary: overrides.portalSummary,
    category: overrides.category
  });
  const objectText = [
    objectDisplay.displayTitle,
    objectDisplay.displaySubtitle,
    rawObject,
    overrides.fullObject,
    overrides.itemDescription,
    overrides.lotDescription,
    overrides.portalSummary,
    overrides.modality
  ].filter(Boolean).join(" ");

  return {
    id: `test-${rawObject}`,
    rawObject,
    fullObject: rawObject,
    displayTitle: objectDisplay.displayTitle,
    displaySubtitle: objectDisplay.displaySubtitle,
    objectText,
    normalizedObjectCategory: objectDisplay.normalizedObjectCategory,
    isWeakObjectTitle: objectDisplay.isWeakObjectTitle,
    estimatedValue: 30_000,
    closingAt: "2026-05-20T18:00:00.000Z",
    modality: "Dispensa Eletrônica",
    status: "Aberta",
    editalAvailable: true,
    sourceConfidence: "HIGH",
    normalizedItemCount: 1,
    ...overrides
  };
}

function score(rawObject: string, profile: OpportunityScoreUserProfile, overrides: Partial<OpportunityScoreInput> = {}) {
  return buildOpportunityQuickScore(buildScoreInput(rawObject, overrides), profile, { now });
}

describe("opportunity quick score engine", () => {
  it("prioritizes or keeps software/license opportunities evaluable for a TI profile", () => {
    const result = score("licença de software de backup em nuvem", tiProfile);

    expect(["Alta prioridade", "Avaliar restrições"]).toContain(result.recommendationLabel);
    expect(result.totalScore).toBeGreaterThanOrEqual(45);
    expect(result.cardTags).toEqual(expect.arrayContaining(["Edital pendente"]));
    expect(result.scoreBreakdown).toHaveProperty("commercialFitScore");
  });

  it("does not use a raw object like 'a' as title and keeps confidence conservative", () => {
    const input = buildScoreInput("a", {
      estimatedValue: null,
      closingAt: null,
      editalAvailable: false
    });
    const result = buildOpportunityQuickScore(input, tiProfile, { now });

    expect(input.displayTitle).toBe("Objeto não identificado");
    expect(input.displayTitle).not.toBe("a");
    expect(result.confidence).toBe("low");
    expect(result.recommendationLabel).not.toBe("Alta prioridade");
  });

  it("marks sabonete as low priority for a TI profile without definitive discard language", () => {
    const result = score("sabonete", tiProfile, { estimatedValue: 5_000 });

    expect(result.recommendationLabel).toBe("Fora do perfil");
    expect(result.recommendationReason).toContain("baixa aderência");
  });

  it("changes the same sabonete object for a cleaning-material profile", () => {
    const result = score("sabonete", cleaningProfile, { estimatedValue: 5_000 });

    expect(["Alta prioridade", "Avaliar restrições"]).toContain(result.recommendationLabel);
    expect(result.adherenceScore).toBeGreaterThanOrEqual(50);
  });

  it("treats an expired pregão as temporal hard block", () => {
    const result = score("licença de software para endpoint", tiProfile, {
      modality: "Pregão Eletrônico",
      closingAt: "2026-05-01T18:00:00.000Z"
    });

    expect(result.recommendationLabel).toBe("Monitorar");
    expect(result.isHardBlock).toBe(true);
    expect(result.hardBlockReason).toBe("Prazo encerrado");
  });

  it("does not automatically downgrade adherent low-value opportunities to profile mismatch", () => {
    const result = score("licença de software antivírus endpoint", tiProfile, {
      estimatedValue: 800
    });

    expect(result.adherenceScore).toBeGreaterThanOrEqual(75);
    expect(result.recommendationLabel).not.toBe("Fora do perfil");
  });

  it("keeps generic diversos conservative and enriched instead of using raw portal text", () => {
    const input = buildScoreInput("diversos", {
      estimatedValue: null,
      closingAt: null
    });
    const result = buildOpportunityQuickScore(input, tiProfile, { now });

    expect(input.displayTitle).toBe("Aquisição de materiais diversos");
    expect(input.displayTitle).not.toBe("diversos");
    expect(result.confidence).toBe("low");
    expect(result.recommendationLabel).toBe("Monitorar");
  });

  it("flags brand-specific objects as attention, not automatic block", () => {
    const result = score("licença Microsoft 365 modelo Business Premium fabricante Microsoft", tiProfile);

    expect(result.isHardBlock).toBe(false);
    expect(result.attentionSignals).toEqual(expect.arrayContaining(["Validar marca/modelo aceitos"]));
    expect(result.redFlags.map((flag) => flag.label)).not.toEqual(expect.arrayContaining(["Marca/modelo específico"]));
    expect(result.redFlags.map((flag) => flag.label)).toEqual(expect.arrayContaining(["Edital não analisado"]));
  });

  it("QA A: keeps PNCP-only metadata below high confidence and avoids unconfirmed edital claims", () => {
    const result = score("licença de software para backup", tiProfile, {
      analysisStatus: "NOT_ANALYZED",
      editalAvailable: true
    });

    expect(result.confidenceLevel).toBe("medium");
    expect(["Avaliar restrições", "Monitorar"]).toContain(result.recommendationLabel);
    expect(result.cardTags).toEqual(expect.arrayContaining(["Edital pendente"]));
    expect(result.missingInfo).toEqual(expect.arrayContaining(["ME/EPP não confirmado"]));
    expect(result.redFlags.map((flag) => flag.label)).toEqual(["Edital não analisado"]);
  });

  it("QA B: gives high priority only when an analyzed edital has strong fit and no severe risks", () => {
    const result = score("licença de software para backup", tiProfile, {
      analysisStatus: "ANALYZED",
      completedAnalysisSignals: {
        readinessScore: 90,
        riskScore: 15
      }
    });

    expect(result.recommendationLabel).toBe("Alta prioridade");
    expect(result.licitaScore).toBeGreaterThanOrEqual(75);
    expect(result.confidenceLevel).toBe("high");
    expect(result.redFlags).toHaveLength(0);
  });

  it("QA C: keeps analyzed restrictive requirements as review restrictions with sourced red flags", () => {
    const result = score(
      "licença de software com atestado de capacidade tecnica e certificacao ISO",
      tiProfile,
      { analysisStatus: "ANALYZED" }
    );

    expect(result.recommendationLabel).toBe("Avaliar restrições");
    expect(result.redFlags.map((flag) => flag.label)).toEqual(
      expect.arrayContaining(["Exige atestado técnico", "Certificação específica"])
    );
    expect(result.redFlags.every((flag) => flag.source === "analysis")).toBe(true);
  });

  it("QA D: uses profile mismatch language for low object match", () => {
    const result = score("sabonete", tiProfile, {
      analysisStatus: "ANALYZED",
      estimatedValue: 5_000
    });

    expect(result.recommendationLabel).toBe("Fora do perfil");
    expect(result.commercialFitScore).toBeLessThan(45);
    expect(result.recommendationReason).not.toMatch(/descartar|não participar/i);
  });

  it("QA E: monitors suspended or incomplete opportunities", () => {
    const result = score("licença de software", tiProfile, {
      status: "Suspensa",
      estimatedValue: null,
      closingAt: null
    });

    expect(result.recommendationLabel).toBe("Monitorar");
    expect(result.hardBlockReason).toBe("Suspensa");
    expect(result.redFlags[0]).toMatchObject({
      label: "Suspensa",
      source: "pncp"
    });
  });
});
