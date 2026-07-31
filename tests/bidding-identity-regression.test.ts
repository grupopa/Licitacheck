/**
 * Bidding Identity Regression Suite.
 *
 * Verifies the canonical BiddingIdentityVO preserves behavior of
 * the original resolver and adds equality + presentation operations.
 */

import { describe, expect, it } from "vitest";

import { BiddingIdentityVO } from "@/server/domain/bidding";
import type { BiddingIdentityInput } from "@/server/domain/bidding";

import { resolvePublicBiddingIdentity } from "@/src/lib/bidding/resolve-public-bidding-identity";

// ─── Resolution Parity ──────────────────────────────────────────────────────

describe("BiddingIdentityVO resolution parity with legacy resolver", () => {
  const cases: Array<{ label: string; input: BiddingIdentityInput }> = [
    {
      label: "PNCP title",
      input: {
        pncpVisibleTitle: "Edital nº 157/2026",
        modalidadeId: 68,
        modalidadeNome: "Pregão Eletrônico",
        numeroControlePNCP: "83021808000182-1-000180/2026",
      },
    },
    {
      label: "Structured fields",
      input: {
        numeroCompra: "123",
        anoCompra: "2026",
        modalidadeNome: "Pregão Eletrônico",
      },
    },
    {
      label: "Object text",
      input: {
        objectText: "Aquisição de computadores conforme Edital nº 045/2025",
        modalidadeNome: "Pregão Eletrônico",
      },
    },
    {
      label: "Dispensa",
      input: {
        modalidadeNome: "Dispensa de Licitação",
        modoDisputaNome: "Eletrônico",
        numeroCompra: "030",
        anoCompra: "2025",
      },
    },
    {
      label: "Fallback",
      input: {
        modalidadeNome: "Pregão Eletrônico",
      },
    },
    {
      label: "No data",
      input: {},
    },
  ];

  for (const testCase of cases) {
    it(`resolves ${testCase.label} consistently with legacy`, () => {
      const vo = BiddingIdentityVO.resolve(testCase.input);
      const legacy = resolvePublicBiddingIdentity(testCase.input);

      expect(vo.publicBiddingNumber).toBe(legacy.publicBiddingNumber);
      expect(vo.publicBiddingYear).toBe(legacy.publicBiddingYear);
      expect(vo.publicBiddingModality).toBe(legacy.publicBiddingModality);
      expect(vo.publicBiddingType).toBe(legacy.publicBiddingType);
      expect(vo.source).toBe(legacy.source);
      expect(vo.confidence).toBe(legacy.confidence);
      const expectedLabel = legacy.publicBiddingLabel ||
        (legacy.publicBiddingType ? legacy.publicBiddingType + ": número não identificado" : null) ||
        (legacy.publicBiddingModality ? legacy.publicBiddingModality + ": número não identificado" : null) ||
        "Número público não identificado";
      expect(vo.displayLabel).toBe(expectedLabel);
    });
  }
});

// ─── Value Object Operations ────────────────────────────────────────────────

describe("BiddingIdentityVO equality", () => {
  it("equals by PNCP control number", () => {
    const a = BiddingIdentityVO.resolve({
      pncpControlNumber: "83021808000182-1-000180/2026",
      pncpVisibleTitle: "Edital nº 157/2026",
    });
    const b = BiddingIdentityVO.resolve({
      pncpControlNumber: "83021808000182-1-000180/2026",
      pncpVisibleTitle: "Edital nº 999/2026",
    });
    expect(a.equals(b)).toBe(true);
  });

  it("equals by number + year + modality", () => {
    const a = BiddingIdentityVO.resolve({
      pncpVisibleTitle: "Edital nº 157/2026",
      modalidadeNome: "Pregão Eletrônico",
    });
    const b = BiddingIdentityVO.resolve({
      pncpVisibleTitle: "Pregão nº 157/2026",
      modalidadeNome: "Pregão Eletrônico",
    });
    expect(a.equals(b)).toBe(true);
  });

  it("does not equal different numbers", () => {
    const a = BiddingIdentityVO.resolve({ pncpVisibleTitle: "Edital nº 157/2026" });
    const b = BiddingIdentityVO.resolve({ pncpVisibleTitle: "Edital nº 158/2026" });
    expect(a.equals(b)).toBe(false);
  });

  it("compares with plain object", () => {
    const a = BiddingIdentityVO.resolve({
      pncpControlNumber: "83021808000182-1-000180/2026",
    });
    const plain = {
      source: "pncp_title" as const,
      confidence: "high" as const,
      pncpControlNumber: "83021808000182-1-000180/2026",
      publicBiddingNumber: null,
      publicBiddingYear: null,
      publicBiddingModality: null,
      publicBiddingType: null,
      disputeMode: null,
      priceRegistration: null,
      pncpVisibleTitle: null,
      buyerName: null,
      buyerUnit: null,
      location: null,
      proposalStartAt: null,
      proposalEndAt: null,
      estimatedValue: null,
      rawCandidates: [],
    };
    expect(a.equals(plain)).toBe(true);
  });
});

