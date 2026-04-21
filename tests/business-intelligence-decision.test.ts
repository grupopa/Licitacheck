import { describe, expect, it } from "vitest";

import { detectTextBlocks } from "@/server/services/pdf/extract-text";
import { parseDocumentStructure } from "@/server/services/parser/parse-document";
import type { TextDocumentStructure } from "@/server/services/parser/types";
import type { BusinessIntelligenceResult } from "@/server/services/business-intelligence/types";

function structureFromPages(pages: string[]): TextDocumentStructure {
  const normalizedPages = pages.map((text, index) => ({
    pageNumber: index + 1,
    text: text.trim(),
    lines: text.split("\n").map((line) => line.trim()).filter(Boolean),
    blocks: detectTextBlocks(text.split("\n").map((line) => line.trim()).filter(Boolean))
  }));

  return {
    provider: "pdf-parse-text",
    providerRequestId: null,
    rawText: pages.join("\n"),
    fullText: pages.join("\n").trim(),
    normalizedText: pages.join("\n").trim(),
    pages: normalizedPages,
    quality: {
      textQuality: "HIGH",
      requiresOcr: false,
      characterDensity: 80,
      readableWordPercentage: 0.95,
      brokenEncodingPercentage: 0,
      textLength: pages.join("\n").length,
      pageCount: pages.length,
      warnings: []
    },
    readingOrder: normalizedPages.flatMap((page) => page.lines)
  };
}

