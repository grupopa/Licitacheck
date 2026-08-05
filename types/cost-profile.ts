import type { PriceSourceGroup } from "@prisma/client";

export interface CostProfileInput {
  defaultFreightCents: number;
  defaultTaxPercent: number;
  defaultOperationalPercent: number;
  minimumMarginPercent: number;
  targetMarginPercent: number;
  preferredSourceGroup?: PriceSourceGroup | null;
}

export interface CostProfileOutput {
  id: string;
  userId: string;
  defaultFreightCents: number;
  defaultTaxPercent: number;
  defaultOperationalPercent: number;
  minimumMarginPercent: number;
  targetMarginPercent: number;
  preferredSourceGroup: PriceSourceGroup | null;
  createdAt: string;
  updatedAt: string;
}

export const PRICE_SOURCE_GROUP_LABELS: Record<PriceSourceGroup, string> = {
  MANUAL_QUOTE: "Cotação Manual",
  RETAIL_INTERNET: "Internet Varejo",
  COMPRASGOV: "Compras.gov.br",
  PNCP_PUBLIC: "PNCP Público",
  INTERNAL_HISTORY: "Histórico Interno"
};
