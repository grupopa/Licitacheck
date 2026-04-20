import { describe, expect, it } from "vitest";

import {
  analyzeDecision,
  analyzeDecisionWithAiEnrichment,
  buildEmptyDecisionOutput,
  clampScore,
  DecisionFinal,
  finalizeDecisionOutput,
  OpportunityClassification,
  parseDecisionAiResponse
} from "@/src/modules/decision-engine";

describe("Decision Engine", () => {
  const aiFixtureInput = {
    sourceType: "oportunidade" as const,
    objectDescription: "Aquisicao de notebooks corporativos com garantia onsite.",
    summary: "Compra de notebooks com garantia e prazo definidos.",
    companyContext: {
      businessProfile: ["notebooks corporativos"],
      capabilities: ["garantia onsite"],
      documentsAvailable: ["contrato social"]
    },
    extractedRequirements: ["Garantia onsite de 36 meses"],
    extractedDocuments: ["Contrato social"],
    extractedRisks: ["Prazo de entrega curto"],
    signals: {
      commercialScore: 82,
      hasMarketEvidence: true
    }
  };

  it("clamps scores to the 0-100 range", () => {
    expect(clampScore(-20)).toBe(0);
    expect(clampScore(42.4)).toBe(42);
    expect(clampScore(101)).toBe(100);
    expect(clampScore(Number.NaN)).toBe(0);
  });

  it("builds a safe default output for empty input", () => {
    const output = buildEmptyDecisionOutput({ analysisId: "analysis-1" });

    expect(output.analysisId).toBe("analysis-1");
    expect(output.decision).toBe(DecisionFinal.REVISAR_MANUALMENTE);
    expect(output.risks).toEqual([]);
    expect(output.evidences).toEqual([]);
    expect(output.reviewFlags.length).toBeGreaterThan(0);
    expect(output.recommendation.requiresHumanReview).toBe(true);
  });

  it("finalizes output with normalized arrays and scores", () => {
    const output = finalizeDecisionOutput({
      ...buildEmptyDecisionOutput(),
      score: {
        opportunityScore: 120,
        riskScore: -5,
        adherenceScore: 66.6
      },
      reviewFlags: [],
      alerts: undefined as never
    });

    expect(output.score.opportunityScore).toBe(100);
    expect(output.score.riskScore).toBe(0);
    expect(output.score.adherenceScore).toBe(67);
    expect(output.alerts).toEqual([]);
  });

  it("analyzes minimal input conservatively", async () => {
    const output = await analyzeDecision({});

    expect(output.decision).toBe(DecisionFinal.REVISAR_MANUALMENTE);
    expect(output.confidence).toBeGreaterThanOrEqual(0);
    expect(output.risks).toEqual([]);
    expect(output.reviewFlags.length).toBeGreaterThan(0);
  });

  it("uses extracted risks and profile signals in a structured result", async () => {
    const output = await analyzeDecision({
      sourceType: "oportunidade",
      objectDescription: "Aquisicao de notebooks corporativos com suporte onsite.",
      companyContext: {
        businessProfile: ["notebooks corporativos", "hardware"]
      },
      extractedRisks: ["Prazo de entrega curto"],
      extractedDocuments: ["Contrato social"],
      signals: {
        commercialScore: 82,
        hasMarketEvidence: true
      }
    });

    expect(output.score.commercialScore).toBe(82);
    expect(output.score.adherenceScore).toBeGreaterThan(60);
    expect(output.risks.length).toBeGreaterThanOrEqual(1);
    expect(output.recommendation.nextStep.length).toBeGreaterThan(0);
  });

  it("recommends participation for a strong aligned low-risk opportunity", async () => {
    const output = await analyzeDecision({
      sourceType: "oportunidade",
      objectDescription: "Aquisicao de notebooks corporativos com garantia onsite.",
      summary: "Pregao eletronico para compra de notebooks corporativos padronizados.",
      estimatedValue: 250000,
      deadlines: {
        session: "2026-05-10"
      },
      companyContext: {
        businessProfile: ["notebooks corporativos", "hardware"],
        preferredCategories: ["notebooks", "computadores"],
        capabilities: ["garantia onsite", "fornecimento de hardware"],
        documentsAvailable: ["contrato social", "certidao federal"]
      },
      extractedRequirements: ["Garantia onsite de 36 meses"],
      extractedDocuments: ["Contrato social", "Certidao federal"],
      signals: {
        commercialScore: 88,
        hasMarketEvidence: true
      }
    });

    expect(output.decision).toBe(DecisionFinal.PARTICIPAR);
    expect(output.classification).toBe(OpportunityClassification.OPORTUNIDADE_FORTE);
    expect(output.headline).toBe("Participar");
    expect(output.commercialVerdict).toBe("Oportunidade favorável");
    expect(output.executiveMessage).not.toContain("OPORTUNIDADE_FORTE");
    expect(output.nextAction.length).toBeGreaterThan(5);
    expect(output.actionableChecks.length).toBeGreaterThan(0);
    expect(output.score.adherenceScore).toBeGreaterThanOrEqual(72);
    expect(output.score.riskScore).toBeLessThanOrEqual(42);
  });

  it("penalizes forbidden categories and maps them to discard/no participation", async () => {
    const output = await analyzeDecision({
      objectDescription: "Contratacao de servico de limpeza hospitalar continuada.",
      summary: "Servico com dedicacao exclusiva de mao de obra.",
      companyContext: {
        businessProfile: ["hardware", "software"],
        forbiddenCategories: ["limpeza hospitalar", "mao de obra exclusiva"]
      },
      extractedDocuments: ["Contrato social"]
    });

    expect(output.score.adherenceScore).toBeLessThan(35);
    expect(output.classification).toBe(OpportunityClassification.DESCARTAR);
    expect(output.decision).toBe(DecisionFinal.NAO_PARTICIPAR);
    expect(output.headline).toBe("Não participar");
    expect(output.nextAction).toBe("Descartar oportunidade");
  });

  it("escalates mandatory review flags into high risk/manual review", async () => {
    const output = await analyzeDecision({
      objectDescription: "Aquisicao de firewall marca X sem equivalente.",
      rawText:
        "Exige-se marca X, modelo Y, sem aceitacao de equivalente. Atestado de capacidade tecnica especifico e entrega em prazo curto.",
      companyContext: {
        businessProfile: ["seguranca de rede"],
        capabilities: []
      },
      extractedRequirements: [
        "Marca X modelo Y sem equivalente",
        "Atestado de capacidade tecnica especifico",
        "Entrega em ate 3 dias"
      ],
      extractedRisks: ["Especificacao possivelmente direcionada", "Atestado tecnico restritivo"]
    });

    expect(output.reviewFlags.filter((flag) => flag.mandatory).length).toBeGreaterThanOrEqual(3);
    expect(output.score.riskScore).toBeGreaterThanOrEqual(70);
    expect([DecisionFinal.REVISAR_MANUALMENTE, DecisionFinal.NAO_PARTICIPAR]).toContain(
      output.decision
    );
    expect([OpportunityClassification.ALTO_RISCO, OpportunityClassification.DESCARTAR]).toContain(
      output.classification
    );
    expect(output.actionableChecks.length).toBeGreaterThan(0);
    expect(output.actionableChecks.some((check) => /marca|modelo|atestado|entrega/i.test(check))).toBe(
      true
    );
    expect(output.actionableChecks).not.toContain("Validar documentação");
    expect(output.actionableChecks).not.toContain("Revisar edital");
  });

  it("creates specific actionable checks from requirements, risks and missing documents", async () => {
    const output = await analyzeDecision({
      objectDescription: "Aquisicao de firewall corporativo.",
      rawText: "Exige atestado tecnico, autorizacao do fabricante e entrega em ate 7 dias.",
      companyContext: {
        businessProfile: ["seguranca de rede"],
        capabilities: [],
        documentsAvailable: []
      },
      extractedRequirements: [
        "Atestado de capacidade tecnica com minimo de 50 unidades fornecidas",
        "Carta de autorizacao do fabricante",
        "Entrega em ate 7 dias corridos"
      ],
      extractedDocuments: [],
      extractedRisks: ["Prazo de entrega inferior a 10 dias"]
    });

    expect([
      DecisionFinal.PARTICIPAR_COM_RESSALVAS,
      DecisionFinal.REVISAR_MANUALMENTE,
      DecisionFinal.NAO_PARTICIPAR
    ]).toContain(output.decision);
    expect(output.actionableChecks.length).toBeGreaterThanOrEqual(3);
    expect(output.actionableChecks.some((check) => /50 unidades|atestado/i.test(check))).toBe(true);
    expect(output.actionableChecks.some((check) => /fabricante/i.test(check))).toBe(true);
    expect(output.actionableChecks.some((check) => /7 dias|10 dias|prazo/i.test(check))).toBe(true);
    expect(
      output.actionableChecks.some((check) =>
        /^(validar documentação|validar documentacao|check requirements|revisar edital)$/i.test(check)
      )
    ).toBe(false);
  });

  it("degrades confidence on sparse input independently from opportunity score", async () => {
    const sparse = await analyzeDecision({
      objectDescription: "Aquisicao de notebooks."
    });
    const complete = await analyzeDecision({
      objectDescription: "Aquisicao de notebooks corporativos.",
      summary: "Compra de notebooks com garantia e prazo definidos.",
      rawText: "Objeto, requisitos, prazos e documentos foram extraidos do edital.",
      deadlines: {
        proposal: "2026-05-01",
        session: "2026-05-02",
        delivery: "2026-05-20"
      },
      companyContext: {
        businessProfile: ["notebooks"],
        preferredCategories: ["hardware"],
        capabilities: ["fornecimento de notebooks"],
        documentsAvailable: ["contrato social"]
      },
      extractedRequirements: ["Fornecimento de notebooks"],
      extractedDocuments: ["Contrato social"],
      signals: {
        commercialScore: 78,
        hasMarketEvidence: true
      }
    });

    expect(sparse.confidence).toBeLessThan(complete.confidence);
    expect(sparse.confidence).toBeLessThan(50);
  });

  it("merges valid AI enrichment without changing controlled fields", async () => {
    const heuristic = await analyzeDecision(aiFixtureInput);
    const output = await analyzeDecisionWithAiEnrichment(aiFixtureInput, {
      provider: async () => ({
        executiveMessageRefined:
          "A compra de notebooks corporativos com garantia onsite está aderente ao perfil informado. Antes da proposta, confirme a garantia de 36 meses e o prazo de entrega curto.",
        subheadlineRefined: "Notebooks com boa aderência e validação pontual de garantia",
        additionalInsights: ["A garantia onsite é o principal ponto de diferenciação comercial."],
        riskHighlights: ["O prazo de entrega curto deve ser confirmado antes do preço final."]
      })
    });

    expect(output.decision).toBe(heuristic.decision);
    expect(output.classification).toBe(heuristic.classification);
    expect(output.score).toEqual(heuristic.score);
    expect(output.risks).toEqual(heuristic.risks);
    expect(output.actionableChecks).toEqual(heuristic.actionableChecks);
    expect(output.executiveMessage).toContain("notebooks corporativos");
    expect(output.subheadline).toContain("Notebooks");
    expect(output.additionalInsights).toHaveLength(1);
    expect(output.riskHighlights).toHaveLength(1);
  });

  it("falls back when AI returns invalid JSON", async () => {
    const heuristic = await analyzeDecision(aiFixtureInput);
    const output = await analyzeDecisionWithAiEnrichment(aiFixtureInput, {
      provider: async () => parseDecisionAiResponse("{ invalid json")
    });

    expect(output.executiveMessage).toBe(heuristic.executiveMessage);
    expect(output.subheadline).toBe(heuristic.subheadline);
    expect(output.additionalInsights).toEqual([]);
    expect(output.debug?.notes?.some((note) => note.includes("ai-enrichment-failed"))).toBe(true);
  });

  it("falls back when AI returns generic text", async () => {
    const heuristic = await analyzeDecision(aiFixtureInput);
    const output = await analyzeDecisionWithAiEnrichment(aiFixtureInput, {
      provider: async () => ({
        executiveMessageRefined: "Validate documentation",
        subheadlineRefined: "Review technical aspects",
        additionalInsights: ["Check requirements"],
        riskHighlights: ["Review edital"]
      })
    });

    expect(output.executiveMessage).toBe(heuristic.executiveMessage);
    expect(output.subheadline).toBe(heuristic.subheadline);
    expect(output.debug?.notes?.some((note) => note.includes("ai-enrichment-rejected"))).toBe(true);
  });

  it("falls back when AI uses soft or uncertain language", async () => {
    const heuristic = await analyzeDecision(aiFixtureInput);
    const output = await analyzeDecisionWithAiEnrichment(aiFixtureInput, {
      provider: async () => ({
        executiveMessageRefined:
          "A compra de notebooks corporativos pode ser aderente, mas possivelmente exige revisão da garantia onsite.",
        subheadlineRefined: "Notebooks podem avançar com análise da garantia onsite",
        additionalInsights: ["A garantia onsite talvez impacte a participação."],
        riskHighlights: ["O prazo de entrega curto poderia afetar a proposta."]
      })
    });

    expect(output.executiveMessage).toBe(heuristic.executiveMessage);
    expect(output.subheadline).toBe(heuristic.subheadline);
    expect(output.debug?.notes?.some((note) => note.includes("soft-language"))).toBe(true);
  });

  it("ignores AI attempts to change the decision", async () => {
    const heuristic = await analyzeDecision(aiFixtureInput);
    const output = await analyzeDecisionWithAiEnrichment(aiFixtureInput, {
      provider: async () =>
        ({
          decision: "NAO_PARTICIPAR",
          classification: "DESCARTAR",
          executiveMessageRefined:
            "A aquisição de notebooks corporativos segue aderente; valide a garantia onsite de 36 meses antes da proposta.",
          subheadlineRefined: "Notebooks aderentes com validação de garantia onsite",
          additionalInsights: ["A garantia onsite deve ser confirmada com o fornecedor."],
          riskHighlights: ["O prazo de entrega curto segue como ponto de atenção."]
        }) as never
    });

    expect(output.decision).toBe(heuristic.decision);
    expect(output.classification).toBe(heuristic.classification);
    expect(output.score).toEqual(heuristic.score);
    expect(output.actionableChecks).toEqual(heuristic.actionableChecks);
    expect(output.executiveMessage).toContain("notebooks corporativos");
  });
});
