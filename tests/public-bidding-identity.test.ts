import { describe, expect, it } from "vitest";

import { resolvePublicBiddingIdentity } from "@/src/lib/bidding/resolve-public-bidding-identity";

describe("resolvePublicBiddingIdentity", () => {
  it("uses PNCP title and never falls back to modalidadeId as the public number", () => {
    const identity = resolvePublicBiddingIdentity({
      pncpVisibleTitle: "Edital nº 157/2026",
      modalidadeId: 68,
      modalidadeNome: "Pregão Eletrônico",
      numeroControlePNCP: "83021808000182-1-000180/2026"
    });

    expect(identity.publicBiddingLabel).toBe("Pregão Eletrônico nº 157/2026");
    expect(identity.publicBiddingNumber).toBe("157");
    expect(identity.publicBiddingYear).toBe("2026");
    expect(identity.publicBiddingType).toBe("Pregão Eletrônico");
    expect(identity.publicBiddingLabel).not.toBe("68");
    expect(identity.source).toBe("pncp_title");
  });

  it("normalizes modalidade Pregão Eletrônico", () => {
    const identity = resolvePublicBiddingIdentity({
      modalidadeNome: "Pregão Eletrônico"
    });

    expect(identity.publicBiddingType).toBe("Pregão Eletrônico");
  });

  it("normalizes Dispensa with electronic procedure as Dispensa Eletrônica", () => {
    const identity = resolvePublicBiddingIdentity({
      modalidadeNome: "Dispensa de Licitação",
      modoDisputaNome: "Eletrônico"
    });

    expect(identity.publicBiddingModality).toBe("Dispensa");
    expect(identity.publicBiddingType).toBe("Dispensa Eletrônica");
  });

  it("does not promote MOD. 68 as edital number and accepts DISP. 030 only when classified as dispensa", () => {
    const unclassified = resolvePublicBiddingIdentity({
      objectText: "DISP. 030 - MOD. 68 - CONTRATAÇÃO DE LICENÇA DO SOFTWARE CANVA"
    });
    expect(unclassified.publicBiddingLabel).toBeNull();
    expect(unclassified.rawCandidates.some((candidate) => candidate.value.includes("030"))).toBe(true);
    expect(unclassified.rawCandidates.some((candidate) => candidate.value.includes("68"))).toBe(false);

    const classified = resolvePublicBiddingIdentity({
      objectText: "DISP. 030 - MOD. 68 - CONTRATAÇÃO DE LICENÇA DO SOFTWARE CANVA",
      modalidadeNome: "Dispensa"
    });
    expect(classified.publicBiddingLabel).toBe("Dispensa nº 030");
    expect(classified.publicBiddingLabel).not.toContain("68");
  });

  it("never uses modalidadeId as bidding number", () => {
    const identity = resolvePublicBiddingIdentity({
      modalidadeId: 68,
      modalidadeNome: "Pregão Eletrônico",
      anoCompra: 2026
    });

    expect(identity.publicBiddingNumber).toBeNull();
    expect(identity.publicBiddingLabel).toBeNull();
  });

  it("stores numeroControlePNCP only as PNCP control number", () => {
    const identity = resolvePublicBiddingIdentity({
      numeroControlePNCP: "83021808000182-1-000180/2026"
    });

    expect(identity.pncpControlNumber).toBe("83021808000182-1-000180/2026");
    expect(identity.publicBiddingNumber).toBeNull();
    expect(identity.publicBiddingLabel).toBeNull();
  });

  it("uses structured numeroCompra and anoCompra from PNCP as a high-confidence public number", () => {
    const identity = resolvePublicBiddingIdentity({
      modalidadeNome: "Concorrência - Eletrônica",
      numeroCompra: "012",
      anoCompra: 2026
    });

    expect(identity.publicBiddingLabel).toBe("Concorrência Eletrônica nº 012/2026");
    expect(identity.publicBiddingType).toBe("Concorrência Eletrônica");
    expect(identity.source).toBe("pncp_structured_data");
    expect(identity.confidence).toBe("high");
  });
});
