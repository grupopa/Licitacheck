/**
 * Licitar Digital — Supply Categories Endpoint
 *
 * List available supply categories for filtering searches.
 */

import { ldRequest } from "../client";
import type { LdSupplyCategory } from "../types";

// ---------------------------------------------------------------------------
// List categories
// ---------------------------------------------------------------------------

export interface LdCategoriesResult {
  items: LdSupplyCategory[];
  totalCount: number;
}

/**
 * List all supply categories.
 *
 * The API returns all categories in a single response (up to 829).
 */
export async function listSupplyCategories(): Promise<LdCategoriesResult> {
  const response = await ldRequest<{
    status: string;
    data: LdSupplyCategory[];
    meta: { count: number; offset: number };
  }>({
    method: "POST",
    path: "/supply-categories/listSupplyCategories",
    body: {},
  });

  return {
    items: response.data ?? [],
    totalCount: response.meta?.count ?? 0,
  };
}

/**
 * List all supply categories (alias for listSupplyCategories).
 */
export async function listAllSupplyCategories(): Promise<LdSupplyCategory[]> {
  const result = await listSupplyCategories();
  return result.items;
}
