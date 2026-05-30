import type { PriceSourceGroup, PricingDecisionStatus } from "@prisma/client";

import type {
  CalculatedPricingScenario,
  SuggestionGroupStats
} from "@/server/services/pricing/types";

function roundCurrency(value: number | null) {
  if (value == null || !Number.isFinite(value)) {
    return null;
  }

  return Math.max(0, Math.round(value));
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function cappedConfidence(value: number | null | undefined, fallback = 0.35) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }

  return clamp(value, 0.05, 0.99);
}

export function calcularScoreRegularidadeRotulo(score: number) {
  if (score >= 85) {
    return "Regularidade alta";
  }

  if (score >= 60) {
    return "Atenção necessária";
  }

  return "Risco de habilitação";
}

export function calculatePricingScenario(input: {
  sourceGroup: PriceSourceGroup;
  selectedGroup: SuggestionGroupStats;
  costBasisGroup: SuggestionGroupStats | null;
  fallbackReferencePriceCents: number | null;
  freightCents: number;
  taxPercent: number;
  operationalPercent: number;
  minimumMarginPercent: number;
  targetMarginPercent: number;
}): CalculatedPricingScenario {
  const referencePriceCents =
    input.selectedGroup.recommendedPriceCents ?? input.fallbackReferencePriceCents ?? null;
  const costBasisCents = input.costBasisGroup?.recommendedPriceCents ?? null;

  if (costBasisCents == null) {
    return {
      sourceGroup: input.sourceGroup,
      decisionStatus: "INSUFFICIENT_DATA",
      confidence: Math.min(cappedConfidence(input.selectedGroup.confidence), 0.52),
      costBasisCents: null,
      referencePriceCents,
      totalCostCents: null,
      minimumViablePriceCents: null,
      targetPriceCents: null,
      competitivePriceCents: null,
      chosenPriceCents: null,
      estimatedMarginPercent: null,
      summary:
        "Ainda faltam base de custo própria ou cotação de fornecedor para sustentar uma decisão forte de preço.",
      limitations:
        "O sistema encontrou apenas sinais públicos de mercado. Adicione custo manual ou cotação de fornecedor.",
      metadata: {
        strength: "public_reference_only"
      }
    };
  }

  const totalCostCents = roundCurrency(
    costBasisCents +
      input.freightCents +
      costBasisCents * (input.taxPercent / 100) +
      costBasisCents * (input.operationalPercent / 100)
  );
  const minimumViablePriceCents = roundCurrency(
    totalCostCents != null
      ? totalCostCents / (1 - clamp(input.minimumMarginPercent / 100, 0.01, 0.95))
      : null
  );
  const targetPriceCents = roundCurrency(
    totalCostCents != null
      ? totalCostCents / (1 - clamp(input.targetMarginPercent / 100, 0.01, 0.95))
      : null
  );
  const safeReferenceDiscountCents =
    referencePriceCents != null ? roundCurrency(referencePriceCents * 0.97) : null;
  const competitivePriceCandidates = [targetPriceCents, referencePriceCents, safeReferenceDiscountCents]
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  const competitivePriceCents =
    competitivePriceCandidates.length > 0
      ? Math.min(...competitivePriceCandidates)
      : targetPriceCents;
  const chosenPriceCents =
    minimumViablePriceCents != null && competitivePriceCents != null
      ? Math.max(minimumViablePriceCents, competitivePriceCents)
      : targetPriceCents ?? minimumViablePriceCents;
  const estimatedMarginPercent =
    chosenPriceCents && totalCostCents && chosenPriceCents > 0
      ? clamp(((chosenPriceCents - totalCostCents) / chosenPriceCents) * 100, -100, 100)
      : null;

  let decisionStatus: PricingDecisionStatus = "COMPETITIVE_WITH_CAUTION";
  let summary =
    "Há margem positiva, mas a decisão ainda merece conferência operacional antes do envio da proposta.";
  const limitations = input.selectedGroup.limitations;
  let confidence = cappedConfidence((input.selectedGroup.confidence + (input.costBasisGroup?.confidence ?? 0.45)) / 2);

  if (
    chosenPriceCents == null ||
    minimumViablePriceCents == null ||
    totalCostCents == null ||
    referencePriceCents == null
  ) {
    decisionStatus = "INSUFFICIENT_DATA";
    summary = "A leitura de preço ainda não consegue fechar um cenário competitivo com segurança.";
    confidence = Math.min(confidence, 0.48);
  } else if (chosenPriceCents < minimumViablePriceCents || (estimatedMarginPercent ?? 0) < 0) {
    decisionStatus = "NOT_RECOMMENDED";
    summary =
      "O preço competitivo estimado ficaria abaixo da margem mínima viável. Melhor não seguir sem rever custo ou estratégia.";
    confidence = Math.max(confidence, 0.62);
  } else if (
    input.costBasisGroup?.sourceGroup !== "MANUAL_QUOTE" &&
    input.costBasisGroup?.sourceGroup !== "RETAIL_INTERNET"
  ) {
    decisionStatus = "COMPETITIVE_WITH_CAUTION";
    summary =
      "O cenário parece competitivo, mas a base de custo não é forte o suficiente para uma decisão automática firme.";
    confidence = Math.min(confidence, 0.66);
  } else if (referencePriceCents != null && chosenPriceCents <= referencePriceCents) {
    decisionStatus = "CAN_COMPETE";
    summary =
      "Há margem positiva com custo sustentado e o preço sugerido fica abaixo da referência pública observada.";
    confidence = Math.max(confidence, 0.74);
  }

  return {
    sourceGroup: input.sourceGroup,
    decisionStatus,
    confidence,
    costBasisCents,
    referencePriceCents,
    totalCostCents,
    minimumViablePriceCents,
    targetPriceCents,
    competitivePriceCents,
    chosenPriceCents,
    estimatedMarginPercent,
    summary,
    limitations,
    metadata: {
      safeReferenceDiscountCents,
      costBasisGroup: input.costBasisGroup?.sourceGroup ?? null
    }
  };
}
