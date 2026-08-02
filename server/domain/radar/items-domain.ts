/**
 * Domain: Radar Item Normalization — Pure functions for item parsing.
 *
 * Extracted from opportunity-item-normalization.ts (pure functions only).
 * No Prisma, no HTTP, no server dependencies.
 */

import { stripHtmlToText } from "@/lib/text";
import { normalizeObjectText, normalizeSearchText } from "./normalization";

export type RequirementFlags = {
  requiresBrand: boolean;
  requiresModel: boolean;
  requiresSample: boolean;
  requiresTechnicalCatalog: boolean;
  requiresWarranty: boolean;
  requiresInstallation: boolean;
  requiresTraining: boolean;
  requiresTechnicalAssistance: boolean;
  requiresAuthorizedReseller: boolean;
  requiresCertification: boolean;
};

export type NormalizedOpportunityItem = {
  sourceItemId: string | null;
  itemNumber: string | null;
  loteNumber: string | null;
  description: string;
  originalDescription: string;
  normalizedDescription: string;
  unit: string | null;
  quantity: number | null;
  estimatedUnitValue: number | null;
  estimatedTotalValue: number | null;
  brandRequired: boolean;
  modelRequired: boolean;
  sampleRequired: boolean;
  materialOuServico: string | null;
  materialOuServicoNome: string | null;
  catalogCode: string | null;
  catalogType: "CATMAT" | "CATSER" | null;
  catmatCode: string | null;
  catserCode: string | null;
  catalogCodeSource: string | null;
  catalogCodeConfidence: string | null;
  catalogName: string | null;
  categoryName: string | null;
  nomeMaterial: string | null;
  nomeServico: string | null;
  informacaoComplementar: string | null;
  rawPncpItem: Record<string, unknown> | null;
  requirementFlags: RequirementFlags;
  itemDataQuality: string;
  rawMetadata: Record<string, unknown>;
};

export type ItemSummary = {
  totalItems: number;
  totalEstimatedValue: number;
  averageEstimatedValue: number;
  maxEstimatedValue: number;
  minEstimatedValue: number;
  itemsWithCatalog: number;
  itemsWithRequirementFlags: number;
  materialCount: number;
  serviceCount: number;
};

