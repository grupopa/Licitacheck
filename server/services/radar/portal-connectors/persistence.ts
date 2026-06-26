/**
 * Tender Persistence — re-exports the state portal ingestion service.
 *
 * The actual persistence into RadarOpportunityIndex is handled by:
 * server/services/radar/state-portal-ingestion-service.ts
 *
 * This module is kept for backward compatibility with the CLI tools
 * that may reference it directly.
 */

export { ingestStatePortalOpportunities } from "@/server/services/radar/state-portal-ingestion-service";
export type { StatePortalIngestionInput, StatePortalIngestionSummary } from "@/server/services/radar/state-portal-ingestion-service";
