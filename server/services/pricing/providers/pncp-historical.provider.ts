import { RealOpportunityIntelligenceProvider } from "@/server/infra/providers/real/real-opportunity-intelligence-provider";
import type {
  PricingProvider,
  PricingProviderSearchInput,
  ProviderPriceReference,
  ProviderSearchContext
} from "@/server/services/pricing/types";

export class PNCPHistoricalProvider implements PricingProvider {
  readonly sourceGroup = "PNCP_PUBLIC" as const;

  constructor(
    private readonly provider = new RealOpportunityIntelligenceProvider()
  ) {}

  async searchPrices(
    input: PricingProviderSearchInput,
    _context: ProviderSearchContext
  ): Promise<ProviderPriceReference[]> {
    const insights = await this.provider.lookupMarketData({
      procurementObject: input.query,
      items: [
        {
          title: input.query,
          normalizedTitle: input.normalizedDescription,
          quantity: input.quantity ?? null,
          unit: input.unit ?? null,
          keywords: input.requiredTerms
        }
      ]
    });

    return insights
      .filter((insight) => insight.averageUnitPriceCents != null)
      .map((insight) => ({
        sourceGroup: this.sourceGroup,
        sourceType: "PNCP_HISTORICAL",
        title: insight.itemTitle,
        normalizedTitle: input.normalizedDescription,
        priceCents: insight.averageUnitPriceCents ?? 0,
        seller: insight.referenceCount > 0 ? `${insight.referenceCount} referência(s)` : null,
        url: insight.officialSourceUrl,
        confidence: insight.confidence,
        capturedAt: new Date(),
        metadata: {
          familyKey: insight.familyKey,
          referenceCount: insight.referenceCount,
          homologatedReferenceCount: insight.homologatedReferenceCount,
          contractReferenceCount: insight.contractReferenceCount,
          ataReferenceCount: insight.ataReferenceCount,
          minCents: insight.priceRangeMinCents,
          maxCents: insight.priceRangeMaxCents,
          lastReferenceDate: insight.lastReferenceDate ?? null
        },
        rawPayload: insight
      }));
  }
}
