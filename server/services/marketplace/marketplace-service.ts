/**
 * Marketplace Service (DESABILITADO)
 *
 * Feature experimental temporariamente desabilitada.
 * Requer modelos Prisma: marketplaceCatalogItem, supplierQuoteRequest, supplierQuoteResponse, marketplaceSupplier
 */

export interface MarketplaceItem {
  id: string;
  category: string;
  description: string;
  unit: string;
  priceRange: {
    min: number;
    max: number;
    avg: number;
  };
}

export interface SupplierQuote {
  id: string;
  supplierId: string;
  itemId: string;
  price: number;
  leadTime: number;
  status: string;
}

export async function searchMarketplaceItems(
  _query: string,
  _category?: string
): Promise<MarketplaceItem[]> {
  return [];
}

export async function requestQuotes(
  _itemIds: string[],
  _opportunityId: string
): Promise<{ success: boolean; requestId: string | null }> {
  return { success: false, requestId: null };
}

export async function getSupplierQuotes(
  _requestId: string
): Promise<SupplierQuote[]> {
  return [];
}

export async function compareQuotes(
  _requestId: string
): Promise<{ best: SupplierQuote | null; all: SupplierQuote[] }> {
  return { best: null, all: [] };
}
