import { describe, expect, it } from "vitest";

import { radarPreferencesSchema, radarSearchSchema } from "@/lib/validators";
import {
  buildCnaeKeywordHints,
  buildUserCommercialProfileFromSnapshot
} from "@/server/services/account/user-business-profile-service";
import { buildRadarPreferencesFromBusinessProfile } from "@/server/services/radar/radar-preference-personalization-service";
import type { BusinessProfileSnapshot } from "@/server/services/account/user-business-profile-service";

function createSnapshot(overrides?: Partial<BusinessProfileSnapshot>): BusinessProfileSnapshot {
  return {
    cnpj: "12345678000195",
    companyName: "Empresa Teste",
    tradeName: "Empresa Teste",
    primaryCnaeCode: "6201501",
    primaryCnaeDescription: "Desenvolvimento de programas de computador sob encomenda",
    secondaryCnaeCodes: [],
    secondaryCnaeDescriptions: [],
    keywordHints: ["software", "sistema"],
    locationCity: "Vitoria",
    locationUf: "ES",
    warning: null,
    ...overrides
  };
}

describe("business profile personalization", () => {
  it("builds commercial hints from secondary CNAE codes", () => {
    const hints = buildCnaeKeywordHints({
      primaryCode: null,
      primaryDescription: null,
      secondaryCodes: ["8121400"],
      secondaryDescriptions: ["Limpeza em predios e em domicilios"]
    });

    expect(hints).toContain("limpeza predial");
    expect(hints).toContain("higienizacao");
    expect(hints).toContain("conservacao");
  });

  it("avoids generic fallback keywords for CNAE descriptions that are too broad", () => {
    const hints = buildCnaeKeywordHints({
      primaryCode: null,
      primaryDescription:
        "Outras atividades de serviços prestados principalmente às empresas não especificadas anteriormente",
      secondaryCodes: [],
      secondaryDescriptions: []
    });

    expect(hints).not.toContain("outras");
    expect(hints).not.toContain("principalmente");
    expect(hints).not.toContain("empresas");
  });

  it("expands commerce CNAE hints into more useful product keywords", () => {
    const hints = buildCnaeKeywordHints({
      primaryCode: "4651602",
      primaryDescription: "Comércio atacadista de suprimentos para informática",
      secondaryCodes: [],
      secondaryDescriptions: []
    });

    expect(hints).toContain("notebook");
    expect(hints).toContain("teclado");
    expect(hints).toContain("mouse");
  });

  it("extracts richer commercial phrases from detailed CNAE descriptions", () => {
    const hints = buildCnaeKeywordHints({
      primaryCode: "4321500",
      primaryDescription:
        "Instalacao e manutencao eletrica predial, quadro de distribuicao eletrica e sistema de iluminacao publica",
      secondaryCodes: [],
      secondaryDescriptions: []
    });

    expect(hints).toContain("instalacao eletrica predial");
    expect(hints).toContain("quadro de distribuicao eletrica");
    expect(hints).toContain("iluminacao publica");
  });

  it("uses a weekly default window for new CNPJ-based radar preferences", () => {
    const preferences = buildRadarPreferencesFromBusinessProfile({
      snapshot: createSnapshot()
    });

    expect(preferences.daysBack).toBe(7);
  });

  it("merges keyword hints from linked additional CNPJs", () => {
    const preferences = buildRadarPreferencesFromBusinessProfile({
      snapshot: createSnapshot(),
      additionalSnapshots: [
        createSnapshot({
          cnpj: "11222333000181",
          primaryCnaeCode: "8121400",
          primaryCnaeDescription: "Limpeza em predios e em domicilios",
          keywordHints: ["limpeza predial", "higienizacao"]
        })
      ]
    });

    expect(preferences.keywords).toContain("software");
    expect(preferences.keywords).toContain("limpeza predial");
  });

  it("keeps generated keyword preferences inside the radar validation limit", () => {
    const preferences = buildRadarPreferencesFromBusinessProfile({
      snapshot: createSnapshot({
        keywordHints: Array.from({ length: 40 }, (_, index) => `segmento comercial ${index + 1}`)
      })
    });

    expect((preferences.keywords ?? "").length).toBeLessThanOrEqual(600);
    expect(preferences.keywords ?? "").toContain("segmento comercial 1");
  });

  it("normalizes invalid daysBack before validating generated preferences", () => {
    const preferences = buildRadarPreferencesFromBusinessProfile({
      snapshot: createSnapshot(),
      daysBack: Number.NaN
    });

    expect(preferences.daysBack).toBe(7);
  });

  it("allows generated radar keywords to be reused as a search query", () => {
    const preferences = buildRadarPreferencesFromBusinessProfile({
      snapshot: createSnapshot({
        keywordHints: Array.from({ length: 40 }, (_, index) => `segmento comercial ${index + 1}`)
      })
    });

    const search = radarSearchSchema.parse({
      query: preferences.keywords,
      daysBack: preferences.daysBack,
      somenteAbertas: true,
      page: 1,
      pageSize: 30
    });

    expect(search.query).toBe(preferences.keywords);
  });

  it("truncates oversized manual onboarding keywords instead of rejecting the payload", () => {
    const parsed = radarPreferencesSchema.parse({
      keywords: Array.from({ length: 160 }, (_, index) => `palavra-chave-${index + 1}`).join(", "),
      ufs: ["MG"],
      modalities: ["Pregao Eletronico"],
      city: "Joao Pinheiro",
      daysBack: 7
    });

    expect(parsed.keywords.length).toBeLessThanOrEqual(600);
    expect(parsed.keywords.length).toBeGreaterThan(0);
    expect(parsed.city).toBe("Joao Pinheiro");
  });

  it("builds an adaptive commercial decision profile from business profile data", () => {
    const profile = buildUserCommercialProfileFromSnapshot(createSnapshot({
      primaryCnaeDescription: "Serviços de engenharia",
      secondaryCnaeDescriptions: ["Instalação e manutenção elétrica"],
      keywordHints: ["engenharia", "manutencao eletrica"],
      areasOfExpertise: ["obras eletricas"],
      averageTicketValue: 120_000,
      minimumMarginPercent: 20,
      operationalCapacity: "alta",
      avoidedKeywords: ["limpeza"]
    }));

    expect(profile.areasOfExpertise).toEqual(expect.arrayContaining([
      "obras eletricas",
      "Serviços de engenharia",
      "Instalação e manutenção elétrica"
    ]));
    expect(profile.averageTicketValue).toBe(120_000);
    expect(profile.minimumMarginPercent).toBe(20);
    expect(profile.operationalCapacity).toBe("alta");
    expect(profile.preferredKeywords).toContain("engenharia");
    expect(profile.avoidedKeywords).toContain("limpeza");
  });
});
