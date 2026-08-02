import { logger } from "@/server/infra/logging/logger";
import { normalizeItemDescription } from "@/server/services/pricing/normalization";
import { withRetailBrowserPage } from "@/server/services/pricing/providers/retail/browser";
import {
  parseBrazilianPrice,
  passesRetailFilters,
  type RetailPriceResult
} from "@/server/services/pricing/providers/retail/shared";
import type { PricingProviderSearchInput } from "@/server/services/pricing/types";

const retailLogger = logger.child({
  scope: "pricing-buscape-provider"
});

type RawResult = {
  title: string;
  priceText: string | null;
  seller: string | null;
  url: string | null;
};

export async function searchBuscapePrices(
  input: PricingProviderSearchInput
): Promise<RetailPriceResult[]> {
  return withRetailBrowserPage(async (page) => {
    const url = `https://www.buscape.com.br/search?q=${encodeURIComponent(input.query)}`;
    await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: 45_000
    });
    await page.waitForSelector(
      ".Hits_ProductCard__Bonl_, [class*='ProductCard'], [data-testid='product-card']",
      {
        timeout: 15_000
      }
    );

    const rawResults = await page.evaluate(() => {
      const rows = Array.from(
        document.querySelectorAll(
          ".Hits_ProductCard__Bonl_, [class*='ProductCard'], [data-testid='product-card']"
        )
      ).slice(0, 18);

      return rows.map((row) => {
        const title =
          row.querySelector(".Name_OrqProductCard_Name__KsaTM")?.textContent?.trim() ||
          row.querySelector("[class*='Name']")?.textContent?.trim() ||
          "";
        const priceText =
          row.querySelector(".Price_OrqProductCard_Price__TNBZB")?.textContent?.trim() ||
          row.querySelector("[class*='Price']")?.textContent?.trim() ||
          null;
        const seller =
          row.querySelector("[class*='Seller']")?.textContent?.trim() ||
          row.querySelector("[class*='Store']")?.textContent?.trim() ||
          null;
        const url =
          (row.querySelector(
            ".ClickableArea_OrqProductCard_ClickableArea__jkrb3"
          ) as HTMLAnchorElement | null)?.href ||
          (row.querySelector("a[href]") as HTMLAnchorElement | null)?.href ||
          null;

        return {
          title,
          priceText,
          seller,
          url
        };
      });
    });

    const results: RetailPriceResult[] = [];

    for (const result of rawResults as RawResult[]) {
        if (!passesRetailFilters({
          title: result.title,
          bannedTerms: input.bannedTerms,
          requiredTerms: input.requiredTerms
        })) {
          continue;
        }

        const priceCents = parseBrazilianPrice(result.priceText);
        if (priceCents == null || priceCents <= 0) {
          continue;
        }

        results.push({
          sourceGroup: "RETAIL_INTERNET",
          sourceType: "BUSCAPE",
          title: result.title,
          normalizedTitle: normalizeItemDescription(result.title),
          priceCents,
          seller: result.seller,
          url: result.url,
          confidence: 0.56,
          capturedAt: new Date(),
          metadata: {
            provider: "BUSCAPE",
            availability: "unknown"
          },
          rawPayload: result
        });
    }

    return results;
  }).catch((error) => {
    retailLogger.warn("Buscape retail search failed.", {
      editalItemId: input.editalItemId,
      error
    });
    return [];
  });
}
