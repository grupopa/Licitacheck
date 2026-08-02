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
  scope: "pricing-google-shopping-provider"
});

type RawResult = {
  title: string;
  priceText: string | null;
  seller: string | null;
  url: string | null;
};

export async function searchGoogleShoppingPrices(
  input: PricingProviderSearchInput
): Promise<RetailPriceResult[]> {
  return withRetailBrowserPage(async (page) => {
    const url = `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(input.query)}`;
    await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: 45_000
    });
    await page.waitForSelector(".mnr-c, .sh-dgr__content, .UC8ZCe", {
      timeout: 15_000
    });

    const rawResults = await page.evaluate(() => {
      const rows = Array.from(
        document.querySelectorAll(".mnr-c, .sh-dgr__content, .UC8ZCe")
      ).slice(0, 18);

      return rows.map((row) => {
        const title =
          row.querySelector(".bXPcId")?.textContent?.trim() ||
          row.querySelector(".tAxDx")?.textContent?.trim() ||
          row.querySelector(".gkQHve")?.textContent?.trim() ||
          "";
        const priceText =
          row.querySelector(".VbBaOe")?.textContent?.trim() ||
          row.querySelector(".a8Pemb")?.textContent?.trim() ||
          row.querySelector(".lmQWe")?.textContent?.trim() ||
          null;
        const seller =
          row.querySelector(".aULzUe")?.textContent?.trim() ||
          row.querySelector(".IuHnof")?.textContent?.trim() ||
          null;
        const url =
          (row.querySelector("a.plantl") as HTMLAnchorElement | null)?.href ||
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
          sourceType: "GOOGLE_SHOPPING",
          title: result.title,
          normalizedTitle: normalizeItemDescription(result.title),
          priceCents,
          seller: result.seller,
          url: result.url,
          confidence: 0.58,
          capturedAt: new Date(),
          metadata: {
            provider: "GOOGLE_SHOPPING",
            availability: "unknown"
          },
          rawPayload: result
        });
    }

    return results;
  }).catch((error) => {
    retailLogger.warn("Google Shopping retail search failed.", {
      editalItemId: input.editalItemId,
      error
    });
    return [];
  });
}
