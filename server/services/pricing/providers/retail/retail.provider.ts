import { logger } from "@/server/infra/logging/logger";
import { searchBuscapePrices } from "@/server/services/pricing/providers/retail/buscape.provider";
import { searchGoogleShoppingPrices } from "@/server/services/pricing/providers/retail/google-shopping.provider";
import type {
  PricingProvider,
  PricingProviderSearchInput,
  ProviderPriceReference,
  ProviderSearchContext
} from "@/server/services/pricing/types";

const retailLogger = logger.child({
  scope: "pricing-retail-provider"
});

function dedupeRetailResults(items: ProviderPriceReference[]) {
  const seen = new Set<string>();
  const output: ProviderPriceReference[] = [];

  for (const item of items) {
    const key = `${item.sourceType}:${item.normalizedTitle}:${item.priceCents}:${item.url ?? ""}`;
    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    output.push(item);
  }

  return output;
}

export class RetailPriceProvider implements PricingProvider {
  readonly sourceGroup = "RETAIL_INTERNET" as const;

  async searchPrices(
    input: PricingProviderSearchInput,
    _context: ProviderSearchContext
  ): Promise<ProviderPriceReference[]> {
    const [google, buscape] = await Promise.all([
      searchGoogleShoppingPrices(input),
      searchBuscapePrices(input)
    ]);

    const merged = dedupeRetailResults([...google, ...buscape]);

    retailLogger.info("Retail pricing search completed.", {
      editalItemId: input.editalItemId,
      results: merged.length
    });

    return merged;
  }
}
