import { Prisma, type OpportunityItemDataQuality, type OpportunitySource } from "@prisma/client";

import { stripHtmlToText } from "@/lib/text";
import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { isValidProposalItem } from "@/server/services/proposal-item-validation";
import { normalizeObjectText, normalizeSearchText } from "@/server/services/radar/opportunity-normalization";
import type {
  PncpPurchaseItem,
  RadarOpportunity
} from "@/server/services/radar/radar-server-types";

const itemLogger = logger.child({ scope: "radar-opportunity-items" });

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
  itemDataQuality: OpportunityItemDataQuality;
  rawMetadata: Record<string, unknown>;
};

type PcpRawItem = Record<string, unknown>;

const emptyRequirementFlags: RequirementFlags = {
  requiresBrand: false,
  requiresModel: false,
  requiresSample: false,
  requiresTechnicalCatalog: false,
  requiresWarranty: false,
  requiresInstallation: false,
  requiresTraining: false,
  requiresTechnicalAssistance: false,
  requiresAuthorizedReseller: false,
  requiresCertification: false
};

export function normalizePcpOpportunityItem(rawItem: unknown, index = 0): NormalizedOpportunityItem | null {
  const raw = asRecord(rawItem);
  if (!raw) {
    return null;
  }

  const originalDescription =
    readString(raw, ["descricao", "description", "itemDescription", "objeto", "itemDescricao", "resumo"]) ?? "";
  const description = normalizeWhitespace(originalDescription);
  if (!description) {
    return null;
  }

  const sourceItemId =
    readString(raw, ["codigo", "id", "codigoItem", "codigoLote", "itemCode", "sequencial", "numero"]) ?? `pcp-item-${index + 1}`;
  const itemNumber = readString(raw, ["numero", "numeroItem", "itemCode", "item", "sequencial"]) ?? String(index + 1);
  const loteNumber = readString(raw, ["lote", "numeroLote", "codigoLote"]);
  const unit = readString(raw, ["unidade", "unidadeMedida", "siglaUnidade"]);
  const quantity = readNumber(raw, ["quantidade", "qtd", "qtde"]);
  const estimatedUnitValue = readMoney(raw, [
    "valorReferencia",
    "valorUnitarioEstimado",
    "valorUnitario",
    "precoUnitario",
    "estimatedUnitValue"
  ]);
  const estimatedTotalValue =
    readMoney(raw, ["valorTotal", "valorTotalEstimado", "estimatedTotalValue"]) ??
    (quantity != null && estimatedUnitValue != null
      ? roundMoney(quantity * estimatedUnitValue)
      : null);
  const normalizedDescription = normalizeObjectText(description);
  const requirementFlags = detectRequirementFlags(description);
  const itemDataQuality = scoreItemDataQuality({
    description,
    unit,
    quantity,
    estimatedUnitValue,
    estimatedTotalValue
  });
  const materialOuServico =
    readString(raw, ["materialOuServico"])?.toUpperCase() ?? null;
  const materialOuServicoNome = readString(raw, ["materialOuServicoNome"]);
  const catalogCode = readString(raw, [
    "catalogoCodigoItem",
    "catalogCode",
    "codigoCatalogo",
    "catmat",
    "catser",
    "codigoMaterialServico"
  ]);
  const catalogTypeFromRaw = readString(raw, ["catalogType"])?.toUpperCase() ?? null;
  let catalogType: "CATMAT" | "CATSER" | null = null;

  if (materialOuServico === "M") {
    catalogType = "CATMAT";
  } else if (materialOuServico === "S") {
    catalogType = "CATSER";
  } else if (catalogTypeFromRaw === "CATMAT" || catalogTypeFromRaw === "CATSER") {
    catalogType = catalogTypeFromRaw;
  }

  const catmatCode =
    readString(raw, ["catmatCode", "catmat"]) ?? (catalogType === "CATMAT" ? catalogCode : null);
  const catserCode =
    readString(raw, ["catserCode", "catser"]) ?? (catalogType === "CATSER" ? catalogCode : null);
  const catalogCodeSource =
    catmatCode || catserCode
      ? readString(raw, ["catalogCodeSource"]) ?? "PNCP_ITEM"
      : readString(raw, ["catalogCodeSource"]);
  const catalogCodeConfidence =
    catmatCode || catserCode
      ? readString(raw, ["catalogCodeConfidence"]) ?? "HIGH"
      : readString(raw, ["catalogCodeConfidence"]);
  const catalogName = readString(raw, ["catalogo", "catalogName"]);
  const categoryName = readString(raw, ["categoriaItemCatalogo", "categoryName"]);
  const nomeMaterial = readString(raw, ["nomeMaterial"]);
  const nomeServico = readString(raw, ["nomeServico"]);
  const informacaoComplementar = readString(raw, ["informacaoComplementar"]);
  const validation = isValidProposalItem({
    itemNumber,
    loteNumber,
    description,
    unit,
    quantity,
    estimatedUnitValue,
    estimatedTotalValue,
    source: readString(raw, ["source"]) ?? undefined,
    inItemTable: true
  });

  if (!validation.valid) {
    itemLogger.warn("Opportunity item rejected by proposal item validation.", {
      sourceItemId,
      itemNumber,
      loteNumber,
      reason: validation.reason,
      confidence: validation.confidence,
      descriptionPreview: description.slice(0, 140)
    });
    return null;
  }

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

export async function saveNormalizedOpportunityItems(input: {
  opportunityId: string;
  source: OpportunitySource;
  rawItems: unknown[];
}) {
  const rejectionReasons: Record<string, number> = {};
  const normalized = input.rawItems
    .map((item, index) => {
      const normalizedItem = coerceNormalizedOpportunityItem(item) ?? normalizePcpOpportunityItem(item, index);
      if (!normalizedItem) {
        rejectionReasons.unparseable_or_invalid_item = (rejectionReasons.unparseable_or_invalid_item ?? 0) + 1;
      }
      return normalizedItem;
    })
    .filter((item): item is NormalizedOpportunityItem => item !== null);
  const skipped = input.rawItems.length - normalized.length;
  const summary = summarizeNormalizedItems(normalized);

  await prisma.$transaction(async (tx) => {
    await tx.radarOpportunityItem.deleteMany({
      where: {
        opportunityId: input.opportunityId,
        source: input.source
      }
    });

    if (normalized.length > 0) {
      await tx.radarOpportunityItem.createMany({
        data: normalized.map((item) => ({
          opportunityId: input.opportunityId,
          source: input.source,
          sourceItemId: item.sourceItemId,
          itemNumber: item.itemNumber,
          loteNumber: item.loteNumber,
          description: item.description,
          originalDescription: item.originalDescription,
          normalizedDescription: item.normalizedDescription,
          unit: item.unit,
          quantity: item.quantity,
          estimatedUnitValue: item.estimatedUnitValue,
          estimatedTotalValue: item.estimatedTotalValue,
          materialOuServico: item.materialOuServico,
          materialOuServicoNome: item.materialOuServicoNome,
          catalogCode: item.catalogCode,
          catalogType: item.catalogType,
          catmatCode: item.catmatCode,
          catserCode: item.catserCode,
          catalogCodeSource: item.catalogCodeSource,
          catalogCodeConfidence: item.catalogCodeConfidence,
          catalogCodeUpdatedAt: item.catalogCodeSource ? new Date() : null,
          catalogName: item.catalogName,
          categoryName: item.categoryName,
          nomeMaterial: item.nomeMaterial,
          nomeServico: item.nomeServico,
          informacaoComplementar: item.informacaoComplementar,
          rawPncpItem: item.rawPncpItem == null ? Prisma.JsonNull : toPrismaJson(item.rawPncpItem),
          requirementFlags: toPrismaJson(item.requirementFlags),
          itemDataQuality: item.itemDataQuality,
          rawMetadata: toPrismaJson(item.rawMetadata)
        }))
      });
    }

    await tx.radarOpportunityIndex.update({
      where: {
        numeroControlePncp: input.opportunityId
      },
      data: {
        normalizedItemCount: summary.count,
        normalizedItemsEstimatedTotalValue: summary.estimatedTotalValue,
        normalizedItemsQuality: summary.overallQuality
      }
    });

    // Enrich the searchable index field with item descriptions and
    // catalog codes so keyword/catalog searches can find opportunities
    // even when the matching text only appears inside items.
    const itemSearchText = normalized
      .map((item) => {
        const parts = [item.normalizedDescription];
        if (item.catalogCode) {
          parts.push(item.catalogCode);
        }
        return parts.filter(Boolean).join(" ");
      })
      .filter(Boolean)
      .join(" ");

    if (itemSearchText) {
      const current = await tx.radarOpportunityIndex.findUnique({
        where: { numeroControlePncp: input.opportunityId },
        select: { queryTextNormalized: true }
      });

      const existingText = current?.queryTextNormalized ?? "";
      // Avoid duplicating tokens that are already present in the main index.
      const existingTokens = new Set(existingText.split(/\s+/).filter(Boolean));
      const newTokens = itemSearchText
        .split(/\s+/)
        .filter(Boolean)
        .filter((token) => !existingTokens.has(token));

      if (newTokens.length > 0) {
        await tx.radarOpportunityIndex.update({
          where: { numeroControlePncp: input.opportunityId },
          data: {
            queryTextNormalized: [existingText, ...newTokens]
              .filter(Boolean)
              .join(" ")
              .slice(0, 2600)
          }
        });
      }
    }
  });

  itemLogger.info("Normalized opportunity items saved.", {
    opportunityId: input.opportunityId,
    source: input.source,
    rawItemsFetched: input.rawItems.length,
    normalizedItemsSaved: normalized.length,
    itemsSkipped: skipped,
    rejectionReasons,
    sourceUsed: input.source === "PORTAL" ? "PNCP estruturado/portal" : input.source,
    qualityDistribution: summary.qualityDistribution,
    requirementFlagsDetected: summary.requirementFlagsDetected
  });

  return {
    saved: normalized.length,
    skipped,
    summary
  };
}

export function summarizeNormalizedItems(items: NormalizedOpportunityItem[]) {
  const qualityDistribution = items.reduce(
    (accumulator, item) => {
      accumulator[item.itemDataQuality] += 1;
      return accumulator;
    },
    { HIGH: 0, MEDIUM: 0, LOW: 0 } satisfies Record<OpportunityItemDataQuality, number>
  );
  const estimatedTotalValue = items
    .map((item) => item.estimatedTotalValue)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value))
    .reduce((sum, value) => sum + value, 0);
  const requirementFlagsDetected = items.reduce(
    (accumulator, item) => {
      for (const [flag, detected] of Object.entries(item.requirementFlags)) {
        if (detected) {
          accumulator[flag] = (accumulator[flag] ?? 0) + 1;
        }
      }
      return accumulator;
    },
    {} as Record<string, number>
  );

  return {
    count: items.length,
    estimatedTotalValue: estimatedTotalValue > 0 ? roundMoney(estimatedTotalValue) : null,
    overallQuality: resolveOverallQuality(qualityDistribution, items.length),
    qualityDistribution,
    requirementFlagsDetected
  };
}

