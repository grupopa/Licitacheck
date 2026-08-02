/**
 * Item Enrichment Service
 *
 * Enriches radar opportunities with item details (CATMAT/CATSER)
 * from PNCP API. Called during opportunity detail fetch.
 */

import { fetchPncpItemDetails } from "@/server/services/radar/radar-pncp-client";
import { logger } from "@/server/infra/logging/logger";
import { prisma } from "@/server/infra/database/db";
import { normalizeSearchText } from "@/lib/text";

const enrichLogger = logger.child({ scope: "item-enrichment" });

interface EnrichedItem {
  numeroItem: number;
  descricao: string;
  quantidade: number;
  unidadeMedida: string;
  valorUnitarioEstimado: number;
  valorTotal: number;
  catmat?: string;
  searchText?: string;
}

/**
 * Enrich opportunity with item details from PNCP.
 * Returns enriched items or empty array if enrichment fails.
 */
export async function enrichOpportunityItems(
  cnpj: string,
  ano: number | string,
  sequencial: number | string
): Promise<EnrichedItem[]> {
  try {
    const items = await fetchPncpItemDetails(cnpj, ano, sequencial);

    if (items.length === 0) {
      return [];
    }

    // Build enriched items with search text
    const enriched = items.map((item) => ({
      ...item,
      searchText: normalizeSearchText(
        [item.descricao, item.catmat].filter(Boolean).join(' ')
      ) ?? ''
    }));

    // Store in database for search
    const controlNumber = `${cnpj}-${ano}-${sequencial}`;
    await persistEnrichedItems(controlNumber, enriched);

    enrichLogger.info("Enriched opportunity items", {
      controlNumber,
      itemCount: enriched.length
    });

    return enriched;
  } catch (error) {
    enrichLogger.warn("Failed to enrich opportunity items", {
      cnpj, ano, sequencial,
      error: String(error)
    });
    return [];
  }
}

async function persistEnrichedItems(
  opportunityId: string,
  items: EnrichedItem[]
): Promise<void> {
  try {
    for (const item of items) {
      const sourceItemId = String(item.numeroItem);
      const exists = await prisma.radarOpportunityItem.findFirst({
        where: { opportunityId, source: "PNCP", sourceItemId }
      });

      const data = {
        opportunityId,
        source: "PNCP" as const,
        sourceItemId,
        itemNumber: String(item.numeroItem),
        description: item.descricao,
        originalDescription: item.descricao,
        normalizedDescription: normalizeSearchText(item.descricao) ?? item.descricao,
        quantity: item.quantidade,
        unit: item.unidadeMedida,
        estimatedUnitValue: item.valorUnitarioEstimado,
        estimatedTotalValue: item.valorTotal,
        catmatCode: item.catmat ?? null,
        catalogCode: item.catmat ?? null,
        catalogType: item.catmat ? "CATMAT" : null,
        catalogCodeSource: "PNCP_ITEM",
        requirementFlags: {},
        itemDataQuality: "HIGH" as const,
        rawMetadata: {}
      };

      if (exists) {
        await prisma.radarOpportunityItem.update({
          where: { id: exists.id },
          data: {
            description: data.description,
            originalDescription: data.originalDescription,
            normalizedDescription: data.normalizedDescription,
            quantity: data.quantity,
            unit: data.unit,
            estimatedUnitValue: data.estimatedUnitValue,
            estimatedTotalValue: data.estimatedTotalValue,
            catmatCode: data.catmatCode,
            catalogCode: data.catalogCode,
            catalogType: data.catalogType,
            updatedAt: new Date()
          }
        });
      } else {
        await prisma.radarOpportunityItem.create({ data });
      }
    }
  } catch (error) {
    enrichLogger.warn("Failed to persist enriched items", { opportunityId, error: String(error) });
  }
}

/**
 * Search items by keyword.
 * Used by the search orchestrator to find opportunities by item description.
 */
export async function searchItemsByKeyword(
  keyword: string,
  limit: number = 50
): Promise<string[]> {
  try {
    const normalized = normalizeSearchText(keyword) ?? '';
    if (!normalized) return [];

    const items = await prisma.radarOpportunityItem.findMany({
      where: {
        normalizedDescription: { contains: normalized, mode: "insensitive" }
      },
      select: { opportunityId: true },
      take: limit,
      distinct: ["opportunityId"]
    });

    return items.map(item => item.opportunityId);
  } catch (error) {
    enrichLogger.warn("Failed to search items by keyword", { keyword, error: String(error) });
    return [];
  }
}

/**
 * Search items by CATMAT/CATSER code.
 */
export async function searchItemsByCode(
  code: string,
  limit: number = 50
): Promise<string[]> {
  try {
    const items = await prisma.radarOpportunityItem.findMany({
      where: {
        OR: [
          { catmatCode: code },
          { catserCode: code }
        ]
      },
      select: { opportunityId: true },
      take: limit,
      distinct: ["opportunityId"]
    });

    return items.map(item => item.opportunityId);
  } catch (error) {
    enrichLogger.warn("Failed to search items by code", { code, error: String(error) });
    return [];
  }
}
