/**
 * Licitar Digital — Auction Notice Endpoints
 *
 * Search and browse public procurement notices.
 */

import { ldRequest } from "../client";
import type {
  LdAuctionNotice,
  LdPaginationMeta,
  LdSearchAuctionNoticeRequest,
  LdSearchResume,
} from "../types";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface LdSearchResult {
  items: LdAuctionNotice[];
  meta: LdPaginationMeta;
}

export interface LdSearchFilters {
  /** Free-text search query. */
  search?: string;
  /** State abbreviation (e.g., "SP", "MG"). */
  state?: string;
  /** Supply category IDs to filter by. */
  supplyCategoryIds?: number[];
  /** Start date as epoch milliseconds (0 = no filter). */
  startDate?: number;
  /** End date as epoch milliseconds. */
  endDate?: number;
  /** Publication start date as epoch milliseconds. */
  startDatePublication?: number;
  /** Publication end date as epoch milliseconds. */
  endDatePublication?: number;
  /** Filter marketplace items only (1) or not (0). */
  isMarketplace?: number;
  /** Auction type filter (R=Concorrência, D=Dispensa, E=Pregão, C=Credenciamento, I=Inexigibilidade). */
  auctionType?: string;
  /** Organization ID filter. */
  organizationId?: number;
}

// ---------------------------------------------------------------------------
// Search auctions
// ---------------------------------------------------------------------------

const PAGE_SIZE = 20;

/**
 * Search for auction notices with pagination.
 *
 * @param filters - Search filters
 * @param offset - Pagination offset (0-based)
 * @returns Search results with items and pagination metadata
 */
export async function searchAuctions(
  filters: LdSearchFilters = {},
  offset = 0
): Promise<LdSearchResult> {
  const body: LdSearchAuctionNoticeRequest = {
    filter: {
      search: filters.search,
      state: filters.state,
      supliesProviders: filters.supplyCategoryIds ?? [],
      startDate: filters.startDate ?? 0,
      endDate: filters.endDate,
      startDatePublication: filters.startDatePublication ?? 0,
      endDatePublication: filters.endDatePublication,
      isMarketplace: filters.isMarketplace ?? 0,
      auctionType: filters.auctionType,
      organizationId: filters.organizationId,
    },
    offset,
  };

  const response = await ldRequest<{
    status: string;
    data: LdAuctionNotice[];
    meta: LdPaginationMeta;
  }>({
    method: "POST",
    path: "/auction-notice/doSearchAuctionNotice",
    body,
  });

  return {
    items: response.data ?? [],
    meta: response.meta ?? { count: 0, limit: PAGE_SIZE, offset },
  };
}

/**
 * Search all pages of auction notices.
 *
 * Automatically paginates through all results up to maxItems.
 *
 * @param filters - Search filters
 * @param maxItems - Maximum total items to retrieve (default: 100)
 * @returns All matching auction notices
 */
export async function searchAllAuctions(
  filters: LdSearchFilters = {},
  maxItems = 100
): Promise<LdAuctionNotice[]> {
  const allItems: LdAuctionNotice[] = [];
  let offset = 0;

  while (allItems.length < maxItems) {
    const result = await searchAuctions(filters, offset);
    if (!result.items.length) break;

    allItems.push(...result.items);
    offset += PAGE_SIZE;

    if (allItems.length >= result.meta.count) break;
  }

  return allItems.slice(0, maxItems);
}

/**
 * Get search resume (counts for suggestions, favorites, proposals).
 */
export async function getSearchResume(): Promise<LdSearchResume> {
  return ldRequest<LdSearchResume>({
    method: "POST",
    path: "/auction-notice/getSearchResume",
    body: {},
  });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Convert a date string (YYYY-MM-DD) to epoch milliseconds.
 */
export function dateToEpochMs(dateStr: string): number {
  const parsed = Date.parse(
    dateStr.includes("T") ? dateStr : `${dateStr}T00:00:00Z`
  );
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Map auction type code to human-readable label.
 */
export function mapAuctionType(type: string): string {
  const map: Record<string, string> = {
    R: "Concorrência",
    D: "Dispensa",
    E: "Pregão Eletrônico",
    C: "Credenciamento",
    I: "Inexigibilidade",
    L: "Leilão",
  };
  return map[type] ?? type;
}