function coerceNormalizedOpportunityItem(value: unknown): NormalizedOpportunityItem | null {
  const record = asRecord(value);
  if (!record) {
    return null;
  }

  const description = readString(record, ["description"]);
  const originalDescription = readString(record, ["originalDescription"]) ?? description;
  const normalizedDescription = readString(record, ["normalizedDescription"]);
  const quality = record.itemDataQuality;
  const requirementFlags = asRecord(record.requirementFlags);
  if (
    !description ||
    !originalDescription ||
    !normalizedDescription ||
    (quality !== "HIGH" && quality !== "MEDIUM" && quality !== "LOW") ||
    !requirementFlags
  ) {
    return null;
  }

  const flags = {
    ...emptyRequirementFlags,
    ...Object.fromEntries(
      Object.entries(requirementFlags).map(([key, detected]) => [key, detected === true])
    )
  };
  const itemNumber = readString(record, ["itemNumber"]);
  const loteNumber = readString(record, ["loteNumber"]);
  const unit = readString(record, ["unit"]);
  const quantity = readNumber(record, ["quantity"]);
  const estimatedUnitValue = readMoney(record, ["estimatedUnitValue"]);
  const estimatedTotalValue = readMoney(record, ["estimatedTotalValue"]);
  const validation = isValidProposalItem({
    itemNumber,
    loteNumber,
    description,
    unit,
    quantity,
    estimatedUnitValue,
    estimatedTotalValue,
    source: readString(record, ["source"]) ?? undefined,
    inItemTable: true
  });

  if (!validation.valid) {
    itemLogger.warn("Coerced opportunity item rejected by proposal item validation.", {
      itemNumber,
      loteNumber,
      reason: validation.reason,
      confidence: validation.confidence,
      descriptionPreview: description.slice(0, 140)
    });
    return null;
  }

  return {
    sourceItemId: readString(record, ["sourceItemId"]),
    itemNumber,
    loteNumber,
    description,
    originalDescription,
    normalizedDescription,
    unit,
    quantity,
    estimatedUnitValue,
    estimatedTotalValue,
    brandRequired: record.brandRequired === true || flags.requiresBrand,
    modelRequired: record.modelRequired === true || flags.requiresModel,
    sampleRequired: record.sampleRequired === true || flags.requiresSample,
    materialOuServico: readString(record, ["materialOuServico"]),
    materialOuServicoNome: readString(record, ["materialOuServicoNome"]),
    catalogCode: readString(record, ["catalogCode"]),
    catalogType:
      readString(record, ["catalogType"]) === "CATMAT"
        ? "CATMAT"
        : readString(record, ["catalogType"]) === "CATSER"
          ? "CATSER"
          : null,
    catmatCode: readString(record, ["catmatCode"]),
    catserCode: readString(record, ["catserCode"]),
    catalogCodeSource: readString(record, ["catalogCodeSource"]),
    catalogCodeConfidence: readString(record, ["catalogCodeConfidence"]),
    catalogName: readString(record, ["catalogName"]),
    categoryName: readString(record, ["categoryName"]),
    nomeMaterial: readString(record, ["nomeMaterial"]),
    nomeServico: readString(record, ["nomeServico"]),
    informacaoComplementar: readString(record, ["informacaoComplementar"]),
    rawPncpItem: asRecord(record.rawPncpItem),
    requirementFlags: flags,
    itemDataQuality: quality,
    rawMetadata: {
      originalRawItem: record.rawMetadata ?? record,
      originalDescription,
      normalizedDescription,
      catalogCode: readString(record, ["catalogCode"]),
      materialOuServico: readString(record, ["materialOuServico"]),
      materialOuServicoNome: readString(record, ["materialOuServicoNome"]),
      catalogType: readString(record, ["catalogType"]),
      catmatCode: readString(record, ["catmatCode"]),
      catserCode: readString(record, ["catserCode"]),
      catalogCodeSource: readString(record, ["catalogCodeSource"]),
      catalogCodeConfidence: readString(record, ["catalogCodeConfidence"]),
      catalogName: readString(record, ["catalogName"]),
      categoryName: readString(record, ["categoryName"]),
      nomeMaterial: readString(record, ["nomeMaterial"]),
      nomeServico: readString(record, ["nomeServico"]),
      informacaoComplementar: readString(record, ["informacaoComplementar"])
    }
  };
}

