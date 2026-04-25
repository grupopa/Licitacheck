import { describe, expect, it } from "vitest";

import { evaluatePriceMatch } from "@/server/services/pricing/matching-engine";
import { buildNormalizedItemInput, normalizeItemDescription } from "@/server/services/pricing/normalization";
import { calculatePricingScenario } from "@/server/services/pricing/pricing-calculator";
import type {
  PricingProviderSearchInput,
  ProviderPriceReference,
  SuggestionGroupStats
} from "@/server/services/pricing/types";

function group(input: Partial<SuggestionGroupStats> = {}): SuggestionGroupStats {
  return {
    sourceGroup: input.sourceGroup ?? "MANUAL_QUOTE",
    lowestPriceCents: input.lowestPriceCents ?? 90000,
    highestPriceCents: input.highestPriceCents ?? 120000,
    averagePriceCents: input.averagePriceCents ?? 100000,
    medianPriceCents: input.medianPriceCents ?? 100000,
    recommendedPriceCents: input.recommendedPriceCents ?? 100000,
    confidence: input.confidence ?? 0.86,
    purpose: input.purpose ?? "Base de teste.",
    limitations: input.limitations ?? "Conferir escopo antes de ofertar.",
    referencesCount: input.referencesCount ?? 3
  };
}

function providerInput(description: string): PricingProviderSearchInput {
  const normalized = buildNormalizedItemInput({
    title: description,
    unit: "unidade",
    quantity: 1
  });

  return {
    userId: "user-1",
    analysisId: "analysis-1",
    editalItemId: "item-1",
    query: normalized.title,
    normalizedDescription: normalized.normalizedDescription,
    unit: normalized.unit,
    quantity: normalized.quantity,
    extractedAttributes: normalized.attributes,
    bannedTerms: normalized.bannedTerms,
    requiredTerms: normalized.requiredTerms
  };
}

function reference(input: Partial<ProviderPriceReference> = {}): ProviderPriceReference {
  const title = input.title ?? "Notebook Dell i5 16gb ram 512gb ssd";

  return {
    sourceGroup: input.sourceGroup ?? "RETAIL_INTERNET",
    sourceType: input.sourceType ?? "GOOGLE_SHOPPING",
    title,
    normalizedTitle: normalizeItemDescription(title),
    priceCents: input.priceCents ?? 320000,
    seller: input.seller ?? "Loja teste",
    url: input.url ?? "https://example.com/produto",
    confidence: input.confidence ?? 0.72,
    capturedAt: input.capturedAt ?? new Date("2026-04-25T12:00:00.000Z"),
    metadata: input.metadata ?? {},
    rawPayload: input.rawPayload ?? {}
  };
}

describe("pricing intelligence engine", () => {
  it("normaliza descrições preservando termos técnicos importantes", () => {
    expect(normalizeItemDescription("Notebook 16GB, SSD NVMe 512GB - USB-C")).toContain(
      "notebook 16gb"
    );
    expect(normalizeItemDescription("Notebook 16GB, SSD NVMe 512GB - USB-C")).toContain(
      "usb-c"
    );
  });

  it("rejeita resultado de varejo com termo banido", () => {
    const match = evaluatePriceMatch({
      item: providerInput("Notebook empresarial i5 16gb ram 512gb ssd"),
      reference: reference({
        title: "Notebook empresarial usado i5 16gb ram 512gb ssd"
      })
    });

    expect(match.accepted).toBe(false);
    expect(match.reasons.join(" ")).toContain("termos banidos");
  });

  it("não cria decisão forte quando só existe referência pública sem custo", () => {
    const scenario = calculatePricingScenario({
      sourceGroup: "PNCP_PUBLIC",
      selectedGroup: group({
        sourceGroup: "PNCP_PUBLIC",
        recommendedPriceCents: 150000,
        confidence: 0.82
      }),
      costBasisGroup: null,
      fallbackReferencePriceCents: 160000,
      freightCents: 0,
      taxPercent: 0,
      operationalPercent: 0,
      minimumMarginPercent: 8,
      targetMarginPercent: 18
    });

    expect(scenario.decisionStatus).toBe("INSUFFICIENT_DATA");
    expect(scenario.confidence).toBeLessThanOrEqual(0.52);
  });

  it("calcula cenário competitivo quando há custo sustentado abaixo da referência", () => {
    const costBasis = group({
      sourceGroup: "MANUAL_QUOTE",
      recommendedPriceCents: 100000,
      confidence: 0.9
    });
    const scenario = calculatePricingScenario({
      sourceGroup: "PNCP_PUBLIC",
      selectedGroup: group({
        sourceGroup: "PNCP_PUBLIC",
        recommendedPriceCents: 160000,
        confidence: 0.78
      }),
      costBasisGroup: costBasis,
      fallbackReferencePriceCents: 160000,
      freightCents: 10000,
      taxPercent: 5,
      operationalPercent: 5,
      minimumMarginPercent: 8,
      targetMarginPercent: 18
    });

    expect(scenario.decisionStatus).toBe("CAN_COMPETE");
    expect(scenario.chosenPriceCents).toBeGreaterThanOrEqual(scenario.minimumViablePriceCents ?? 0);
    expect(scenario.estimatedMarginPercent).toBeGreaterThan(0);
  });
});
