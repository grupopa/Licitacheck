import { prisma } from "@/server/infra/database/db";
import type {
  PricingProvider,
  PricingProviderSearchInput,
  ProviderPriceReference,
  ProviderSearchContext
} from "@/server/services/pricing/types";

export class ManualQuoteProvider implements PricingProvider {
  readonly sourceGroup = "MANUAL_QUOTE" as const;

  async searchPrices(
    input: PricingProviderSearchInput,
    _context: ProviderSearchContext
  ): Promise<ProviderPriceReference[]> {
    const quotes = await prisma.supplierQuote.findMany({
      where: {
        userId: input.userId,
        editalItemId: input.editalItemId
      },
      orderBy: {
        createdAt: "desc"
      },
      take: 20
    });

    return quotes.map((quote) => ({
      sourceGroup: this.sourceGroup,
      sourceType: "SUPPLIER_QUOTE",
      title: quote.quoteTitle?.trim() || quote.supplierName,
      normalizedTitle: input.normalizedDescription,
      priceCents: quote.quotedUnitPriceCents,
      seller: quote.supplierName,
      url: quote.url,
      confidence: 0.95,
      capturedAt: quote.createdAt,
      metadata: {
        validUntil: quote.validUntil?.toISOString() ?? null,
        quantity: quote.quantity
      },
      rawPayload: {
        supplierQuoteId: quote.id,
        notes: quote.notes
      }
    }));
  }
}
