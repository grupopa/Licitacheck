import { describe, expect, it } from "vitest";

import { resolvePublicBiddingIdentity } from "@/src/lib/bidding/resolve-public-bidding-identity";

describe("resolvePublicBiddingIdentity", () => {
  it("extracts public edital identity from PNCP title", () => {
    const identity = resolvePublicBiddingIdentity({
      pncpVisibleTitle: "Edital nº 157/2026",
      numeroControlePNCP: "83021808000182-1-000180/2026"
    });

    expect(identity.publicLabel).toBe("Edital nº 157/2026");
    expect(identity.publicNumber).toBe("157");
    expect(identity.publicYear).toBe("2026");
    expect(identity.confidence).toBe("high");
    expect(identity.source).toBe("pncp_title");
  });

  it("extracts pregao eletronico with number and year", () => {
    const identity = resolvePublicBiddingIdentity({
      pncpVisibleTitle: "PREGÃO ELETRÔNICO Nº 157/2026"
    });

    expect(identity.publicLabel).toBe("Pregão Eletrônico nº 157/2026");
    expect(identity.publicNumber).toBe("157");
    expect(identity.publicYear).toBe("2026");
  });

  it("does not promote MOD. 68 as edital number", () => {
    const identity = resolvePublicBiddingIdentity({
      objectText: "DISP. 030 - MOD. 68 - CONTRATAÇÃO DE LICENÇA DO SOFTWARE CANVA"
    });

    expect(identity.publicLabel).toBeNull();
    expect(identity.rawCandidates.some((candidate) => candidate.value.includes("030"))).toBe(true);
    expect(identity.rawCandidates.some((candidate) => candidate.value.includes("68"))).toBe(false);
  });

  it("never uses modalidadeId as edital number", () => {
    const identity = resolvePublicBiddingIdentity({
      modalidadeId: 68,
      modalidadeNome: "Pregão Eletrônico",
      anoCompra: 2026
    });

    expect(identity.publicLabel).toBeNull();
    expect(identity.publicNumber).toBeNull();
  });

  it("stores numeroControlePNCP separately from public number", () => {
    const identity = resolvePublicBiddingIdentity({
      numeroControlePNCP: "83021808000182-1-000180/2026"
    });

    expect(identity.pncpControlNumber).toBe("83021808000182-1-000180/2026");
    expect(identity.publicNumber).toBeNull();
    expect(identity.publicLabel).toBeNull();
  });

  it("keeps PNCP control when public number is absent", () => {
    const identity = resolvePublicBiddingIdentity({
      objectText: "Contratação de licenças de software sem número público no objeto.",
      numeroControlePNCP: "83021808000182-1-000180/2026"
    });

    expect(identity.publicLabel).toBeNull();
    expect(identity.pncpControlNumber).toBe("83021808000182-1-000180/2026");
  });
});
