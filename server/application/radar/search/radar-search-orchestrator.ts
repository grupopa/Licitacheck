/**
 * Radar Search Orchestrator — Search execution and result aggregation.
 *
 * Extracted from radar-opportunity-service.ts (M5C).
 * Orchestrates search across PNCP index and live PNCP.
 *
 * TEMP-COMPAT: This orchestrator delegates to the original service while
 * incremental extraction continues. Once all search logic is moved here,
 * the original file's search functions will be removed.
 */

import type {
  RadarSearchDiagnostics,
  RadarSearchInput,
  RadarSearchResult,
} from "@/server/services/radar/radar-server-types";
/**
 * Main search entry point — delegates to original service.
 * TODO: Incrementally move search logic from radar-opportunity-service.ts here.
 */
export async function searchRadarOpportunities(
  input: RadarSearchInput,
  options?: { onDiagnostics?: (diagnostics: RadarSearchDiagnostics) => void }
): Promise<RadarSearchResult> {
  // Delegate to original implementation while incremental extraction continues.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mod = require("@/server/services/radar/radar-opportunity-service") as typeof import("@/server/services/radar/radar-opportunity-service");
  return mod.searchRadarOpportunities(input, options);
}

export type {
  RadarSearchDiagnostics,
  RadarSearchInput,
  RadarSearchResult,
};