export function detectRequirementFlags(description: string): RequirementFlags {
  const normalized = normalizeObjectText(description);
  const flags = { ...emptyRequirementFlags };

  flags.requiresBrand = /\bmarca\s+(?:e|\/)\s+modelo\b|\binformar\s+marca\b|\bmarca\s+do\s+produto\b/.test(normalized);
  flags.requiresModel = /\bmarca\s+(?:e|\/)\s+modelo\b|\binformar\s+modelo\b|\bmodelo\s+do\s+produto\b/.test(normalized);
  flags.requiresSample = /\bamostra\b|\bapresentacao\s+de\s+amostra\b|\bapresentar\s+amostra\b/.test(normalized);
  flags.requiresTechnicalCatalog =
    /\bapresentar\s+catalogo\b|\bapresentacao\s+de\s+catalogo\b|\bcat[aá]logo\s+tecnico\b|\bficha\s+tecnica\b/.test(normalized);
  flags.requiresWarranty = /\bgarantia\s+minima\b|\bgarantia\s+de\s+\d+|\bcom\s+garantia\b/.test(normalized);
  flags.requiresInstallation = /\binstalacao\s+inclusa\b|\bcom\s+instalacao\b|\binclui\s+instalacao\b|\binstalado\b/.test(normalized);
  flags.requiresTraining = /\btreinamento\b|\bcapacitacao\b|\btreinar\b/.test(normalized);
  flags.requiresTechnicalAssistance =
    /\bassistencia\s+tecnica\s+autorizada\b|\bassistencia\s+tecnica\b|\bsuporte\s+tecnico\b/.test(normalized);
  flags.requiresAuthorizedReseller =
    /\brevenda\s+autorizada\b|\bdistribuidor\s+autorizado\b|\brevendedor\s+autorizado\b/.test(normalized);
  flags.requiresCertification =
    /\bcertificacao\b|\bcertificado\s+(?:inmetro|anatel|iso|abnt)\b|\bselo\s+(?:inmetro|anatel)\b/.test(normalized);

  return flags;
}