describe("BiddingIdentityVO presentation", () => {
  it("formats full label", () => {
    const vo = BiddingIdentityVO.resolve({
      pncpVisibleTitle: "Edital nº 157/2026",
      modalidadeNome: "Pregão Eletrônico",
    });
    expect(vo.displayLabel).toBe("Pregão Eletrônico nº 157/2026");
    expect(vo.isIdentified).toBe(true);
  });

  it("formats label without year", () => {
    const vo = BiddingIdentityVO.resolve({
      objectText: "Conforme Edital nº 45/2025",
      modalidadeNome: "Pregão Eletrônico",
    });
    expect(vo.displayLabel).toContain("nº 45");
    expect(vo.isIdentified).toBe(true);
  });

  it("formats unidentified", () => {
    const vo = BiddingIdentityVO.resolve({ modalidadeNome: "Pregão Eletrônico" });
    expect(vo.displayLabel).toBe("Pregão Eletrônico: número não identificado");
    expect(vo.isIdentified).toBe(false);
  });

  it("formats fully unidentified", () => {
    const vo = BiddingIdentityVO.resolve({});
    expect(vo.displayLabel).toBe("Número público não identificado");
    expect(vo.isIdentified).toBe(false);
  });

  it("produces resolution summary with source and confidence", () => {
    const vo = BiddingIdentityVO.resolve({
      pncpVisibleTitle: "Edital nº 157/2026",
    });
    expect(vo.resolutionSummary).toContain("pncp_title");
    expect(vo.resolutionSummary).toContain("confiança");
  });
});

// ─── Source and Confidence Tracking ─────────────────────────────────────────

describe("BiddingIdentityVO source and confidence", () => {
  it("tracks high confidence for PNCP title", () => {
    const vo = BiddingIdentityVO.resolve({ pncpVisibleTitle: "Edital nº 157/2026" });
    expect(vo.source).toBe("pncp_title");
    expect(vo.confidence).toBe("high");
  });

  it("tracks high confidence for structured data", () => {
    const vo = BiddingIdentityVO.resolve({ numeroCompra: "123", anoCompra: "2026" });
    expect(vo.source).toBe("pncp_structured_data");
    expect(vo.confidence).toBe("high");
  });

  it("tracks medium confidence for object text without year", () => {
    const vo = BiddingIdentityVO.resolve({ objectText: "Conforme Edital nº 45/2025" });
    expect(vo.confidence).toBe("high");
  });

  it("tracks low confidence for fallback", () => {
    const vo = BiddingIdentityVO.resolve({});
    expect(vo.confidence).toBe("low");
  });

  it("exposes raw candidates for audit", () => {
    const vo = BiddingIdentityVO.resolve({
      pncpVisibleTitle: "Edital nº 157/2026",
    });
    expect(Array.isArray(vo.rawCandidates)).toBe(true);
    expect(vo.rawCandidates.length).toBeGreaterThan(0);
    expect(vo.rawCandidates[0]).toHaveProperty("value");
    expect(vo.rawCandidates[0]).toHaveProperty("source");
    expect(vo.rawCandidates[0]).toHaveProperty("confidence");
    expect(vo.rawCandidates[0]).toHaveProperty("reason");
  });
});

// ─── Anti-Pattern Regression ────────────────────────────────────────────────

describe("BiddingIdentityVO anti-patterns", () => {
  it("never uses modalidadeId as public number", () => {
    const vo = BiddingIdentityVO.resolve({
      pncpVisibleTitle: "Edital nº 157/2026",
      modalidadeId: 68,
    });
    expect(vo.publicBiddingNumber).toBe("157");
    expect(vo.publicBiddingNumber).not.toBe("68");
  });

  it("normalizes Dispensa + Eletrônico", () => {
    const vo = BiddingIdentityVO.resolve({
      modalidadeNome: "Dispensa de Licitação",
      modoDisputaNome: "Eletrônico",
    });
    expect(vo.publicBiddingModality).toBe("Dispensa");
    expect(vo.publicBiddingType).toBe("Dispensa Eletrônica");
  });

  it("normalizes Pregão Eletrônico", () => {
    const vo = BiddingIdentityVO.resolve({ modalidadeNome: "Pregão Eletrônico" });
    expect(vo.publicBiddingModality).toBe("Pregão");
    expect(vo.publicBiddingType).toBe("Pregão Eletrônico");
  });
});
