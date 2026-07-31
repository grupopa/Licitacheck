/**
 * Radar Sync Service — Index status and sync orchestration.
 *
 * Extracted from radar-opportunity-service.ts (M5C).
 * Manages radar index synchronization status and queries.
 */

import {
  getRadarIndexStatusCached,
  isRadarIndexSyncInFlight,
} from "@/server/services/radar/radar-index-sync";
import type { RadarIndexStatus } from "@/server/services/radar/radar-server-types";

/**
 * Get the current radar index sync status.
 */
export async function getRadarOpportunityIndexStatus(): Promise<RadarIndexStatus> {
  const status = await getRadarIndexStatusCached({ bypassCache: true });

  return {
    totalRows: status.totalRows,
    lastSuccessAt: status.lastSuccessAt ? status.lastSuccessAt.toISOString() : null,
    hasSuccessfulSync: status.hasSuccessfulSync,
    isFresh: status.isFresh,
    syncInFlight: isRadarIndexSyncInFlight(),
  };
}