function scoreItemDataQuality(input: {
  description: string;
  unit: string | null;
  quantity: number | null;
  estimatedUnitValue: number | null;
  estimatedTotalValue: number | null;
}): OpportunityItemDataQuality {
  const hasDescription = input.description.trim().length > 0;
  const hasQuantity = typeof input.quantity === "number" && Number.isFinite(input.quantity) && input.quantity > 0;
  const hasUnit = Boolean(input.unit?.trim());
  const hasEstimatedValue =
    (typeof input.estimatedUnitValue === "number" && input.estimatedUnitValue > 0) ||
    (typeof input.estimatedTotalValue === "number" && input.estimatedTotalValue > 0);

  if (hasDescription && hasQuantity && hasUnit && hasEstimatedValue) {
    return "HIGH";
  }

  if (hasDescription && (hasQuantity || hasUnit)) {
    return "MEDIUM";
  }

  return "LOW";
}

function resolveOverallQuality(
  distribution: Record<OpportunityItemDataQuality, number>,
  total: number
): OpportunityItemDataQuality | null {
  if (total === 0) {
    return null;
  }

  if (distribution.HIGH / total >= 0.7) {
    return "HIGH";
  }

  if ((distribution.HIGH + distribution.MEDIUM) / total >= 0.7) {
    return "MEDIUM";
  }

  return "LOW";
}

