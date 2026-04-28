import { normalizeSearchText } from "@/lib/text";

export type ProposalItemCandidate = {
  itemNumber?: string | null;
  loteNumber?: string | null;
  description?: string | null;
  unit?: string | null;
  quantity?: number | null;
  estimatedUnitValue?: number | null;
  estimatedTotalValue?: number | null;
  referenceUnitPriceCents?: number | null;
  referenceTotalPriceCents?: number | null;
  source?: string | null;
  extractionMethod?: string | null;
  inItemTable?: boolean;
};

export type ProposalItemValidationResult = {
  valid: boolean;
  reason: string;
  confidence: number;
};

const LEGAL_CLAUSE_PHRASES = [
  "o impedimento",
  "a vedacao",
  "nao havendo",
  "sera considerado",
  "sera exigido",
  "devera apresentar",
  "nos termos",
  "conforme disposto",
  "e facultado",
  "fica estabelecido",
  "da habilitacao",
  "das sancoes",
  "do julgamento",
  "da impugnacao",
  "do recurso",
  "da contratacao",
  "das obrigacoes",
  "do pagamento",
  "da fiscalizacao",
  "da execucao contratual"
];

const GENERIC_DESCRIPTIONS = new Set([
  "item",
  "lote",
  "grupo",
  "servico",
  "servicos",
  "produto",
  "produtos",
  "material",
  "materiais",
  "objeto",
  "contratacao"
]);

const HIERARCHICAL_CLAUSE_PREFIX = /^\s*\d{1,2}(?:\.\d{1,3}){1,5}\.?\s+/;

export function isValidProposalItem(candidate: ProposalItemCandidate): ProposalItemValidationResult {
  const description = normalizeWhitespace(candidate.description ?? "");
  const normalizedDescription = normalizeSearchText(description);
  const hasItemOrLot = Boolean(candidate.itemNumber?.trim() || candidate.loteNumber?.trim());
  const hasUnit = Boolean(candidate.unit?.trim());
  const hasQuantity =
    typeof candidate.quantity === "number" &&
    Number.isFinite(candidate.quantity) &&
    candidate.quantity > 0;
  const hasEstimatedValue =
    positiveNumber(candidate.estimatedUnitValue) ||
    positiveNumber(candidate.estimatedTotalValue) ||
    positiveNumber(candidate.referenceUnitPriceCents) ||
    positiveNumber(candidate.referenceTotalPriceCents);
  const inItemTable = candidate.inItemTable === true || isStructuredSource(candidate.source);

  if (!description) {
    return reject("missing_description");
  }

  if (looksLikeLegalClause(description)) {
    return reject("legal_or_administrative_clause");
  }

  if (HIERARCHICAL_CLAUSE_PREFIX.test(description) && !inItemTable) {
    return reject("hierarchical_clause_number_outside_item_table");
  }

  if (description.length < 12 || GENERIC_DESCRIPTIONS.has(normalizedDescription)) {
    return reject("description_too_short_or_generic");
  }

  if (!hasItemOrLot) {
    return reject("missing_item_or_lot_number");
  }

  if (!hasUnit || !hasQuantity) {
    return reject("missing_reliable_unit_or_quantity");
  }

  let confidence = 0.62;
  if (inItemTable) confidence += 0.12;
  if (isStructuredSource(candidate.source)) confidence += 0.18;
  if (hasEstimatedValue) confidence += 0.08;
  if (description.length >= 28) confidence += 0.05;

  return {
    valid: confidence >= 0.72,
    reason: confidence >= 0.72 ? "strong_licitavel_item_signals" : "weak_licitavel_item_signals",
    confidence: roundConfidence(confidence)
  };
}

export function looksLikeLegalClause(description: string) {
  const normalized = normalizeSearchText(description);
  const withoutNumber = normalizeSearchText(description.replace(HIERARCHICAL_CLAUSE_PREFIX, ""));

  return LEGAL_CLAUSE_PHRASES.some(
    (phrase) =>
      normalized.includes(phrase) ||
      withoutNumber.startsWith(phrase)
  );
}

function reject(reason: string): ProposalItemValidationResult {
  return { valid: false, reason, confidence: 0 };
}

function positiveNumber(value: number | null | undefined) {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isStructuredSource(source: string | null | undefined) {
  const normalized = normalizeSearchText(source ?? "");
  return normalized.includes("pncp_structured") || normalized === "portal" || normalized === "pncp";
}

function normalizeWhitespace(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function roundConfidence(value: number) {
  return Math.max(0, Math.min(1, Number(value.toFixed(2))));
}
