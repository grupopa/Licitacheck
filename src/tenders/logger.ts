/**
 * Tender Logger — scoped child of the project's structured logger.
 *
 * Provides a consistent `[tenders][source]` prefix pattern for all
 * tender monitoring operations.
 */

import { logger } from "@/server/infra/logging/logger";

export const tenderLogger = logger.child({ scope: "tenders" });

export function createConnectorLogger(sourceId: string) {
  return tenderLogger.child({ connector: sourceId });
}