function readString(record: PcpRawItem, keys: string[]) {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return normalizeWhitespace(stripHtmlToText(value));
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return null;
}

function readNumber(record: PcpRawItem, keys: string[]) {
  for (const key of keys) {
    const value = parseBrazilianNumber(record[key]);
    if (value != null) return value;
  }
  return null;
}

function readMoney(record: PcpRawItem, keys: string[]) {
  const value = readNumber(record, keys);
  return value == null ? null : roundMoney(value);
}

export function parseBrazilianNumber(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string" || !value.trim()) return null;

  const compact = value.replace(/[^\d,.-]/g, "");
  if (!compact) return null;
  const lastComma = compact.lastIndexOf(",");
  const lastDot = compact.lastIndexOf(".");
  const decimalIndex = Math.max(lastComma, lastDot);
  const normalized =
    decimalIndex >= 0
      ? `${compact.slice(0, decimalIndex).replace(/[^\d-]/g, "") || "0"}.${compact.slice(decimalIndex + 1).replace(/[^\d]/g, "")}`
      : compact.replace(/[^\d-]/g, "");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function asRecord(value: unknown): PcpRawItem | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as PcpRawItem) : null;
}

function normalizeWhitespace(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function roundMoney(value: number) {
  return Number(value.toFixed(2));
}

function toPrismaJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

// ── PNCP item normalization ────────────────────────────────────────────

export type NormalizedPncpRadarItem = {
  opportunityId: string;
  source: "PNCP";
  sourceItemId: string;
  itemNumber: string | null;
  description: string;
  originalDescription: string;
  normalizedDescription: string;
  unit: string | null;
  quantity: number | null;
  estimatedUnitValue: number | null;
  estimatedTotalValue: number | null;
  materialOuServico: string | null;
  materialOuServicoNome: string | null;
  catalogCode: string | null;
  catalogType: "CATMAT" | "CATSER" | null;
  catmatCode: string | null;
  catserCode: string | null;
  catalogName: string | null;
  categoryName: string | null;
  nomeMaterial: string | null;
  nomeServico: string | null;
  informacaoComplementar: string | null;
  rawPncpItem: Prisma.InputJsonValue;
  itemDataQuality: OpportunityItemDataQuality;
  requirementFlags: RequirementFlags;
  rawMetadata: Prisma.InputJsonValue;
};

/**
 * Normaliza um item do PNCP para o formato de persistência do Radar.
 *
 * Regras:
 *  - materialOuServico === "M" → catalogType = "CATMAT", catmatCode = catalogoCodigoItem
 *  - materialOuServico === "S" → catalogType = "CATSER", catserCode = catalogoCodigoItem
 *  - catalogCode = String(catalogoCodigoItem).trim()
 *  - Campos ausentes ou nulos não quebram a normalização.
 */
export function normalizePncpItemToRadarItem(
  item: PncpPurchaseItem,
  opportunityId: string,
  index: number
): NormalizedPncpRadarItem | null {
  const descricao = (item.descricao ?? "").trim();
  if (!descricao) {
    return null;
  }

  const rawCatalogCode = item.catalogoCodigoItem != null
    ? String(item.catalogoCodigoItem).trim()
    : null;
  const materialOuServico = (item.materialOuServico ?? "").trim().toUpperCase() || null;
  const materialOuServicoNome = (item.materialOuServicoNome ?? "").trim() || null;

  let catalogType: "CATMAT" | "CATSER" | null = null;
  let catmatCode: string | null = null;
  let catserCode: string | null = null;

  if (rawCatalogCode && materialOuServico === "M") {
    catalogType = "CATMAT";
    catmatCode = rawCatalogCode;
  } else if (rawCatalogCode && materialOuServico === "S") {
    catalogType = "CATSER";
    catserCode = rawCatalogCode;
  } else if (rawCatalogCode) {
    // Código presente mas materialOuServico ausente: infere do campo nome.
    const nomeMat = (item.nomeMaterial ?? "").trim();
    const nomeServ = (item.nomeServico ?? "").trim();
    if (nomeMat && !nomeServ) {
      catalogType = "CATMAT";
      catmatCode = rawCatalogCode;
    } else if (nomeServ && !nomeMat) {
      catalogType = "CATSER";
      catserCode = rawCatalogCode;
    }
    // Se ambos ou nenhum, catalogCode fica preenchido mas sem tipo.
  }

  const itemNum = item.numeroItem != null ? String(item.numeroItem).trim() : null;
  const sourceItemId = itemNum ?? `pncp-item-${index + 1}`;
  const normalizedDesc = normalizeSearchText(descricao);
  const qty = typeof item.quantidade === "number" ? item.quantidade
    : typeof item.quantidade === "string" ? Number(item.quantidade) || null : null;
  const unitVal = typeof item.valorUnitarioEstimado === "number" ? item.valorUnitarioEstimado
    : typeof item.valorUnitarioEstimado === "string" ? Number(item.valorUnitarioEstimado) || null : null;
  const totalVal = typeof item.valorTotal === "number" ? item.valorTotal
    : typeof item.valorTotal === "string" ? Number(item.valorTotal) || null : null;

  return {
    opportunityId,
    source: "PNCP",
    sourceItemId,
    itemNumber: itemNum,
    description: descricao.slice(0, 2000),
    originalDescription: descricao.slice(0, 2000),
    normalizedDescription: normalizedDesc.slice(0, 2000),
    unit: (item.unidadeMedida ?? "").trim().slice(0, 60) || null,
    quantity: qty != null && Number.isFinite(qty) ? qty : null,
    estimatedUnitValue: unitVal != null && Number.isFinite(unitVal) ? unitVal : null,
    estimatedTotalValue: totalVal != null && Number.isFinite(totalVal) ? totalVal : null,
    materialOuServico,
    materialOuServicoNome,
    catalogCode: rawCatalogCode,
    catalogType,
    catmatCode,
    catserCode,
    catalogName: (item.catalogo ?? "").trim().slice(0, 200) || null,
    categoryName: (item.categoriaItemCatalogo ?? "").trim().slice(0, 200) || null,
    nomeMaterial: (item.nomeMaterial ?? "").trim().slice(0, 300) || null,
    nomeServico: (item.nomeServico ?? "").trim().slice(0, 300) || null,
    informacaoComplementar: (item.informacaoComplementar ?? "").trim().slice(0, 1000) || null,
    rawPncpItem: toPrismaJson(item),
    itemDataQuality: "MEDIUM",
    requirementFlags: { ...emptyRequirementFlags },
    rawMetadata: toPrismaJson({
      source: "PNCP",
      catalogoCodigoItem: rawCatalogCode,
      materialOuServico,
      catalogType,
      normalizedAt: new Date().toISOString()
    })
  };
}

/**
 * Upsert PNCP items into RadarOpportunityItem.
 *
 * Chave única: (opportunityId, source="PNCP", sourceItemId).
 * Cria novos registros e atualiza campos que podem mudar (descrição, valor, código de catálogo).
 */
export async function upsertPncpRadarOpportunityItems(
  items: NormalizedPncpRadarItem[]
): Promise<{ created: number; updated: number; skipped: number }> {
  if (items.length === 0) {
    return { created: 0, updated: 0, skipped: 0 };
  }

  // Guard: ensure parent RadarOpportunityIndex exists before creating items.
  const parentExists = await prisma.radarOpportunityIndex.findUnique({
    where: { numeroControlePncp: items[0].opportunityId },
    select: { numeroControlePncp: true }
  });
  if (!parentExists) {
    itemLogger.warn("Parent RadarOpportunityIndex not found for items. Skipping.", {
      opportunityId: items[0].opportunityId,
      itemCount: items.length
    });
    return { created: 0, updated: 0, skipped: items.length };
  }

  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (const item of items) {
    try {
      const existing = await prisma.radarOpportunityItem.findFirst({
        where: {
          opportunityId: item.opportunityId,
          source: "PNCP",
          sourceItemId: item.sourceItemId
        },
        select: { id: true, catalogCode: true, catmatCode: true, catserCode: true }
      });

      if (existing) {
        // Só atualiza se o código de catálogo mudou ou se não tinha antes.
        const hasExistingCatalog =
          existing.catalogCode || existing.catmatCode || existing.catserCode;
        const hasNewCatalog = item.catalogCode || item.catmatCode || item.catserCode;
        if (!hasExistingCatalog && hasNewCatalog) {
          await prisma.radarOpportunityItem.update({
            where: { id: existing.id },
            data: {
              catalogCode: item.catalogCode,
              catalogType: item.catalogType,
              catmatCode: item.catmatCode,
              catserCode: item.catserCode,
              catalogName: item.catalogName,
              categoryName: item.categoryName,
              nomeMaterial: item.nomeMaterial,
              nomeServico: item.nomeServico,
              materialOuServico: item.materialOuServico,
              materialOuServicoNome: item.materialOuServicoNome,
              informacaoComplementar: item.informacaoComplementar,
              catalogCodeSource: "PNCP_ITEM",
              catalogCodeConfidence: "HIGH",
              catalogCodeUpdatedAt: new Date(),
              rawPncpItem: item.rawPncpItem,
              description: item.description,
              originalDescription: item.originalDescription,
              normalizedDescription: item.normalizedDescription,
              unit: item.unit,
              quantity: item.quantity,
              estimatedUnitValue: item.estimatedUnitValue,
              estimatedTotalValue: item.estimatedTotalValue,
            }
          });
          updated++;
        } else {
          skipped++;
        }
      } else {
        await prisma.radarOpportunityItem.create({
          data: {
            opportunityId: item.opportunityId,
            source: "PNCP",
            sourceItemId: item.sourceItemId,
            itemNumber: item.itemNumber,
            description: item.description,
            originalDescription: item.originalDescription,
            normalizedDescription: item.normalizedDescription,
            unit: item.unit,
            quantity: item.quantity,
            estimatedUnitValue: item.estimatedUnitValue,
            estimatedTotalValue: item.estimatedTotalValue,
            materialOuServico: item.materialOuServico,
            materialOuServicoNome: item.materialOuServicoNome,
            catalogCode: item.catalogCode,
            catalogType: item.catalogType,
            catmatCode: item.catmatCode,
            catserCode: item.catserCode,
            catalogName: item.catalogName,
            categoryName: item.categoryName,
            nomeMaterial: item.nomeMaterial,
            nomeServico: item.nomeServico,
            informacaoComplementar: item.informacaoComplementar,
            rawPncpItem: item.rawPncpItem,
            catalogCodeSource: item.catalogCode ? "PNCP_ITEM" : null,
            catalogCodeConfidence: item.catalogCode ? "HIGH" : null,
            catalogCodeUpdatedAt: item.catalogCode ? new Date() : null,
            requirementFlags: item.requirementFlags as Prisma.InputJsonValue,
            itemDataQuality: item.itemDataQuality,
            rawMetadata: item.rawMetadata
          }
        });
        created++;
      }
    } catch (error) {
      itemLogger.warn("Failed to upsert PNCP radar item.", {
        opportunityId: item.opportunityId,
        sourceItemId: item.sourceItemId,
        error
      });
      skipped++;
    }
  }

  itemLogger.info("PNCP radar items upserted.", {
    total: items.length,
    created,
    updated,
    skipped
  });

  return { created, updated, skipped };
}
