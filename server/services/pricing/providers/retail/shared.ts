import { normalizeItemDescription } from "@/server/services/pricing/normalization";
import type { ProviderPriceReference } from "@/server/services/pricing/types";

export type RetailPriceResult = ProviderPriceReference & {
  sourceType: "GOOGLE_SHOPPING" | "BUSCAPE";
};

export function parseBrazilianPrice(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const cleaned = value
    .replace(/[Rr]\$/g, "")
    .replace(/\./g, "")
    .replace(",", ".")
    .replace(/[^0-9.-]/g, "");

  if (!cleaned) {
    return null;
  }

  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : null;
}

export function passesRetailFilters(input: {
  title: string;
  bannedTerms: string[];
  requiredTerms: string[];
}) {
  const normalizedTitle = normalizeItemDescription(input.title);

  if (!normalizedTitle) {
    return false;
  }

  const hasBanned = input.bannedTerms.some((term) => normalizedTitle.includes(term));
  if (hasBanned) {
    return false;
  }

  const requiredHits = input.requiredTerms.filter((term) => normalizedTitle.includes(term)).length;
  return requiredHits >= Math.min(2, input.requiredTerms.length);
}
