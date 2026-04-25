import { splitSearchTokens } from "@/lib/text";

import type {
  PriceMatchEvaluation,
  PricingProviderSearchInput,
  ProviderPriceReference
} from "@/server/services/pricing/types";

function unique(tokens: string[]) {
  return [...new Set(tokens.filter(Boolean))];
}

function tokenOverlap(left: string[], right: string[]) {
  const rightSet = new Set(right);
  return left.filter((token) => rightSet.has(token)).length;
}

function normalizeUnit(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const normalized = value.trim().toLowerCase();

  if (normalized.startsWith("un")) {
    return "unidade";
  }

  if (normalized.startsWith("serv")) {
    return "servico";
  }

  return normalized;
}

function detectAccessoryMismatch(
  requiredTokens: string[],
  titleTokens: string[],
  itemCategory: string | null
) {
  if (itemCategory !== "informatica") {
    return false;
  }

  const requiresNotebook =
    requiredTokens.includes("notebook") || requiredTokens.includes("laptop");
  const titleHasAccessory = [
    "mouse",
    "teclado",
    "fonte",
    "carregador",
    "case",
    "mochila",
    "suporte"
  ].some((token) => titleTokens.includes(token));

  return requiresNotebook && titleHasAccessory;
}

export function evaluatePriceMatch(input: {
  item: PricingProviderSearchInput;
  reference: ProviderPriceReference;
}): PriceMatchEvaluation {
  const reasons: string[] = [];
  const itemTokens = unique(splitSearchTokens(input.item.normalizedDescription));
  const titleTokens = unique(splitSearchTokens(input.reference.normalizedTitle));
  const overlap = tokenOverlap(itemTokens, titleTokens);
  const requiredHits = tokenOverlap(input.item.requiredTerms, titleTokens);
  const bannedHits = tokenOverlap(input.item.bannedTerms, titleTokens);
  const unitMatch =
    normalizeUnit(input.item.unit) &&
    normalizeUnit((input.reference.metadata?.unit as string | undefined) ?? null) ===
      normalizeUnit(input.item.unit)
      ? 1
      : 0;

  let score = Math.min(100, overlap * 8 + requiredHits * 10 + unitMatch * 5);

  if (input.item.catmat && input.reference.metadata?.catmat === input.item.catmat) {
    score += 18;
    reasons.push("CATMAT aderente.");
  }

  if (input.item.catser && input.reference.metadata?.catser === input.item.catser) {
    score += 18;
    reasons.push("CATSER aderente.");
  }

  const attributeHits = Object.values(input.item.extractedAttributes)
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .reduce((total, attribute) => {
      const tokens = splitSearchTokens(attribute);
      return total + (tokenOverlap(tokens, titleTokens) > 0 ? 1 : 0);
    }, 0);

  if (attributeHits > 0) {
    score += attributeHits * 6;
    reasons.push("Atributos técnicos compatíveis.");
  }

  if (bannedHits > 0) {
    score -= 35;
    reasons.push("Resultado contém termos banidos.");
  }

  if (detectAccessoryMismatch(itemTokens, titleTokens, input.item.extractedAttributes.category)) {
    score -= 40;
    reasons.push("Resultado parece acessório e não o produto principal.");
  }

  if (input.reference.confidence < 0.45) {
    score -= 10;
    reasons.push("Fonte com baixa confiança de captura.");
  }

  if (input.reference.metadata?.stale === true) {
    score -= 25;
    reasons.push("Referência antiga para precificação atual.");
  }

  const accepted = score >= 38 && bannedHits === 0;

  if (!accepted && reasons.length === 0) {
    reasons.push("Aderência insuficiente para recomendar esta referência.");
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    accepted,
    reasons
  };
}
