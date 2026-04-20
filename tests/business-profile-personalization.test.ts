import { describe, expect, it } from "vitest";

import { buildCnaeKeywordHints } from "@/server/services/account/user-business-profile-service";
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
});
