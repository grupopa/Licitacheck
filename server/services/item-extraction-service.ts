import { prisma } from "@/server/infra/database/db";
import { extractItemsFromPncp, normalizeItemDescription, OpportunityItem } from "@/lib/opportunity-object";
import { logger } from "@/server/infra/logging/logger";

export type ItemExtractionInput = {
  opportunityId: string;
  sourceItems?: Array<{
    itemNumber?: string | null;
    description?: string | null;
    quantity?: number | null;
    unit?: string | null;
    estimatedUnitValue?: number | null;
    estimatedTotalValue?: number | null;
    source?: "PNCP" | "EDITAL" | "MANUAL";
  }>;
};

export type ItemExtractionResult = {
  success: boolean;
  items: OpportunityItem[];
  totalProcessed: number;
  highQualityItems: number;
  mediumQualityItems: number;
  lowQualityItems: number;
  errors?: string[];
};

export class ItemExtractionService {
  async extractItems(input: ItemExtractionInput): Promise<ItemExtractionResult> {
    try {
      const opportunity = await prisma.radarOpportunityIndex.findUnique({
        where: { numeroControlePncp: input.opportunityId },
        select: { id: true }
      });

      if (!opportunity) {
        throw new Error(`Oportunidade não encontrada: ${input.opportunityId}`);
      }

      let items: OpportunityItem[] = [];

      // Priority 1: Use provided source items
      if (input.sourceItems && input.sourceItems.length > 0) {
        logger.info(`Extraindo ${input.sourceItems.length} itens fornecidos para oportunidade ${input.opportunityId}`);
        items = input.sourceItems.map(item => ({
          itemNumber: item.itemNumber,
          description: item.description || "",
          cleanDescription: normalizeItemDescription(item.description || ""),
          quantity: item.quantity,
          unit: item.unit,
          estimatedUnitValue: item.estimatedUnitValue,
          estimatedTotalValue: item.estimatedTotalValue,
          source: item.source || "MANUAL",
          quality: this.assessItemQuality(item)
        }));
      }
      // Priority 2: Extract from raw data if available
      else if (opportunity) {
        // For now, return empty array - implement actual extraction later
        logger.info(`Nenhum item fornecido para oportunidade ${input.opportunityId}`);
      }

      // Categorize items by quality
      const qualityCounts = items.reduce((acc, item) => {
        acc[item.quality]++;
        return acc;
      }, { HIGH: 0, MEDIUM: 0, LOW: 0 });

      return {
        success: true,
        items,
        totalProcessed: items.length,
        highQualityItems: qualityCounts.HIGH,
        mediumQualityItems: qualityCounts.MEDIUM,
        lowQualityItems: qualityCounts.LOW
      };

    } catch (error) {
      logger.error(error instanceof Error ? error.message : `Erro na extração de itens para oportunidade ${input.opportunityId}`);
      return {
        success: false,
        items: [],
        totalProcessed: 0,
        highQualityItems: 0,
        mediumQualityItems: 0,
        lowQualityItems: 0,
        errors: [error instanceof Error ? error.message : "Erro desconhecido"]
      };
    }
  }

  private assessItemQuality(item: {
    description?: string | null;
    quantity?: number | null;
    unit?: string | null;
    estimatedUnitValue?: number | null;
  }): "HIGH" | "MEDIUM" | "LOW" {
    if (!item.description || item.description.trim().length < 10) {
      return "LOW";
    }

    let score = 0;

    // Description quality
    if (item.description && item.description.trim().length >= 20) score += 1;
    if (item.description && !/^\d+$/.test(item.description.trim())) score += 1;

    // Quantity and unit
    if (item.quantity && item.quantity > 0) score += 1;
    if (item.unit && item.unit.trim().length > 0) score += 1;

    // Value information
    if (item.estimatedUnitValue && item.estimatedUnitValue > 0) score += 1;

    if (score >= 3) return "HIGH";
    if (score >= 2) return "MEDIUM";
    return "LOW";
  }

  async saveExtractedItems(opportunityId: string, items: OpportunityItem[]): Promise<void> {
    try {
      // Update opportunity with item summary
      const totalValue = items
        .filter(item => item.estimatedTotalValue)
        .reduce((sum, item) => sum + (item.estimatedTotalValue || 0), 0);

      await prisma.radarOpportunityIndex.update({
        where: { numeroControlePncp: opportunityId },
        data: {
          normalizedItemCount: items.length,
          normalizedItemsEstimatedTotalValue: totalValue > 0 ? totalValue : null,
          normalizedItemsQuality: this.calculateOverallItemQuality(items),
          lastProcessedAt: new Date()
        }
      });

      logger.info(`Salvos ${items.length} itens extraídos para oportunidade ${opportunityId}`);

    } catch (error) {
      logger.error(error instanceof Error ? error.message : `Erro ao salvar itens extraídos para oportunidade ${opportunityId}`);
      throw error;
    }
  }

  private calculateOverallItemQuality(items: OpportunityItem[]): "HIGH" | "MEDIUM" | "LOW" {
    if (items.length === 0) return "LOW";

    const highQualityRatio = items.filter(item => item.quality === "HIGH").length / items.length;

    if (highQualityRatio >= 0.7) return "HIGH";
    if (highQualityRatio >= 0.4) return "MEDIUM";
    return "LOW";
  }
}

export const itemExtractionService = new ItemExtractionService();