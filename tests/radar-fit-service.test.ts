import { describe, expect, it } from "vitest";

import {
  buildRadarOpportunityFitContext,
  evaluateRadarOpportunityFit
} from "@/server/services/radar/radar-opportunity-fit-service";

describe("radar opportunity fit service", () => {
  it("gives stronger weight to manually saved preference phrases", () => {
    const context = buildRadarOpportunityFitContext({
      preferenceKeywords: "quadro de distribuicao eletrica, iluminacao publica, manutencao eletrica predial",
      keywordHints: ["servicos gerais"],
      primaryCnaeDescription: "Outras atividades de serviços prestados principalmente às empresas",
      secondaryCnaeDescriptions: [],
      ufs: ["MG"],
      city: "Joao Pinheiro",
      modalities: ["Pregao Eletronico"]
    });

    const fit = evaluateRadarOpportunityFit(
      {
        caseName: "Registro de preços para manutenção elétrica predial e iluminação pública",
        objectSummary:
          "Contratação de empresa para quadro de distribuição elétrica, manutenção preventiva e corretiva",
        modality: "Pregao Eletronico",
        uf: "MG",
        city: "Joao Pinheiro"
      },
      context
    );

    expect(fit.score).toBeGreaterThanOrEqual(70);
    expect(fit.reasons.join(" ")).toMatch(/Preferencias salvas alinhadas|Termos salvos pelo cliente/);
  });

  it("keeps generic CNAE-only context below a strong manually configured profile", () => {
    const genericContext = buildRadarOpportunityFitContext({
      preferenceKeywords: "",
      keywordHints: ["servicos gerais", "terceirizacao"],
      primaryCnaeDescription: "Outras atividades de serviços prestados principalmente às empresas",
      secondaryCnaeDescriptions: [],
      ufs: [],
      city: "",
      modalities: []
    });
    const savedContext = buildRadarOpportunityFitContext({
      preferenceKeywords: "teclado, mouse, notebook, perifericos de informatica",
      keywordHints: ["informatica"],
      primaryCnaeDescription: "Comércio atacadista de suprimentos para informática",
      secondaryCnaeDescriptions: [],
      ufs: ["SP"],
      city: "Sao Paulo",
      modalities: ["Pregao Eletronico"]
    });

    const opportunity = {
      caseName: "Aquisição de notebooks, teclados e mouse",
      objectSummary: "Compra de periféricos e equipamentos de informática para laboratórios",
      modality: "Pregao Eletronico",
      uf: "SP",
      city: "Sao Paulo"
    };

    const genericFit = evaluateRadarOpportunityFit(opportunity, genericContext);
    const savedFit = evaluateRadarOpportunityFit(opportunity, savedContext);

    expect(savedFit.score).toBeGreaterThan(genericFit.score);
    expect(savedFit.tier).toBe("HIGH");
  });
});
