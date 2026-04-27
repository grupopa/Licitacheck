import { describe, expect, it } from "vitest";

import { buildBidIntelligence } from "@/server/services/bid-intelligence-service";

describe("buildBidIntelligence", () => {
  it("recommends advancing on a strong opportunity with controlled risk", () => {
    const result = buildBidIntelligence({
      opportunity: {
        id: "opp-strong",
        title: "Pregão eletrônico para licença de software",
        objeto: "Contratação de licença de software e serviços técnicos de implantação",
        orgao: "Prefeitura Municipal",
        modalidade: "Pregão Eletrônico",
        valorEstimado: 850_000,
        dataDisputa: "2099-05-20T12:00:00.000Z"
      },
      assessment: {
        decision: "PARTICIPAR",
        score: 88,
        confidence: 82,
        reasons: ["Objeto aderente e valor estimado disponível."],
        risks: [],
        alerts: []
      },
      report: {
        resumo: "Edital com objeto claro, prazos definidos e habilitação usual.",
        enrichmentStatus: "completed"
      }
    });

    expect(["PARTICIPAR", "MONITORAR"]).toContain(result.recommendedAction);
    expect(result.winProbability).toBeGreaterThanOrEqual(65);
    expect(result.fitScore).toBe(88);
  });

  it("respects a high-risk canonical discard decision", () => {
    const result = buildBidIntelligence({
      opportunity: {
        id: "opp-risk",
        objeto: "Obra de engenharia com instalação, CREA, vistoria e responsável técnico",
        modalidade: "Concorrência",
        valorEstimado: 4_500_000,
        dataDisputa: "2099-05-20T12:00:00.000Z"
      },
      assessment: {
        decision: "DESCARTAR",
        score: 72,
        risks: ["Exigência técnica incompatível com capacidade atual."],
        alerts: ["Vistoria obrigatória e risco operacional alto."]
      },
      report: {
        habilitacao: ["CREA", "atestado de capacidade técnica"],
        riscos: ["execução complexa"],
        enrichmentStatus: "completed"
      }
    });

    expect(result.recommendedAction).toBe("NAO_PARTICIPAR");
    expect(result.riskScore).toBeGreaterThanOrEqual(60);
  });

  it("requires quotation when fit is good but estimated value is missing", () => {
    const result = buildBidIntelligence({
      opportunity: {
        id: "opp-no-value",
        objeto: "Aquisição de notebooks corporativos",
        modalidade: "Pregão Eletrônico",
        valorEstimado: null,
        dataDisputa: "2099-05-20T12:00:00.000Z"
      },
      assessment: {
        decision: "PARTICIPAR",
        score: 78,
        reasons: ["Objeto aderente."],
        risks: ["Valor estimado não localizado."],
        alerts: []
      }
    });

    expect(["PRECISA_COTACAO", "MONITORAR"]).toContain(result.recommendedAction);
    expect(result.recommendedAction).not.toBe("PARTICIPAR");
    expect(result.redFlags).toContain("Valor estimado ausente; margem indefinida.");
  });

  it("returns usable metadata-only intelligence when enrichment failed", () => {
    const result = buildBidIntelligence({
      opportunity: {
        id: "opp-metadata",
        title: "PNCP - aquisição de equipamentos",
        objeto: "Aquisição de equipamentos de informática",
        orgao: "Órgão Público",
        modalidade: "Pregão Eletrônico",
        valorEstimado: 250_000,
        dataDisputa: "2099-05-20T12:00:00.000Z"
      },
      assessment: {
        decision: "ANALISAR",
        score: 64,
        reasons: ["Metadados PNCP suficientes para triagem."],
        risks: ["Documento pendente ou falhou na leitura."],
        alerts: []
      },
      report: {
        enrichmentStatus: "failed"
      }
    });

    expect(result.intelligenceLevel).toBe("metadata_only");
    expect(result.confidence).toBeLessThan(70);
    expect(result.executiveSummary.length).toBeGreaterThan(0);
  });

  it("does not let report optimism override the canonical assessment", () => {
    const result = buildBidIntelligence({
      opportunity: {
        id: "opp-contradiction",
        objeto: "Serviço técnico com certificação exclusiva e instalação complexa",
        modalidade: "Pregão Eletrônico",
        valorEstimado: 900_000,
        dataDisputa: "2099-05-20T12:00:00.000Z"
      },
      assessment: {
        decision: "DESCARTAR",
        score: 85,
        risks: ["Decisão canônica desfavorável por risco técnico severo."],
        alerts: []
      },
      report: {
        resumo: "Relatório narrativo sugere oportunidade excelente.",
        riscos: [],
        enrichmentStatus: "completed"
      }
    });

    expect(result.recommendedAction).toBe("NAO_PARTICIPAR");
    expect(result.fitScore).toBe(85);
  });
});