// ─── Helpers ────────────────────────────────────────────────────────────────

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readString(obj: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function readNumber(obj: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string") {
      const parsed = Number(value.replace(/[^\d.-]/g, ""));
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}

function readMoney(obj: Record<string, unknown>, keys: string[]): number | null {
  const raw = readNumber(obj, keys);
  return raw != null ? Math.round(raw * 100) / 100 : null;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

// ─── Core Functions ─────────────────────────────────────────────────────────

export function detectRequirementFlags(description: string): RequirementFlags {
  const lower = normalizeSearchText(description);

  return {
    requiresBrand: /\b(marca|fabricante|brand|fornecedor|distribuidor)\b/.test(lower),
    requiresModel: /\b(modelo|versao|version|fingerprint|especificacao tecnica)\b/.test(lower),
    requiresSample: /\b(amostra|amostra tecnica|tirar amostra)\b/.test(lower),
    requiresTechnicalCatalog: /\b(catalogo tecnico|ficha tecnica|datasheet|manual tecnico)\b/.test(lower),
    requiresWarranty: /\b(garantia|warranty|assistencia tecnica)\b/.test(lower),
    requiresInstallation: /\b(instalacao|instalacao eletronica|montagem|configuracao)\b/.test(lower),
    requiresTraining: /\b(treinamento|capacitacao|instrucao)\b/.test(lower),
    requiresTechnicalAssistance: /\b(assistencia tecnica|suporte tecnico|help desk|helpdesk)\b/.test(lower),
    requiresAuthorizedReseller: /\b(autorizado|revenda|loja oficial|parceiro autorizado)\b/.test(lower),
    requiresCertification: /\b(certificacao|certificado|ISO|CE|ANATEL|INMETRO)\b/.test(lower),
  };
}

export function parseBrazilianNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return null;

  const cleaned = value.replace(/\./g, "").replace(/,/g, ".");
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function scoreItemDataQuality(item: {
  description: string;
  unit: string | null;
  quantity: number | null;
  estimatedUnitValue: number | null;
  estimatedTotalValue: number | null;
}): string {
  let score = 0;

  if (item.description && item.description.length >= 10) score += 30;
  if (item.description && item.description.length >= 50) score += 20;
  if (item.unit) score += 15;
  if (item.quantity != null && item.quantity > 0) score += 15;
  if (item.estimatedUnitValue != null && item.estimatedUnitValue > 0) score += 10;
  if (item.estimatedTotalValue != null && item.estimatedTotalValue > 0) score += 10;

  if (score >= 70) return "HIGH";
  if (score >= 40) return "MEDIUM";
  return "LOW";
}

export function summarizeNormalizedItems(items: NormalizedOpportunityItem[]): ItemSummary {
  const values = items.map((i) => i.estimatedTotalValue ?? 0).filter((v) => v > 0);
  const catalogItems = items.filter((i) => i.catalogCode != null);
  const withFlags = items.filter((i) =>
    Object.values(i.requirementFlags).some((v) => v)
  );
  const materials = items.filter((i) => i.materialOuServico === "M");
  const services = items.filter((i) => i.materialOuServico === "S");

  return {
    totalItems: items.length,
    totalEstimatedValue: values.reduce((a, b) => a + b, 0),
    averageEstimatedValue: values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : 0,
    maxEstimatedValue: values.length > 0 ? Math.max(...values) : 0,
    minEstimatedValue: values.length > 0 ? Math.min(...values) : 0,
    itemsWithCatalog: catalogItems.length,
    itemsWithRequirementFlags: withFlags.length,
    materialCount: materials.length,
    serviceCount: services.length,
  };
}

export function normalizePcpOpportunityItem(rawItem: unknown, index = 0): NormalizedOpportunityItem | null {
  const raw = asRecord(rawItem);
  if (!raw) return null;

  const originalDescription =
    readString(raw, ["descricao", "description", "itemDescription", "objeto", "itemDescricao", "resumo"]) ?? "";
  const description = normalizeWhitespace(originalDescription);
  if (!description) return null;

  const sourceItemId =
    readString(raw, ["codigo", "id", "codigoItem", "codigoLote", "itemCode", "sequencial", "numero"]) ?? `pcp-item-${index + 1}`;
  const itemNumber = readString(raw, ["numero", "numeroItem", "itemCode", "item", "sequencial"]) ?? String(index + 1);
  const loteNumber = readString(raw, ["lote", "numeroLote", "codigoLote"]);
  const unit = readString(raw, ["unidade", "unidadeMedida", "siglaUnidade"]);
  const quantity = readNumber(raw, ["quantidade", "qtd", "qtde"]);
  const estimatedUnitValue = readMoney(raw, [
    "valorReferencia", "valorUnitarioEstimado", "valorUnitario", "precoUnitario", "estimatedUnitValue"
  ]);
  const estimatedTotalValue =
    readMoney(raw, ["valorTotal", "valorTotalEstimado", "estimatedTotalValue"]) ??
    (quantity != null && estimatedUnitValue != null ? roundMoney(quantity * estimatedUnitValue) : null);
  const normalizedDescription = normalizeObjectText(description);
  const requirementFlags = detectRequirementFlags(description);
  const itemDataQuality = scoreItemDataQuality({ description, unit, quantity, estimatedUnitValue, estimatedTotalValue });

  const materialOuServico = readString(raw, ["materialOuServico"])?.toUpperCase() ?? null;
  const materialOuServicoNome = readString(raw, ["materialOuServicoNome"]);
  const catalogCode = readString(raw, [
    "catalogoCodigoItem", "catalogCode", "codigoCatalogo", "catmat", "catser", "codigoMaterialServico"
  ]);

  const catalogTypeFromRaw = readString(raw, ["catalogType"])?.toUpperCase() ?? null;
  let catalogType: "CATMAT" | "CATSER" | null = null;
  if (materialOuServico === "M") catalogType = "CATMAT";
  else if (materialOuServico === "S") catalogType = "CATSER";
  else if (catalogTypeFromRaw === "CATMAT" || catalogTypeFromRaw === "CATSER") catalogType = catalogTypeFromRaw;

  const catmatCode = readString(raw, ["catmatCode", "catmat"]) ?? (catalogType === "CATMAT" ? catalogCode : null);
  const catserCode = readString(raw, ["catserCode", "catser"]) ?? (catalogType === "CATSER" ? catalogCode : null);
  const catalogCodeSource = (catmatCode || catserCode) ? (readString(raw, ["catalogCodeSource"]) ?? "PNCP_ITEM") : readString(raw, ["catalogCodeSource"]);
  const catalogCodeConfidence = (catmatCode || catserCode) ? (readString(raw, ["catalogCodeConfidence"]) ?? "HIGH") : readString(raw, ["catalogCodeConfidence"]);
  const catalogName = readString(raw, ["catalogo", "catalogName"]);
  const categoryName = readString(raw, ["categoriaItemCatalogo", "categoryName"]);
  const nomeMaterial = readString(raw, ["nomeMaterial"]);
  const nomeServico = readString(raw, ["nomeServico"]);
  const informacaoComplementar = readString(raw, ["informacaoComplementar"]);

  return {
    sourceItemId,
    itemNumber,
    loteNumber,
    description,
    originalDescription,
    normalizedDescription,
    unit,
    quantity,
    estimatedUnitValue,
    estimatedTotalValue,
    brandRequired: requirementFlags.requiresBrand,
    modelRequired: requirementFlags.requiresModel,
    sampleRequired: requirementFlags.requiresSample,
    materialOuServico,
    materialOuServicoNome,
    catalogCode,
    catalogType,
    catmatCode,
    catserCode,
    catalogCodeSource,
    catalogCodeConfidence,
    catalogName,
    categoryName,
    nomeMaterial,
    nomeServico,
    informacaoComplementar,
    rawPncpItem: raw,
    requirementFlags,
    itemDataQuality,
    rawMetadata: {
      originalRawItem: raw,
      originalDescription,
      normalizedDescription,
      catalogCode,
      materialOuServico,
      materialOuServicoNome,
      catalogType,
      catmatCode,
      catserCode,
      catalogCodeSource,
      catalogCodeConfidence,
      catalogName,
      categoryName,
      nomeMaterial,
      nomeServico,
      informacaoComplementar
    }
  };
}
