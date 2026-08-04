/**
 * Licitar Digital — Regions (UFs) Endpoint
 *
 * List available Brazilian states for filtering.
 * Uses the PriceBase API (no auth required).
 */

import { ldPriceBaseRequest } from "../client";
import type { LdUf } from "../types";

// ---------------------------------------------------------------------------
// List UFs
// ---------------------------------------------------------------------------

/**
 * List all Brazilian states (UFs).
 *
 * GET /regions/uf from the PriceBase API (no auth required).
 */
export async function listUfs(): Promise<string[]> {
  const data = await ldPriceBaseRequest<LdUf[]>("/regions/uf");
  return data.map((item) => item.uf.toUpperCase());
}