describe("commercial business intelligence", () => {
  it("adds advanced alerts, final decision, global score and commercial UI summary above structured extraction", () => {
    const parsed = parseDocumentStructure({
      documentId: "commercial-case",
      structure: structureFromPages([
        `
        DISPENSA ELETRONICA N 132/2026
        UASG: 926922
        ORGAO: Prefeitura Municipal de Uberlandia
        OBJETO: Contratacao de servicos de serralheria para adaptacao em camas hospitalares.
        Valor total estimado: R$ 25.000,00
        Criterio de julgamento: Menor preco global
        Participacao exclusiva para ME/EPP.
        Periodo de propostas: de 22/04/2026 as 08:00 ate 24/04/2026 as 18:00.
        Periodo de lances: de 27/04/2026 as 10:30 ate 27/04/2026 as 16:30.
        HABILITACAO
        A licitante devera apresentar atestado de capacidade tecnica e responsavel tecnico registrado no CREA.
        `
      ])
    });
    const business = parsed.businessIntelligence as BusinessIntelligenceResult;

    expect(business.decision.verdict).toMatch(/PARTICIPAR|ANALISAR|NÃO PARTICIPAR/);
    expect(business.decision.score).toBeGreaterThanOrEqual(0);
    expect(business.decision.score).toBeLessThanOrEqual(1);
    expect(business.decision.reasons.length).toBeGreaterThan(0);
    expect(business.decision.risks.some((risk) => /t[eé]cnic|CREA|Atestado/i.test(risk))).toBe(true);
    expect(business.globalScore.viability).toBeGreaterThanOrEqual(0);
    expect(business.globalScore.riskLevel).toMatch(/alto|medio|baixo/);
    expect(business.globalScore.complexity).toMatch(/alta|media|baixa/);
    expect(business.globalScore.competitionEstimate).toMatch(/alta|media|baixa|desconhecida/);
    expect(business.alerts[0]).toMatchObject({
      type: expect.stringMatching(/risco|oportunidade|atencao/),
      impact: expect.stringMatching(/alto|medio|baixo/),
      message: expect.any(String),
      recommendedAction: expect.any(String),
      confidence: expect.any(Number)
    });
    expect(business.uiSummary.headline).toContain(business.decision.verdict);
    expect(business.uiSummary.quickView.valor).toContain("R$ 25.000,00");
    expect(parsed.commercialUiSummary).toEqual(business.uiSummary);
  });

  it("personalizes fit, decision and competition using company profile and history", () => {
    const parsed = parseDocumentStructure({
      documentId: "adaptive-case",
      userProfile: {
        areasOfExpertise: ["serralheria hospitalar", "camas hospitalares"],
        averageTicketValue: 30_000,
        minimumMarginPercent: 18,
        operationalCapacity: "alta",
        preferredKeywords: ["extensores metálicos", "serralheria"],
        avoidedKeywords: ["limpeza"]
      },
      history: [
        {
          objectSummary: "Serviços de serralheria para camas hospitalares e extensores metalicos",
          agency: "Prefeitura Municipal de Uberlandia",
          procedureType: "Dispensa Eletronica",
          estimatedValue: 28_000,
          complexity: "media",
          decision: "PARTICIPAR",
          result: "ganhou",
          marginPercent: 22
        },
        {
          objectSummary: "Manutencao predial de baixa aderencia",
          agency: "Outra Prefeitura",
          procedureType: "Pregao Eletronico",
          estimatedValue: 200_000,
          complexity: "alta",
          decision: "ANALISAR",
          result: "perdeu"
        }
      ],
      structure: structureFromPages([
        `
        DISPENSA ELETRONICA N 132/2026
        ORGAO: Prefeitura Municipal de Uberlandia
        OBJETO: Contratacao de servicos de serralheria para adaptacao em camas hospitalares com extensores metalicos.
        Valor total estimado: R$ 25.000,00
        Periodo de lances: de 27/04/2026 as 10:30 ate 27/04/2026 as 16:30.
        Participacao exclusiva para ME/EPP.
        `
      ])
    });
    const business = parsed.businessIntelligence as BusinessIntelligenceResult;

    expect(business.adaptiveIntelligence.profileUsed).toBe(true);
    expect(business.adaptiveIntelligence.historyUsed).toBe(true);
    expect(business.adaptiveIntelligence.fitScore.score).toBeGreaterThan(0.72);
    expect(business.adaptiveIntelligence.fitScore.tier).toBe("alto");
    expect(business.adaptiveIntelligence.competitionSignals.agencyHistory.winRate).toBe(1);
    expect(business.globalScore.competitionConfidence).toBeGreaterThan(0.5);
    expect(business.decision.reasons.some((reason) => /área de atuação|objetos similares|ticket/i.test(reason))).toBe(true);
    expect(business.uiSummary.conclusion).toContain("fit");
  });

  it("uses real user feedback to adjust score and explain the recommendation", () => {
    const withPositiveFeedback = parseDocumentStructure({
      documentId: "feedback-positive",
      userProfile: {
        areasOfExpertise: ["serralheria"],
        averageTicketValue: 25_000,
        minimumMarginPercent: 15,
        operationalCapacity: "media",
        preferredKeywords: ["camas hospitalares"]
      },
      feedbackHistory: [
        {
          objectSummary: "Servicos de serralheria para camas hospitalares",
          agency: "Prefeitura Municipal de Uberlandia",
          participated: true,
          result: "ganhou",
          reason: "Boa margem e execução simples",
          scoreAtDecision: 0.7
        }
      ],
      structure: structureFromPages([
        `
        DISPENSA ELETRONICA N 20/2026
        ORGAO: Prefeitura Municipal de Uberlandia
        OBJETO: Contratacao de servicos de serralheria para camas hospitalares.
        Valor estimado: R$ 24.000,00
        Periodo de lances: de 27/04/2026 as 10:30 ate 27/04/2026 as 16:30.
        `
      ])
    }).businessIntelligence as BusinessIntelligenceResult;

    const withNegativeFeedback = parseDocumentStructure({
      documentId: "feedback-negative",
      userProfile: {
        areasOfExpertise: ["serralheria"],
        averageTicketValue: 25_000,
        minimumMarginPercent: 15,
        operationalCapacity: "media",
        preferredKeywords: ["camas hospitalares"]
      },
      feedbackHistory: [
        {
          objectSummary: "Servicos de serralheria para camas hospitalares",
          agency: "Prefeitura Municipal de Uberlandia",
          participated: true,
          result: "perdeu",
          reason: "Concorrencia agressiva",
          scoreAtDecision: 0.7
        }
      ],
      structure: structureFromPages([
        `
        DISPENSA ELETRONICA N 20/2026
        ORGAO: Prefeitura Municipal de Uberlandia
        OBJETO: Contratacao de servicos de serralheria para camas hospitalares.
        Valor estimado: R$ 24.000,00
        Periodo de lances: de 27/04/2026 as 10:30 ate 27/04/2026 as 16:30.
        `
      ])
    }).businessIntelligence as BusinessIntelligenceResult;

    expect(withPositiveFeedback.adaptiveIntelligence.feedbackLearning.feedbackUsed).toBe(true);
    expect(withPositiveFeedback.adaptiveIntelligence.feedbackLearning.scoreDelta).toBeGreaterThan(0);
    expect(withPositiveFeedback.decision.score).toBeGreaterThan(withNegativeFeedback.decision.score);
    expect(withPositiveFeedback.decisionExplanation.summary).toContain(withPositiveFeedback.decision.verdict);
    expect(withPositiveFeedback.decisionExplanation.whyThisVerdict.some((item) => /feedback/i.test(item))).toBe(true);
    expect(withNegativeFeedback.adaptiveIntelligence.feedbackLearning.negativeSignals.length).toBeGreaterThan(0);
    expect(withNegativeFeedback.decision.risks.some((risk) => /perdeu|feedback|parecido/i.test(risk))).toBe(true);
  });
});
